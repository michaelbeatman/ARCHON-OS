#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs::{self, File};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const READY: &str = "ARCHON_BEREIT ";
const STATUS: &str = "ARCHON_STATUS ";
const ACTION_RETRY: &str = "/__archon_retry";
const ACTION_OPEN_LOG: &str = "/__archon_open_log";
const STOP_TIMEOUT: Duration = Duration::from_secs(20);
const START_TIMEOUT: Duration = Duration::from_secs(90);

#[derive(Default)]
struct ServerInner {
    child: Option<Child>,
    port: Option<u16>,
    generation: u64,
    ready: bool,
    log_dir: Option<PathBuf>,
    start_url: Option<Url>,
}

struct Server(Mutex<ServerInner>);

/// `\\?\`-Pfade versteht Python in `sys.path` nicht zuverlässig.
fn plain(path: PathBuf) -> PathBuf {
    match path.to_str().and_then(|p| p.strip_prefix(r"\\?\")) {
        Some(rest) => PathBuf::from(rest),
        None => path,
    }
}

fn python(resources: &Path) -> PathBuf {
    if let Some(path) = std::env::var_os("ARCHON_DESKTOP_PYTHON").filter(|_| cfg!(debug_assertions)) {
        return path.into();
    }
    resources.join("python").join(if cfg!(windows) { "python.exe" } else { "bin/python3" })
}

fn spawn_server(app: &AppHandle, log: &Path) -> Result<Child, Box<dyn std::error::Error>> {
    let resources = plain(app.path().resource_dir()?);
    let data = plain(app.path().app_local_data_dir()?).join("daten");
    fs::create_dir_all(&data)?;
    if log.exists() {
        let _ = fs::rename(log, log.with_extension("alt.log"));
    }
    let mut command = Command::new(python(&resources));
    command
        // -I: weder Umgebungsvariablen noch fremde Python-Pakete des Nutzers.
        .args(["-I", "-X", "utf8"])
        .arg(resources.join("archon_desktop.py"))
        .arg("--program").arg(resources.join("programm"))
        .arg("--data").arg(&data)
        .arg("--version").arg(app.package_info().version.to_string())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(File::create(log)?);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    Ok(command.spawn()?)
}

fn show(app: &AppHandle, url: Url) {
    if let Some(window) = app.get_webview_window("main") {
        if let Err(error) = window.navigate(url) {
            eprintln!("Navigation fehlgeschlagen: {error}");
        }
    }
}

fn push_splash_status(app: &AppHandle, message: &str) {
    if let Some(window) = app.get_webview_window("main") {
        if let Ok(encoded) = serde_json::to_string(message) {
            let script = format!("window.__archonSetStatus && window.__archonSetStatus({encoded});");
            let _ = window.eval(&script);
        }
    }
}

fn show_error(app: &AppHandle, start: &Url, kind: &str, message: &str) {
    let mut url = start.clone();
    url.query_pairs_mut()
        .clear()
        .append_pair("fehler", message)
        .append_pair("art", kind);
    show(app, url);
}

fn parse_ready_payload(payload: &str) -> Option<(Url, Option<u16>)> {
    let value = serde_json::from_str::<serde_json::Value>(payload).ok()?;
    let url = value["url"].as_str().and_then(|raw| Url::parse(raw).ok())?;
    let port = value["port"]
        .as_u64()
        .and_then(|p| u16::try_from(p).ok())
        .or_else(|| url.port());
    Some((url, port))
}

fn parse_status_text(payload: &str) -> Option<String> {
    serde_json::from_str::<serde_json::Value>(payload)
        .ok()
        .and_then(|value| value["text"].as_str().map(str::to_owned))
        .filter(|text| !text.trim().is_empty())
}

fn stop_child(mut child: Child) {
    drop(child.stdin.take()); // Das Ende der Eingabe ist das Zeichen zum geordneten Beenden.
    let deadline = Instant::now() + STOP_TIMEOUT;
    while Instant::now() < deadline {
        if !matches!(child.try_wait(), Ok(None)) {
            return;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    let _ = child.kill();
    let _ = child.wait();
}

fn stop_server(app: &AppHandle) {
    let child = {
        let server = app.state::<Server>();
        let mut guard = server.0.lock().unwrap();
        guard.generation = guard.generation.wrapping_add(1);
        guard.ready = false;
        guard.port = None;
        guard.child.take()
    };
    if let Some(child) = child {
        stop_child(child);
    }
}

fn start_server(app: AppHandle, start: Url) {
    let log_dir = match app.path().app_local_data_dir() {
        Ok(dir) => plain(dir),
        Err(error) => return show_error(&app, &start, "start", &error.to_string()),
    };
    if let Err(error) = fs::create_dir_all(&log_dir) {
        return show_error(&app, &start, "start", &error.to_string());
    }
    let log = log_dir.join("server.log");

    let (prev_child, generation) = {
        let server = app.state::<Server>();
        let mut guard = server.0.lock().unwrap();
        guard.generation = guard.generation.wrapping_add(1);
        guard.ready = false;
        guard.port = None;
        guard.log_dir = Some(log_dir.clone());
        guard.start_url = Some(start.clone());
        (guard.child.take(), guard.generation)
    };
    if let Some(prev) = prev_child {
        stop_child(prev);
    }

    let mut child = match spawn_server(&app, &log) {
        Ok(child) => child,
        Err(error) => return show_error(&app, &start, "start", &error.to_string()),
    };
    let stdout = child.stdout.take();
    {
        let server = app.state::<Server>();
        let mut guard = server.0.lock().unwrap();
        if guard.generation != generation {
            drop(guard);
            stop_child(child);
            return;
        }
        guard.child = Some(child);
    }

    // Start-Timeout (90 s), damit ein hängender Python-/Virenscanner-Start den Splash nicht einfriert.
    let timeout_app = app.clone();
    let timeout_start = start.clone();
    let timeout_log = log.clone();
    std::thread::spawn(move || {
        std::thread::sleep(START_TIMEOUT);
        let timed_out_child = {
            let server = timeout_app.state::<Server>();
            let mut guard = server.0.lock().unwrap();
            if guard.generation == generation && !guard.ready {
                guard.generation = guard.generation.wrapping_add(1);
                guard.child.take()
            } else {
                None
            }
        };
        if let Some(mut stalled) = timed_out_child {
            let _ = stalled.kill();
            let _ = stalled.wait();
            show_error(
                &timeout_app,
                &timeout_start,
                "start",
                &format!(
                    "Der Start hat länger als {} Sekunden gedauert und wurde abgebrochen. Einzelheiten stehen in {}",
                    START_TIMEOUT.as_secs(),
                    timeout_log.display()
                ),
            );
        }
    });

    let mut ready = false;
    // Weiterlesen, auch wenn Archon läuft: Eine volle Pipe hielte den Server an.
    for line in stdout.into_iter().flat_map(|out| BufReader::new(out).split(b'\n')).map_while(Result::ok) {
        let line = String::from_utf8_lossy(&line);
        if !ready {
            if let Some(status_payload) = line.strip_prefix(STATUS) {
                if let Some(text) = parse_status_text(status_payload) {
                    push_splash_status(&app, &text);
                }
                continue;
            }
        }
        let Some(payload) = line.strip_prefix(READY) else { continue };
        if let Some((url, port)) = parse_ready_payload(payload) {
            {
                let server = app.state::<Server>();
                let mut guard = server.0.lock().unwrap();
                if guard.generation != generation {
                    return;
                }
                guard.ready = true;
                guard.port = port;
            }
            ready = true;
            show(&app, url);
        }
    }

    let still_current = {
        let server = app.state::<Server>();
        let mut guard = server.0.lock().unwrap();
        if guard.generation == generation {
            guard.ready = false;
            guard.port = None;
            true
        } else {
            false
        }
    };
    if still_current {
        let (kind, text) = if ready {
            ("absturz", "Der Archon-Dienst wurde unerwartet beendet.")
        } else {
            ("start", "Der Server hat sich beim Start beendet.")
        };
        show_error(&app, &start, kind, &format!("{text} Einzelheiten stehen in {}", log.display()));
    }
}

fn is_bundled_start_url(url: &Url) -> bool {
    url.scheme() == "tauri" || matches!(url.host_str(), Some("tauri.localhost"))
}

fn is_local(url: &Url, sidecar_port: Option<u16>) -> bool {
    if matches!(url.scheme(), "tauri" | "about" | "blob") {
        return true;
    }
    if matches!(url.host_str(), Some("tauri.localhost")) {
        return true;
    }
    matches!(url.host_str(), Some("localhost" | "127.0.0.1"))
        && sidecar_port.is_some()
        && url.port() == sidecar_port
}

fn is_safe_external_url(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https")
}

fn handle_start_action(app: &AppHandle, url: &Url) -> bool {
    if !is_bundled_start_url(url) {
        return false;
    }
    let path = url.path();
    if path != ACTION_RETRY && path != ACTION_OPEN_LOG {
        return false;
    }
    let (ready, log_dir, start_url) = {
        let server = app.state::<Server>();
        let guard = server.0.lock().unwrap();
        (guard.ready, guard.log_dir.clone(), guard.start_url.clone())
    };
    if ready {
        return true;
    }
    if path == ACTION_RETRY {
        if let Some(start) = start_url {
            let mut clean = start.clone();
            clean.query_pairs_mut().clear();
            show(app, clean.clone());
            let retry_app = app.clone();
            std::thread::spawn(move || start_server(retry_app, clean));
        }
        return true;
    }
    if path == ACTION_OPEN_LOG {
        if let Some(dir) = log_dir {
            let _ = app.opener().open_path(dir.to_string_lossy().as_ref(), None::<&str>);
        }
        return true;
    }
    false
}

fn main() {
    let app = tauri::Builder::default()
        // Zwei Server dürfen nie dieselben Datenbanken öffnen.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .manage(Server(Mutex::new(ServerInner::default())))
        .setup(|app| {
            let (navigation, popup) = (app.handle().clone(), app.handle().clone());
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("Archon OS")
                .inner_size(1280.0, 820.0)
                .min_inner_size(860.0, 560.0)
                .center()
                .on_navigation(move |url| {
                    if handle_start_action(&navigation, url) {
                        return false;
                    }
                    let sidecar_port = navigation.state::<Server>().0.lock().unwrap().port;
                    let local = is_local(url, sidecar_port);
                    if !local && is_safe_external_url(url) {
                        let _ = navigation.opener().open_url(url.as_str(), None::<&str>);
                    }
                    local
                })
                .on_new_window(move |url, _| {
                    let sidecar_port = popup.state::<Server>().0.lock().unwrap().port;
                    if is_local(&url, sidecar_port) {
                        return NewWindowResponse::Allow;
                    }
                    if is_safe_external_url(&url) {
                        let _ = popup.opener().open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;
            let (handle, start) = (app.handle().clone(), window.url()?);
            std::thread::spawn(move || start_server(handle, start));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Archon-Fenster konnte nicht erstellt werden");
    app.run(|app, event| {
        if let RunEvent::Exit = event {
            stop_server(app);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn localhost_und_127_nur_auf_sidecar_port_erlaubt() {
        let ok_localhost = Url::parse("http://localhost:54321/app/").unwrap();
        let ok_ip = Url::parse("http://127.0.0.1:54321/app/").unwrap();
        let wrong_port = Url::parse("http://localhost:8501/app/").unwrap();
        let data_url = Url::parse("data:text/html,<script>alert(1)</script>").unwrap();
        let tauri_url = Url::parse("http://tauri.localhost/").unwrap();

        assert!(is_local(&ok_localhost, Some(54321)));
        assert!(is_local(&ok_ip, Some(54321)));
        assert!(!is_local(&wrong_port, Some(54321)));
        assert!(!is_local(&ok_localhost, None));
        assert!(!is_local(&data_url, Some(54321)));
        assert!(is_local(&tauri_url, None));
    }

    #[test]
    fn externe_urls_nur_http_und_https() {
        assert!(is_safe_external_url(&Url::parse("https://github.com/michaelbeatman/ARCHON-OS").unwrap()));
        assert!(is_safe_external_url(&Url::parse("http://example.org").unwrap()));
        assert!(!is_safe_external_url(&Url::parse("file:///C:/Windows/win.ini").unwrap()));
        assert!(!is_safe_external_url(&Url::parse("javascript:alert(1)").unwrap()));
    }

    #[test]
    fn ready_und_status_payloads_werden_sauber_geparst() {
        let (url, port) = parse_ready_payload(r#"{"url":"http://localhost:51234/__desktop/start?token=abc","port":51234}"#).unwrap();
        assert_eq!(url.host_str(), Some("localhost"));
        assert_eq!(port, Some(51234));
        assert_eq!(
            parse_status_text(r#"{"text":"Archon-Dienst startet …"}"#).as_deref(),
            Some("Archon-Dienst startet …")
        );
        assert!(parse_status_text(r#"{"text":"   "}"#).is_none());
    }
}
