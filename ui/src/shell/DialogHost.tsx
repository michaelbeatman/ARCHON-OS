// DialogHost — registriert alle nativen Dialoge direkt (Paket 6a: die
// generierte Dialog-Registry ist gelöscht). Öffnung per
// `archon:open-dialog`-Event (Bus-Handler und native onClick-Dispatches),
// Schließen per Backdrop, ✕ oder Escape.

import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ComponentType, type LazyExoticComponent } from "react";
import { createPortal } from "react-dom";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const DIALOG_COMPONENTS: Record<string, LazyExoticComponent<ComponentType<any>>> = {
  contexthelp: lazy(() => import("@/shell/ContextHelpDialog").then((m) => ({ default: m.ContextHelpDialog }))),
  avatarpicker: lazy(() => import("@/shell/AvatarPickerDialog").then((m) => ({ default: m.AvatarPickerDialog }))),
  llmpricecatalog: lazy(() => import("@/shell/LlmPriceCatalogDialog").then((m) => ({ default: m.LlmPriceCatalogDialog }))),
  sureprompts: lazy(() => import("@/shell/SurePromptsDialog").then((m) => ({ default: m.SurePromptsDialog }))),
  systemsettings: lazy(() => import("@/views/settings/SystemSettingsModal").then((m) => ({ default: m.SystemSettingsModal }))),
  brainthemestudio: lazy(() => import("@/shell/BrainThemeStudioDialog").then((m) => ({ default: m.BrainThemeStudioDialog }))),
  gatewaymanager: lazy(() => import("@/shell/GatewayManagerDialog").then((m) => ({ default: m.GatewayManagerDialog }))),
  setupwizard: lazy(() => import("@/shell/SetupWizardDialog").then((m) => ({ default: m.SetupWizardDialog }))),
  privacysettings: lazy(() => import("@/views/settings/PrivacySettingsDialog").then((m) => ({ default: m.PrivacySettingsDialog }))),
  newtask: lazy(() => import("@/shell/NewTaskDialog").then((m) => ({ default: m.NewTaskDialog }))),
};

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/^open|^show/, "")
    .replace(/modalview|dialogview|view|modal|dialog/g, "")
    .replace(/[^a-z0-9]+/g, "");

const ALIASES: Record<string, string> = {
  archonsetupwizard: "setupwizard",
  onboardingwizard: "setupwizard",
  avatarlibrary: "avatarpicker",
  pricecatalogforagenttab: "llmpricecatalog",
  pricecatalogforchairman: "llmpricecatalog",
  pricecatalogforprofileeditor: "llmpricecatalog",
  opsnewtask: "newtask",
};

interface AvatarMeta {
  id: string;
  filename: string;
  url: string;
  color_group?: string;
  color_name?: string;
}

