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
const STOP_TIMEOUT: Duration = Duration::from_secs(20);

struct Server(Mutex<Option<Child>>);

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
        fs::rename(log, log.with_extension("alt.log"))?;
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

fn show_error(app: &AppHandle, start: &Url, message: &str) {
    let mut url = start.clone();
    url.query_pairs_mut().clear().append_pair("fehler", message);
    show(app, url);
}

fn start_server(app: AppHandle, start: Url) {
    let log = match app.path().app_local_data_dir() {
        Ok(dir) => plain(dir).join("server.log"),
        Err(error) => return show_error(&app, &start, &error.to_string()),
    };
    if let Some(dir) = log.parent() {
        if let Err(error) = fs::create_dir_all(dir) {
            return show_error(&app, &start, &error.to_string());
        }
    }
    let mut child = match spawn_server(&app, &log) {
        Ok(child) => child,
        Err(error) => return show_error(&app, &start, &error.to_string()),
    };
    let stdout = child.stdout.take();
    app.state::<Server>().0.lock().unwrap().replace(child);

    let mut ready = false;
    // Weiterlesen, auch wenn Archon läuft: Eine volle Pipe hielte den Server an.
    for line in stdout.into_iter().flat_map(|out| BufReader::new(out).split(b'\n')).map_while(Result::ok) {
        let line = String::from_utf8_lossy(&line);
        let Some(payload) = line.strip_prefix(READY) else { continue };
        let url = serde_json::from_str::<serde_json::Value>(payload)
            .ok()
            .and_then(|value| value["url"].as_str().and_then(|url| Url::parse(url).ok()));
        if let Some(url) = url {
            ready = true;
            show(&app, url);
        }
    }
    let text = if ready { "Archon wurde unerwartet beendet." } else { "Der Server hat sich beim Start beendet." };
    show_error(&app, &start, &format!("{text} Einzelheiten stehen in {}", log.display()));
}

fn stop_server(app: &AppHandle) {
    let Some(mut child) = app.state::<Server>().0.lock().unwrap().take() else { return };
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

fn is_local(url: &Url) -> bool {
    matches!(url.scheme(), "tauri" | "about" | "blob" | "data")
        || matches!(url.host_str(), Some("127.0.0.1" | "tauri.localhost"))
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
        .manage(Server(Mutex::new(None)))
        .setup(|app| {
            let (navigation, popup) = (app.handle().clone(), app.handle().clone());
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("Archon OS")
                .inner_size(1400.0, 900.0)
                .min_inner_size(900.0, 600.0)
                .on_navigation(move |url| {
                    let local = is_local(url);
                    if !local {
                        let _ = navigation.opener().open_url(url.as_str(), None::<&str>);
                    }
                    local
                })
                .on_new_window(move |url, _| {
                    if is_local(&url) {
                        return NewWindowResponse::Allow;
                    }
                    let _ = popup.opener().open_url(url.as_str(), None::<&str>);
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
