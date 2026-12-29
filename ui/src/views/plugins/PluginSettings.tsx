import { useState } from "react";
import { Box, Cpu, FlaskConical, Hand, KeyRound, Network, Plus, Save, Send, Trash2 } from "lucide-react";
import { Button, ConfirmDialog, Fold, Input, Pane, Switch } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { FIELD_CLASS } from "@/views/operations/NewTaskParts";
import { ADAPTER_LABELS, type AexItem } from "./arcxTypes";
import { safetyLines, type SafetyKind } from "./pluginText";

const SAFETY_ICON: Record<SafetyKind, typeof Send> = { effect: Send, ask: Hand, key: KeyRound, model: Cpu, net: Network, box: Box };
const SWITCH_CLASS = "shrink-0 [&_button[aria-checked=true]]:bg-[var(--ds-text-primary)]";

type Network_ = "none" | "local" | "allowlist";
type Slot = "none" | "sidebar" | "operations_tab";

/** Zugang, Einstellungen und Technik eines Plugins; ein Knopf speichert alles. */
export function PluginSettings({
  item,
  busy,
  setBusy,
  onToggle,
  onChanged,
  onMessage,
}: {
  item: AexItem;
  busy: boolean;
  setBusy: (value: boolean) => void;
  onToggle: (enabled: boolean) => void;
  /** Lädt den Katalog neu; ohne Kennung nach dem Entfernen. */
  onChanged: (id?: string) => Promise<void>;
  onMessage: (tone: "ok" | "bad", text: string) => void;
}) {
  const mf = item.manifest;
  const [settingsDraft, setSettingsDraft] = useState<Record<string, unknown>>(() => ({ ...(mf.settings ?? {}) }));
  const [newSettingKey, setNewSettingKey] = useState("");
  const [newSettingVal, setNewSettingVal] = useState("");
  const [inputDefaults, setInputDefaults] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(mf.inputs ?? {}).map(([k, p]) => [k, p.default === undefined || p.default === null ? "" : String(p.default)])),
  );
  const [endpointDraft, setEndpointDraft] = useState(mf.adapter.endpoint || mf.adapter.module_path || mf.adapter.wasm_path || "");
  const [commandDraft, setCommandDraft] = useState((mf.adapter.command ?? []).join(" "));
  const [topicDraft, setTopicDraft] = useState(mf.adapter.topic || mf.adapter.ros_action || "");
  const [timeoutDraft, setTimeoutDraft] = useState(String(mf.adapter.timeout_sec ?? 120));
  const [networkDraft, setNetworkDraft] = useState<Network_>(mf.adapter.network ?? "none");
  const [surfaceEnabledDraft, setSurfaceEnabledDraft] = useState(Boolean(mf.ui?.surface?.enabled));
  const [surfaceSlotDraft, setSurfaceSlotDraft] = useState<Slot>(mf.ui?.surface?.slot ?? "none");
  const [surfaceLabelDraft, setSurfaceLabelDraft] = useState(mf.ui?.surface?.label || mf.name);
  const [surfaceUrlDraft, setSurfaceUrlDraft] = useState(mf.ui?.surface?.iframe_url || "");
  const [secretInputs, setSecretInputs] = useState<Record<string, string>>({});
  const [testResult, setTestResult] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const fail = (e: unknown, fallback: string) => onMessage("bad", e instanceof Error ? e.message : fallback);
  const path = `/api/aex/${encodeURIComponent(mf.id)}`;

  const save = async () => {
    setBusy(true);
    try {
      const secrets = Object.fromEntries(Object.entries(secretInputs).flatMap(([k, v]) => (v.trim() ? [[k, v.trim()]] : [])));
      if (Object.keys(secrets).length) {
        await apiFetch(`${path}/credentials`, { method: "POST", body: JSON.stringify({ secrets }) });
        setSecretInputs({});
      }
      const nextInputs = { ...(mf.inputs ?? {}) };
      for (const [k, v] of Object.entries(inputDefaults)) {
        if (nextInputs[k]) {
          nextInputs[k] = { ...nextInputs[k]!, default: v };
        }
      }
      const nextAdapter = {
        ...mf.adapter,
        timeout_sec: Math.max(5, Number(timeoutDraft) || 120),
        network: networkDraft,
      };
      if (mf.adapter.type === "cli") {
        nextAdapter.command = commandDraft.trim().split(/\s+/).filter(Boolean);
      } else if (mf.adapter.type === "python_module") {
        nextAdapter.module_path = endpointDraft.trim();
      } else if (mf.adapter.type === "wasm") {
        nextAdapter.wasm_path = endpointDraft.trim();
      } else if (["http", "a2a", "mqtt", "ros2"].includes(mf.adapter.type)) {
        nextAdapter.endpoint = endpointDraft.trim();
      }
      if (mf.adapter.type === "mqtt") nextAdapter.topic = topicDraft.trim();
      if (mf.adapter.type === "ros2") nextAdapter.ros_action = topicDraft.trim();

      const hasSurfaceIntent =
        Boolean(mf.ui?.surface) || surfaceEnabledDraft || surfaceSlotDraft !== "none" || Boolean(surfaceUrlDraft.trim());
      const nextExpose = Array.from(
        new Set([
          ...(mf.expose_as ?? ["workflow_node", "agent_tool"]),
          ...(hasSurfaceIntent ? ["ui_surface"] : []),
        ]),
      );
      const nextUi = {
        ...(mf.ui ?? {}),
        ...(hasSurfaceIntent
          ? {
              surface: {
                enabled: surfaceEnabledDraft,
                slot: surfaceSlotDraft,
                sidebar_section: mf.ui?.surface?.sidebar_section ?? "extensions",
                embed_mode: mf.builtin && mf.ui?.surface?.embed_mode === "native_route" ? "native_route" : "iframe_sandbox",
                label: surfaceLabelDraft.trim() || mf.name,
                subtitle: mf.ui?.surface?.subtitle || (mf.description ?? "").slice(0, 60),
                route: mf.builtin && mf.ui?.surface?.embed_mode === "native_route" ? mf.ui?.surface?.route || "" : "",
                iframe_url: surfaceUrlDraft.trim(),
              },
            }
          : {}),
      };

      await apiFetch(`${path}/config`, {
        method: "PUT",
        body: JSON.stringify({ expose_as: nextExpose, ui: nextUi, settings: settingsDraft, inputs: nextInputs, adapter: nextAdapter }),
      });
      onMessage("ok", `„${mf.name}“ gespeichert.`);
      window.dispatchEvent(new CustomEvent("archon:aex-updated"));
      await onChanged(mf.id);
    } catch (e) {
      fail(e, "Speichern fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setTestResult(null);
    try {
      const res = await apiFetch<{ status: string; content?: string; error?: string }>(`${path}/test`, {
        method: "POST",
        body: JSON.stringify({ params: inputDefaults }),
      });
      setTestResult(res.content || res.error || JSON.stringify(res));
    } catch (e) {
      setTestResult(`Fehler: ${e instanceof Error ? e.message : "Test fehlgeschlagen"}`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setConfirming(false);
    setBusy(true);
    try {
      await apiFetch(path, { method: "DELETE" });
      onMessage("ok", `„${mf.name}“ entfernt.`);
      window.dispatchEvent(new CustomEvent("archon:aex-updated"));
      await onChanged();
    } catch (e) {
      fail(e, "Entfernen fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const type = mf.adapter.type;
  const text = (id: string, label: React.ReactNode, value: string, onChange: (v: string) => void, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label key={id} className="block space-y-1">
      <span className="block text-[13px] font-semibold">{label}</span>
      <input {...extra} value={value} onChange={(e) => onChange(e.target.value)} className={FIELD_CLASS} />
    </label>
  );
  const removable = !(mf.builtin && type === "core_hook");

  return (
    <Pane className="flex min-h-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[14px] font-semibold">{mf.enabled !== false ? "Eingeschaltet" : "Ausgeschaltet"}</span>
          <Switch checked={mf.enabled !== false} onCheckedChange={onToggle} disabled={busy} aria-label={`${mf.name} ein- oder ausschalten`} className={SWITCH_CLASS} />
        </div>

        {item.credential_status?.map((cred) => (
          <label key={cred.env_key} className="block space-y-1">
            <span className="block text-[13px] font-semibold" title={cred.env_key}>
              {cred.label}{" "}
              <span className={cred.configured ? "font-normal text-[var(--ds-text-muted)]" : cred.required ? "font-normal text-amber-700 dark:text-amber-400" : "font-normal text-[var(--ds-text-muted)]"}>
                {cred.configured ? "gespeichert" : cred.required ? "fehlt, Pflicht" : "freiwillig"}
              </span>
            </span>
            <input
              type="password"
              name={`arcx_secret_${cred.env_key}`}
              autoComplete="new-password"
              data-lpignore="true"
              data-1p-ignore="true"
              value={secretInputs[cred.env_key] ?? ""}
              onChange={(e) => setSecretInputs((prev) => ({ ...prev, [cred.env_key]: e.target.value }))}
              placeholder={cred.configured ? "leer lassen zum Behalten" : "Wert einfügen"}
              className={FIELD_CLASS}
            />
            <span className="block text-xs text-[var(--ds-text-muted)]">{cred.description}</span>
          </label>
        ))}

        {Object.entries(settingsDraft).map(([k, val]) =>
          typeof val === "boolean" ? (
            <div key={k} className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-semibold">{k}</span>
              <Switch checked={val} onCheckedChange={(v) => setSettingsDraft((prev) => ({ ...prev, [k]: v }))} aria-label={k} className={SWITCH_CLASS} />
            </div>
          ) : (
            text(`s-${k}`, k, String(val ?? ""), (v) => setSettingsDraft((prev) => ({ ...prev, [k]: typeof val === "number" ? Number(v) : v })), {
              type: typeof val === "number" ? "number" : "text",
            })
          ),
        )}

        {Object.entries(mf.inputs ?? {}).map(([k, port]) =>
          text(
            `i-${k}`,
            <>
              {k} <span className="font-normal text-[var(--ds-text-muted)]">{port.required ? "Pflicht" : "Vorgabe"}</span>
            </>,
            inputDefaults[k] ?? "",
            (v) => setInputDefaults((prev) => ({ ...prev, [k]: v })),
            { placeholder: port.description || "" },
          ),
        )}

        <div className="space-y-2 border-t border-[var(--ds-border)] pt-3">
          <h3 className="text-[13px] font-semibold">Sicherheit</h3>
          {safetyLines(mf).map((line) => {
            const Icon = SAFETY_ICON[line.kind];
            return (
              <p key={line.kind} className="flex items-center gap-2 text-[13px]">
                <Icon className="h-4 w-4 shrink-0 text-[var(--ds-text-muted)]" />
                {line.text}
              </p>
            );
          })}
        </div>

        <div className="border-t border-[var(--ds-border)] pt-2">
          <Fold label="Eigener Menüpunkt">
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[13px]">In Archon einblenden</span>
                <Switch checked={surfaceEnabledDraft} onCheckedChange={setSurfaceEnabledDraft} disabled={busy} aria-label="Eigenen Menüpunkt einblenden" className={SWITCH_CLASS} />
              </div>
              <label className="block space-y-1">
                <span className="block text-[13px] font-semibold">Wo</span>
                <select value={surfaceSlotDraft} onChange={(e) => setSurfaceSlotDraft(e.target.value as Slot)} className={FIELD_CLASS}>
                  <option value="none">Kein Menüpunkt</option>
                  <option value="sidebar">Linke Seitenleiste</option>
                  <option value="operations_tab">Reiter unter Operations</option>
                </select>
              </label>
              {text("label", "Menü-Titel", surfaceLabelDraft, setSurfaceLabelDraft, { placeholder: mf.name })}
              {mf.builtin && mf.ui?.surface?.embed_mode === "native_route"
                ? null
                : text("url", "Adresse der Ansicht", surfaceUrlDraft, setSurfaceUrlDraft, { placeholder: "http://127.0.0.1:8188" })}
              <p className="text-xs text-[var(--ds-text-muted)]">Fremde Ansichten laufen abgeschottet in einem eigenen Rahmen.</p>
            </div>
          </Fold>
          <Fold label="Technik und eigene Werte">
            <div className="space-y-3 pt-2">
              <p className="text-xs text-[var(--ds-text-muted)] select-text">
                {mf.id} · {ADAPTER_LABELS[type] ?? type}
                {mf.adapter.protocol ? ` · ${mf.adapter.protocol}` : ""}
              </p>
              {type === "cli" ? text("cmd", "Befehl", commandDraft, setCommandDraft) : null}
              {type !== "cli" && type !== "core_hook"
                ? text("end", type === "python_module" ? "Modulpfad" : type === "wasm" ? "WASM-Datei" : "Adresse", endpointDraft, setEndpointDraft)
                : null}
              {type === "mqtt" || type === "ros2" ? text("topic", type === "mqtt" ? "MQTT-Topic" : "ROS-2-Topic oder Aktion", topicDraft, setTopicDraft) : null}
              {text("timeout", "Zeitgrenze in Sekunden", timeoutDraft, setTimeoutDraft, { type: "number", min: 5, max: 3600 })}
              <label className="block space-y-1">
                <span className="block text-[13px] font-semibold">Netzregel</span>
                <select value={networkDraft} onChange={(e) => setNetworkDraft(e.target.value as Network_)} className={FIELD_CLASS}>
                  <option value="none">Kein Netz</option>
                  <option value="local">Nur lokal</option>
                  <option value="allowlist">Freigegebene Adressen</option>
                </select>
              </label>
              <div className="space-y-1">
                <span className="block text-[13px] font-semibold">Eigener Wert</span>
                <div className="flex items-center gap-1.5">
                  <Input value={newSettingKey} onChange={(e) => setNewSettingKey(e.target.value)} placeholder="Name" aria-label="Name" />
                  <Input value={newSettingVal} onChange={(e) => setNewSettingVal(e.target.value)} placeholder="Wert" aria-label="Wert" />
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label="Wert hinzufügen"
                    onClick={() => {
                      if (!newSettingKey.trim()) return;
                      setSettingsDraft((prev) => ({ ...prev, [newSettingKey.trim()]: newSettingVal }));
                      setNewSettingKey("");
                      setNewSettingVal("");
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <p className="text-xs break-all text-[var(--ds-text-muted)] select-text">
                Verfügbar als: {[...(mf.expose_as ?? []), ...(item.core_hook_info?.wired_hooks ?? []).map((h) => `Hook ${h}`)].join(", ") || "—"}
                <br />
                Prüfsumme: {item.sha256.slice(0, 24)}…
              </p>
            </div>
          </Fold>
        </div>
        {testResult ? <pre className="max-h-48 overflow-auto rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 text-xs break-words whitespace-pre-wrap">{testResult}</pre> : null}
      </div>

      <div className="flex shrink-0 items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
        <Button variant="secondary" onClick={() => void test()} disabled={busy}>
          <FlaskConical className="h-4 w-4" />
          Testen
        </Button>
        {removable ? (
          <Button variant="ghost" onClick={() => setConfirming(true)} disabled={busy} title="Entfernen" aria-label="Plugin entfernen">
            <Trash2 className="h-4 w-4" />
          </Button>
        ) : null}
        <span className="ml-auto">
          <Button variant="primary" onClick={() => void save()} disabled={busy}>
            <Save className="h-4 w-4" />
            Speichern
          </Button>
        </span>
      </div>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => void remove()}
        title={`„${mf.name}“ entfernen?`}
        description="Das Plugin wird gelöscht. Willst du es nur ruhen lassen, schalte es aus."
        confirmLabel="Entfernen"
        tone="danger"
      />
    </Pane>
  );
}