function AvatarLibraryContent({ seq }: { seq: number }) {
  const [items, setItems] = useState<AvatarMeta[]>([]);
  const [color, setColor] = useState<string>("all");
  const [gridHost, setGridHost] = useState<HTMLElement | null>(null);
  const [filterHost, setFilterHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    let alive = true;
    const find = () => {
      const g = document.getElementById("avatar-library-grid");
      const f = document.getElementById("avatar-color-filters");
      if (g && f && alive) {
        setGridHost(g);
        setFilterHost(f);
        return true;
      }
      return false;
    };
    if (find()) return;
    const iv = window.setInterval(() => {
      if (find()) window.clearInterval(iv);
    }, 50);
    const to = window.setTimeout(() => window.clearInterval(iv), 3000);
    return () => {
      alive = false;
      window.clearInterval(iv);
      window.clearTimeout(to);
    };
  }, [seq]);

  useEffect(() => {
    let alive = true;
    fetch("/static/avatars/avatars_metadata.json")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        if (alive && Array.isArray(d)) setItems(d);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const colors = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of items) {
      if (a.color_group && !map.has(a.color_group)) {
        map.set(a.color_group, a.color_name || a.color_group);
      }
    }
    return [...map.entries()];
  }, [items]);

  const visible = useMemo(
    () => (color === "all" ? items : items.filter((a) => a.color_group === color)),
    [items, color],
  );

  const pickAvatar = (url: string) => {
    const hidden = document.getElementById("prof-edit-avatar") as HTMLInputElement | null;
    if (hidden) hidden.value = url;
    const preview = document.getElementById("prof-edit-avatar-preview") as HTMLImageElement | null;
    if (preview) preview.src = url;
    // Paket 5a: native Editoren (React-State statt DOM-Felder) haengen hier dran.
    window.dispatchEvent(new CustomEvent("archon:avatar-picked", { detail: { url } }));
    window.dispatchEvent(new CustomEvent("archon:close-dialog"));
  };

  return (
    <>
      {filterHost &&
        createPortal(
          <div style={{ display: "contents" }}>
            <button
              type="button"
              onClick={() => setColor("all")}
              className={`px-2.5 py-1 rounded-lg border cursor-pointer transition shrink-0 ${
                color === "all"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 border-transparent font-bold"
                  : "bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:bg-[var(--secondary)]"
              }`}
            >
              Alle ({items.length})
            </button>
            {colors.map(([g, label]) => (
              <button
                key={g}
                type="button"
                onClick={() => setColor(g)}
                className={`px-2.5 py-1 rounded-lg border cursor-pointer transition shrink-0 ${
                  color === g
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 border-transparent font-bold"
                    : "bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:bg-[var(--secondary)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>,
          filterHost,
        )}
      {gridHost &&
        createPortal(
          <div style={{ display: "contents" }}>
            {visible.map((a) => (
              <button
                key={a.id || a.filename}
                type="button"
                onClick={() => pickAvatar(a.url)}
                className="group flex flex-col items-center gap-1.5 p-2 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:border-[var(--ds-accent)] hover:shadow-md transition cursor-pointer"
              >
                <img
                  src={a.url}
                  alt={a.filename}
                  loading="lazy"
                  decoding="async"
                  className="w-20 h-20 rounded-full object-cover border border-[var(--border)] group-hover:scale-105 transition"
                />
                <span className="text-xs font-mono font-sans! text-[var(--muted-foreground)] truncate max-w-full">
                  {a.id}
                </span>
              </button>
            ))}
          </div>,
          gridHost,
        )}
    </>
  );
}

export function DialogHost() {
  const [key, setKey] = useState<string | null>(null);
  const [dialogDetail, setDialogDetail] = useState<{ args?: unknown[]; assignee?: string } | null>(null);
  const [seq, setSeq] = useState(0);
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<{ name?: string; id?: string; args?: unknown[]; assignee?: string }>).detail;
      const rawWanted = normalize(detail?.name || detail?.id || "");
      const wanted = ALIASES[rawWanted] || rawWanted;
      if (!wanted) return;
      const keys = Object.keys(DIALOG_COMPONENTS);
      // 1:1, dann Teiltreffer in beide Richtungen
      const exact = keys.find((k) => k === wanted);
      const partial =
        exact ||
        keys.find((k) => k.startsWith(wanted) || wanted.startsWith(k)) ||
        keys.find((k) => k.includes(wanted) || wanted.includes(k));
      if (partial) {
        setDialogDetail(detail ?? null);
        setKey(partial);
        setSeq((n) => n + 1);
      } else {
        // eslint-disable-next-line no-console
        console.info("[dialog-host] kein Dialog für", detail?.name, "— Kandidaten:", keys.slice(0, 5));
      }
    };
    const onClose = () => {
      setKey(null);
      setDialogDetail(null);
    };
    window.addEventListener("archon:open-dialog", onOpen as EventListener);
    window.addEventListener("archon:close-dialog", onClose);
    return () => {
      window.removeEventListener("archon:open-dialog", onOpen as EventListener);
      window.removeEventListener("archon:close-dialog", onClose);
    };
  }, []);

  useEffect(() => {
    if (!key) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setKey(null);
    };
    window.addEventListener("keydown", close);
    // Capture-Marup trägt überall `hidden`; der Host steuert die Sichtbarkeit.
    // Capture-Markup trägt überall `hidden`; der Lazy-Import braucht Zeit.
    // Deshalb pollen statt einmalig nach 30 ms.
    const iv = window.setInterval(() => {
      const root = hostRef.current;
      if (!root) return;
      let any = false;
      root.querySelectorAll<HTMLElement>(".hidden, [aria-hidden='true']").forEach((el) => {
        el.classList.remove("hidden");
        el.removeAttribute("aria-hidden");
        if (getComputedStyle(el).display === "none") el.style.display = "block";
        any = true;
      });
      if (any) window.clearInterval(iv);
    }, 80);
    window.setTimeout(() => window.clearInterval(iv), 4000);
    return () => {
      window.removeEventListener("keydown", close);
      window.clearInterval(iv);
    };
  }, [key, seq]);

  if (!key) return null;
  const Comp = DIALOG_COMPONENTS[key];
  if (!Comp) return null;

  // M97: Setup-Wizard, NewTaskDialog und SystemSettingsModal tragen eigene Modal-Chrome (Backdrop + ✕) —
  // kein zusätzlicher Host-Rahmen / Doppel-Backdrop / doppeltes ✕.
  if (key === "setupwizard" || key === "newtask" || key === "systemsettings") {
    return (
      <Suspense fallback={null}>
        <Comp
          key={seq}
          detail={dialogDetail}
          onClose={() => {
            setKey(null);
            setDialogDetail(null);
          }}
        />
      </Suspense>
    );
  }

  return (
    <>
      <div
        onClick={() => setKey(null)}
        className="archon-modal-layer archon-modal-shade"
        style={{
          position: "fixed",
          inset: 0,
          background: "var(--archon-modal-backdrop-color, rgba(0, 0, 0, 0.72))",
          backdropFilter: "blur(var(--archon-modal-blur, 4px))",
          zIndex: 100,
        }}
      />
      <div
        role="presentation"
        onClick={(e) => e.stopPropagation()}
        style={{ position: "fixed", inset: 0, zIndex: 110, overflow: "auto", pointerEvents: "none" }}
      >
        <div style={{ pointerEvents: "auto" }} key={seq} ref={hostRef}>
          <Suspense fallback={null}>
            <Comp />
          </Suspense>
          {key === "avatarpicker" && <AvatarLibraryContent seq={seq} />}
        </div>
      </div>
      <button
        type="button"
        onClick={() => setKey(null)}
        title="Dialog schließen (Esc)"
        data-testid="shell.dialog-host.close"
        style={{
          position: "fixed",
          top: 14,
          right: 14,
          zIndex: 115,
          padding: "6px 12px",
          borderRadius: "var(--ds-radius-md, 8px)",
          border: "1px solid var(--ds-border, #e2e8f0)",
          background: "var(--ds-bg-surface, #fff)",
          color: "var(--ds-text-primary, #0f172a)",
          fontSize: 12,
          fontWeight: 600,
          cursor: "pointer",
          boxShadow: "0 6px 18px rgba(0,0,0,.18)",
        }}
      >
        ✕ Schließen
      </button>
    </>
  );
}
