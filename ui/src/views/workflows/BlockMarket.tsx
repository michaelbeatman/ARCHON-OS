/** „Mehr Bausteine“: fertige Anbindungen hinzufügen, entfernen oder eine eigene eintragen. */

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Plus, Search } from "lucide-react";
import { Button, Fold, Hint, IconTile, Input, Modal } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { TaskField, TaskSelect } from "@/views/operations/NewTaskParts";
import { BLOCK_GROUPS, groupOf, iconOf, type Block } from "./blocks";
import { toWfError } from "./errors";

const MARKET_API = "/api/v2/workflows/node-plugins/marketplace";

interface MarketItem extends Block {
  source_name?: string | null;
  source_url?: string | null;
  installed?: boolean;
  core?: boolean;
}

const safeUrl = (url?: string | null) => (url && /^https:\/\//i.test(url) ? url : null);

export function BlockMarket({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const [items, setItems] = useState<MarketItem[] | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [own, setOwn] = useState({ source_url: "", label: "", category: "business", description: "" });

  const load = useCallback(async () => {
    try {
      setItems((await apiFetch<{ items?: MarketItem[] }>(MARKET_API)).items ?? []);
    } catch (err) {
      setError(toWfError(err, "Die Liste konnte nicht geladen werden.").message);
      setItems([]);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const run = async (key: string, path: string, options: { method: string; body?: unknown }): Promise<boolean> => {
    setBusy(key);
    setError("");
    try {
      await apiFetch(`${MARKET_API}${path}`, options);
      await load();
      onChanged();
      return true;
    } catch (err) {
      setError(toWfError(err, "Das hat nicht geklappt.").message);
      return false;
    } finally {
      setBusy("");
    }
  };

  const needle = query.trim().toLowerCase();
  const shown = (items ?? []).filter((i) => !needle || `${i.label} ${i.description} ${i.source_name ?? ""}`.toLowerCase().includes(needle));

  return (
    <Modal open onClose={onClose} size="xl" title="Mehr Bausteine" subtitle="Was du hinzufügst, erscheint links in der Liste">
      <div className="space-y-4">
        <Input type="search" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Baustein suchen" aria-label="Baustein suchen" leadingIcon={<Search className="h-4 w-4" />} />
        {error ? <Hint tone="bad">{error}</Hint> : null}
        {items === null ? <p className="py-6 text-center text-[13px] text-[var(--ds-text-muted)]">Lade …</p> : null}
        {BLOCK_GROUPS.map((group) => {
          const list = shown.filter((i) => groupOf(i) === group.id);
          if (list.length === 0) return null;
          return (
            <section key={group.id}>
              <h3 className="mb-2 text-[13px] font-semibold text-[var(--ds-text-secondary)]">{group.label}</h3>
              <div className="grid gap-2 md:grid-cols-2">
                {list.map((item) => {
                  const Icon = iconOf({ type: item.plugin_id });
                  const url = safeUrl(item.source_url);
                  const path = `/${encodeURIComponent(item.plugin_id)}`;
                  return (
                    <div key={item.plugin_id} className="flex gap-3 rounded-[10px] border border-[var(--ds-border)] p-3">
                      <IconTile>
                        <Icon />
                      </IconTile>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-semibold">{item.label}</div>
                        <p className="mt-0.5 line-clamp-2 text-xs text-[var(--ds-text-muted)]" title={item.description}>{item.description}</p>
                        <div className="mt-2 flex items-center gap-2">
                          {item.core ? (
                            <span className="text-xs text-[var(--ds-text-muted)]">Fest eingebaut</span>
                          ) : item.installed ? (
                            <Button size="sm" variant="secondary" disabled={busy !== ""} onClick={() => void run(item.plugin_id, path, { method: "DELETE" })}>
                              {busy === item.plugin_id ? "Entferne …" : "Entfernen"}
                            </Button>
                          ) : (
                            <Button size="sm" variant="primary" disabled={busy !== ""} onClick={() => void run(item.plugin_id, `${path}/install`, { method: "POST" })}>
                              <Plus className="h-3.5 w-3.5" />
                              {busy === item.plugin_id ? "Füge hinzu …" : "Hinzufügen"}
                            </Button>
                          )}
                          {url ? (
                            <a href={url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-xs text-[var(--ds-text-muted)] hover:underline">
                              {item.source_name || "Quelle"}
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
        {items && shown.length === 0 && !error ? <p className="py-4 text-center text-[13px] text-[var(--ds-text-muted)]">Nichts gefunden.</p> : null}

        <Fold label="Eigenen Baustein eintragen" className="border-t border-[var(--ds-border)] pt-3">
          <div className="grid gap-3 md:grid-cols-2">
            <TaskField label="Name" htmlFor="wf-own-label">
              <Input id="wf-own-label" value={own.label} onChange={(e) => setOwn({ ...own, label: e.target.value })} />
            </TaskField>
            <TaskSelect id="wf-own-group" label="Gruppe" value={own.category} options={BLOCK_GROUPS.map((g) => ({ id: g.categories[0]!, label: g.label }))} onChange={(category) => setOwn({ ...own, category })} />
            <TaskField label="Adresse" htmlFor="wf-own-url" hint="GitHub-Projekt oder Schnittstelle">
              <Input id="wf-own-url" value={own.source_url} placeholder="https://" onChange={(e) => setOwn({ ...own, source_url: e.target.value })} />
            </TaskField>
            <TaskField label="Was macht er?" htmlFor="wf-own-text">
              <Input id="wf-own-text" value={own.description} onChange={(e) => setOwn({ ...own, description: e.target.value })} />
            </TaskField>
          </div>
          <Button
            className="mt-3"
            variant="secondary"
            disabled={busy !== "" || !own.label.trim() || !own.source_url.trim()}
            onClick={() => void run("own", "/custom", { method: "POST", body: own }).then((ok) => ok && setOwn({ ...own, source_url: "", label: "", description: "" }))}
          >
            Eintragen
          </Button>
        </Fold>
      </div>
    </Modal>
  );
}
