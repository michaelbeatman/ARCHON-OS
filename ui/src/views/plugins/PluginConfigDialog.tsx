/**
 * PluginConfigDialog — Formular aus dem Manifest-`settings_schema`
 * (JSON-Schema-artig: `{type:"object", properties:{feld:{type,title,default,enum?}}}`),
 * Fallback JSON-Textarea. Speichern über POST `/api/v1/plugins/{id}/config`;
 * der Endpunkt meldet Fehler als HTTP 200 mit `status:"error"` — der Body
 * wird geprüft und als Fehler gezeigt. Admin-gated (503-Banner).
 */
import { useEffect, useState } from "react";
import { Button, Input, Modal, Select } from "@/components/ui";
import { errorText } from "./usePlugins";

type Rec = Record<string, unknown>;

function asRec(v: unknown): Rec {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {};
}

interface FieldDef {
  key: string;
  title: string;
  type: string;
  enumValues?: string[];
}

function schemaFields(schema: Rec): FieldDef[] {
  const props = asRec(schema.properties);
  const source = Object.keys(props).length > 0 ? props : schema.type === "object" ? {} : schema;
  return Object.entries(source)
    .filter(([, v]) => v !== null && typeof v === "object" && !Array.isArray(v))
    .map(([key, raw]) => {
      const def = raw as Rec;
      return {
        key,
        title: String(def.title ?? def.description ?? key),
        type: String(def.type ?? "string"),
        enumValues: Array.isArray(def.enum) ? def.enum.map(String) : undefined,
      };
    });
}

export function PluginConfigDialog({
  pluginId,
  pluginName,
  onClose,
  onSaved,
}: {
  pluginId: string | null;
  pluginName?: string;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fields, setFields] = useState<FieldDef[]>([]);
  const [values, setValues] = useState<Rec>({});
  const [rawJson, setRawJson] = useState("");
  const [useRaw, setUseRaw] = useState(false);

  useEffect(() => {
    if (!pluginId) return;
    let alive = true;
    setLoading(true);
    setError(null);
    setNotice(null);
    void (async () => {
      try {
        const res = await fetch(`/api/v1/plugins/${encodeURIComponent(pluginId)}/config`, {
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        });
        const data = (await res.json().catch(() => ({}))) as Rec & { detail?: unknown };
        if (!alive) return;
        if (!res.ok) {
          const d = data.detail;
          setError(errorText(res.status, typeof d === "string" ? d : d && typeof d === "object" ? String((d as { code?: string }).code ?? res.status) : `HTTP ${res.status}`));
          return;
        }
        const config = asRec(data.config);
        const defs = schemaFields(asRec(data.schema));
        setFields(defs);
        setValues(config);
        setRawJson(JSON.stringify(config, null, 2));
        setUseRaw(defs.length === 0);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Fehler");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [pluginId]);

  async function save() {
    if (!pluginId) return;
    let payload: Rec;
    if (useRaw) {
      try {
        payload = asRec(JSON.parse(rawJson));
      } catch {
        setError("JSON ist ungültig — bitte korrigieren.");
        return;
      }
    } else {
      payload = { ...values };
      for (const f of fields) {
        const v = values[f.key];
        if (f.type === "number" || f.type === "integer") {
          const n = Number(v);
          payload[f.key] = Number.isFinite(n) ? n : v;
        }
      }
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/plugins/${encodeURIComponent(pluginId)}/config`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as Rec & { detail?: unknown };
      if (!res.ok) {
        const d = data.detail;
        setError(errorText(res.status, typeof d === "string" ? d : `HTTP ${res.status}`));
        return;
      }
      // Fehler kommt als HTTP 200 mit status:"error" zurück.
      if (String(data.status ?? "") !== "success") {
        setError("Speichern vom Server abgelehnt (status ≠ success).");
        return;
      }
      setNotice("Konfiguration gespeichert.");
      onSaved?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setSaving(false);
    }
  }

  const setField = (key: string, v: unknown) => setValues((prev) => ({ ...prev, [key]: v }));

  return (
    <Modal
      open={pluginId !== null}
      onClose={onClose}
      size="lg"
      title={`Plugin-Konfiguration${pluginName ? ` — ${pluginName}` : ""}`}
      subtitle={pluginId ?? undefined}
      footer={
        <>
          <span className="mr-auto text-xs font-mono font-sans! text-[var(--text-muted)]" role="status">
            {notice ?? ""}
          </span>
          {fields.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setUseRaw((v) => !v)}>
              {useRaw ? "Formular" : "JSON"}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" size="sm" onClick={() => void save()} disabled={saving || loading || !!error}>
            {saving ? "Speichere …" : "Speichern"}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-xs">
        {loading && <p className="font-mono font-sans! text-xs text-[var(--text-muted)]">Lade Konfiguration …</p>}
        {error && (
          <div role="alert" className="rounded-[var(--radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 font-mono font-sans! text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
            {error}
          </div>
        )}
        {!loading && !error && useRaw ? (
          <textarea
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
            rows={12}
            spellCheck={false}
            className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2.5 py-2 font-mono font-sans! text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            aria-label="Plugin-Konfiguration als JSON"
          />
        ) : (
          !loading &&
          !error &&
          fields.map((f) => (
            <div key={f.key}>
              <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]" htmlFor={`plugin-cfg-${f.key}`}>
                {f.title} <span className="font-mono font-sans! normal-case">({f.key})</span>
              </label>
              {f.enumValues ? (
                <Select id={`plugin-cfg-${f.key}`} className="w-full" value={String(values[f.key] ?? "")} onChange={(e) => setField(f.key, e.target.value)}>
                  <option value="">—</option>
                  {f.enumValues.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </Select>
              ) : f.type === "boolean" ? (
                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <input
                    id={`plugin-cfg-${f.key}`}
                    type="checkbox"
                    checked={Boolean(values[f.key])}
                    onChange={(e) => setField(f.key, e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
                  />
                  Aktiv
                </label>
              ) : (
                <Input
                  id={`plugin-cfg-${f.key}`}
                  type={f.type === "number" || f.type === "integer" ? "number" : "text"}
                  value={values[f.key] === undefined || values[f.key] === null ? "" : String(values[f.key])}
                  onChange={(e) => setField(f.key, e.target.value)}
                  className="w-full"
                />
              )}
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
