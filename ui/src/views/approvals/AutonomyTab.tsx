import { useEffect, useState } from "react";
import { Activity, ArrowRight, Brain, Check, ChevronRight, Gauge, Lock, Repeat, Rocket, Scale, Search, Shield, Sparkles, Users } from "lucide-react";
import { Button, Fold, Hint, IconTile, Input, Pane, Skeleton, Switch } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { goTo } from "@/lib/navigate";
import { FIELD_CLASS, TaskSwitch } from "@/views/operations/NewTaskParts";
import { AREAS, AREA_INFO, MODULES, PRESETS, asRec, buildPayload, displayValue, type FieldDef, type PresetId, type Rec } from "./autonomyData";
import { MemoryCleanup } from "./MemoryCleanup";

const AREA_ICONS = [Activity, Users, Gauge, Brain, Repeat, Lock, Sparkles];
const PRESET_ICONS = { careful: Shield, balanced: Scale, free: Rocket } as const;
const SWITCH_CLASS = "shrink-0 [&_button[aria-checked=true]]:bg-[var(--ds-text-primary)]";

function formFrom(settings: Rec): Rec {
  const form: Rec = {};
  for (const area of AREAS) {
    for (const group of area.groups) {
      form[group.key] = Object.fromEntries(group.fields.map((f) => [f.key, displayValue(asRec(settings[group.key]), f)]));
    }
  }
  return form;
}

const same = (a: unknown, b: unknown) => String(a ?? "") === String(b ?? "");

export function AutonomyTab() {
  const [settings, setSettings] = useState<Rec>({});
  const [saved, setSaved] = useState<Rec>({});
  const [form, setForm] = useState<Rec>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [areaIndex, setAreaIndex] = useState(0);
  const [query, setQuery] = useState("");

  useEffect(() => {
    void apiFetch<Rec>("/api/settings/autonomy-modules")
      .then((data) => {
        const s = asRec(data.settings);
        setSettings(s);
        setSaved(formFrom(s));
        setForm(formFrom(s));
      })
      .catch((err) => setMessage({ tone: "bad", text: err instanceof Error ? err.message : String(err) }))
      .finally(() => setLoading(false));
  }, []);

  const valueOf = (group: string, field: string) => asRec(form[group])[field];
  const setField = (group: string, field: string, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [group]: { ...asRec(prev[group]), [field]: value } }));
    setMessage(null);
  };

  const changes = AREAS.flatMap((a) => a.groups).reduce(
    (sum, g) => sum + g.fields.filter((f) => !same(asRec(form[g.key])[f.key], asRec(saved[g.key])[f.key])).length,
    0,
  );

  const activePreset = (Object.keys(PRESETS) as PresetId[]).find((id) =>
    Object.entries(PRESETS[id].values).every(([g, fields]) => Object.entries(fields).every(([f, v]) => same(valueOf(g, f), v))),
  );
  const applyPreset = (id: PresetId) => {
    setForm((prev) => {
      const next = { ...prev };
      for (const [g, fields] of Object.entries(PRESETS[id].values)) next[g] = { ...asRec(prev[g]), ...fields };
      return next;
    });
    setMessage(null);
  };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const payload = buildPayload(settings, form);
      const data = await apiFetch<Rec>("/api/settings/autonomy-modules", { method: "POST", body: JSON.stringify(payload) });
      if (data.status !== "success") throw new Error("Speichern nicht bestätigt");
      setSettings(payload);
      setSaved(formFrom(payload));
      setForm(formFrom(payload));
      setMessage({ tone: "ok", text: "Gespeichert." });
    } catch (err) {
      setMessage({ tone: "bad", text: err instanceof Error ? err.message : String(err) });
    }
    setSaving(false);
  };

  if (loading) return <Skeleton className="h-64 rounded-[12px]" />;

  const needle = query.trim().toLowerCase();
  const matches = (key: string, fields: FieldDef[]) => {
    const [name, hint] = MODULES[key] ?? [key, ""];
    return !needle || [name, hint, key, ...fields.map((f) => f.label)].join(" ").toLowerCase().includes(needle);
  };
  const groups = needle ? AREAS.flatMap((a) => a.groups).filter((g) => matches(g.key, g.fields)) : (AREAS[areaIndex]?.groups ?? []);

  return (
    <div className="grid h-full min-h-0 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <div className="min-h-0 space-y-3 lg:overflow-y-auto">
        <div className="grid gap-3 sm:grid-cols-3">
          {(Object.keys(PRESETS) as PresetId[]).map((id) => {
            const Icon = PRESET_ICONS[id];
            const p = PRESETS[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => applyPreset(id)}
                aria-pressed={activePreset === id}
                title={p.summary}
                className={cn(
                  "cursor-pointer rounded-[12px] border bg-[var(--ds-bg-surface)] px-4 py-3 text-left",
                  activePreset === id ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]",
                )}
              >
                <span className="flex items-center gap-2 text-[13px] font-semibold">
                  <Icon className="h-4 w-4" />
                  {p.title}
                </span>
                <span className="block text-xs text-[var(--ds-text-muted)]">{p.hint}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-[var(--ds-text-muted)]">
          {activePreset ? PRESETS[activePreset].summary : "Eigene Einstellung."} Datenschutz und Abschottung ändert keine Stufe.
        </p>
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Einstellung suchen" aria-label="Einstellung suchen" leadingIcon={<Search className="h-3.5 w-3.5" />} />
        {AREAS.map((area, i) => {
          const info = AREA_INFO[i]!;
          const Icon = AREA_ICONS[i]!;
          const on = area.groups.filter((g) => valueOf(g.key, MODULES[g.key]![2]) === true).length;
          if (needle && !area.groups.some((g) => matches(g.key, g.fields))) return null;
          return (
            <button
              key={area.title}
              type="button"
              onClick={() => {
                setAreaIndex(i);
                setQuery("");
              }}
              aria-pressed={!needle && areaIndex === i}
              className={cn(
                "flex w-full cursor-pointer items-center gap-3 rounded-[12px] border bg-[var(--ds-bg-surface)] px-4 py-2.5 text-left",
                !needle && areaIndex === i ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]",
              )}
            >
              <IconTile>
                <Icon className="h-4 w-4" />
              </IconTile>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold">{info.title}</span>
                <span className="block truncate text-xs text-[var(--ds-text-muted)]">{info.hint}</span>
              </span>
              <span className="text-xs text-[var(--ds-text-muted)]">
                {on} von {area.groups.length} an
              </span>
              <ChevronRight className="h-4 w-4 text-[var(--ds-text-muted)]" />
            </button>
          );
        })}
      </div>

      <Pane className="flex min-h-0 flex-col overflow-hidden">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <h2 className="text-[16px] font-semibold">{needle ? "Treffer" : AREA_INFO[areaIndex]!.title}</h2>
          {groups.map((group) => {
            const [name, hint, toggle] = MODULES[group.key]!;
            const rest = group.fields.filter((f) => f.key !== toggle);
            return (
              <div key={group.key} className="space-y-1">
                <div className="flex items-start gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold">{name}</span>
                    <span className="block text-xs text-[var(--ds-text-muted)]">{hint}</span>
                  </span>
                  <Switch checked={valueOf(group.key, toggle) === true} onCheckedChange={(v) => setField(group.key, toggle, v)} disabled={saving} aria-label={name} className={SWITCH_CLASS} />
                </div>
                {rest.length ? (
                  <Fold label="Alle Werte">
                    <div className="space-y-2 pt-2">
                      {rest.map((field) =>
                        field.type === "bool" ? (
                          <TaskSwitch key={field.key} label={field.label} description="" checked={valueOf(group.key, field.key) === true} onChange={(v) => setField(group.key, field.key, v)} />
                        ) : (
                          <label key={field.key} className="block space-y-1">
                            <span className="block text-xs font-semibold">{field.label}</span>
                            <input
                              type={field.type === "int" || field.type === "float" ? "number" : "text"}
                              step={field.type === "float" ? "0.01" : undefined}
                              value={String(valueOf(group.key, field.key) ?? "")}
                              disabled={saving}
                              onChange={(e) => setField(group.key, field.key, e.target.value)}
                              className={FIELD_CLASS}
                            />
                          </label>
                        ),
                      )}
                    </div>
                  </Fold>
                ) : null}
              </div>
            );
          })}
          {!needle && areaIndex === 0 ? (
            <button type="button" onClick={() => goTo("/app/token-guard")} className="w-full cursor-pointer text-left">
              <Hint icon={<ArrowRight className="h-4 w-4" />}>Gleichzeitige Aufgaben und Schritte je Aufgabe stehen nur noch im Token Guard unter „Grenzen“.</Hint>
            </button>
          ) : null}
          {!needle && areaIndex === 3 ? <MemoryCleanup /> : null}
        </div>
        <div className="shrink-0 space-y-2 border-t border-[var(--ds-border)] px-4 py-3">
          {message ? <Hint tone={message.tone}>{message.text}</Hint> : null}
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--ds-text-muted)]">{changes ? `${changes} ${changes === 1 ? "Änderung" : "Änderungen"}` : ""}</span>
            <span className="ml-auto flex gap-2">
              <Button variant="ghost" disabled={!changes || saving} onClick={() => setForm(saved)}>
                Verwerfen
              </Button>
              <Button variant="primary" disabled={!changes || saving} onClick={() => void save()}>
                <Check className="h-4 w-4" />
                {saving ? "Speichert …" : "Speichern"}
              </Button>
            </span>
          </div>
        </div>
      </Pane>
    </div>
  );
}
