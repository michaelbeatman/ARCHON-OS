/** Linke Spalte des Editors: Bausteine suchen, anklicken oder auf die Fläche ziehen. */

import { useState } from "react";
import { GripVertical, Search, Store, type LucideIcon } from "lucide-react";
import { Button, Fold, Input, Pane } from "@/components/ui";
import { BLOCK_GROUPS, COMMON_BLOCKS, groupOf, iconOf, type Block } from "./blocks";
import { DRAG_TYPE } from "./FlowCanvas";

function BlockRow({ label, description, icon: Icon, onAdd }: { label: string; description: string; icon: LucideIcon; onAdd: () => void }) {
  return (
    <button
      type="button"
      draggable
      onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, label)}
      onClick={onAdd}
      title={description}
      className="flex w-full cursor-grab items-center gap-2.5 rounded-[9px] bg-[var(--ds-bg-subtle)] px-3 py-2 text-left text-[13px] text-[var(--ds-text-primary)] hover:bg-[var(--ds-border)] active:cursor-grabbing"
    >
      <Icon className="h-4 w-4 shrink-0 text-[var(--ds-text-secondary)]" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <GripVertical className="h-3.5 w-3.5 shrink-0 text-[var(--ds-text-muted)]" />
    </button>
  );
}

export function BlockList({ blocks, onAdd, onOpenMarket }: { blocks: ReadonlyArray<Block>; onAdd: (label: string) => void; onOpenMarket: () => void }) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const all = [
    ...COMMON_BLOCKS,
    ...blocks.map((b) => ({ label: b.label ?? b.plugin_id, description: b.description ?? "", icon: iconOf({ type: b.plugin_id }) })),
  ];
  const hits = needle ? all.filter((b) => `${b.label} ${b.description}`.toLowerCase().includes(needle)) : [];

  return (
    <Pane className="flex min-h-0 flex-col">
      <div className="p-3 pb-2">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Baustein suchen"
          aria-label="Baustein suchen"
          leadingIcon={<Search className="h-4 w-4" />}
        />
      </div>
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 pb-3">
        {needle ? (
          <>
            {hits.map((b) => (
              <BlockRow key={b.label} {...b} onAdd={() => onAdd(b.label)} />
            ))}
            {hits.length === 0 ? <p className="py-2 text-[13px] text-[var(--ds-text-muted)]">Nichts gefunden. Unter „Mehr Bausteine“ gibt es weitere.</p> : null}
          </>
        ) : (
          <>
            <h3 className="pb-0.5 text-xs font-semibold text-[var(--ds-text-muted)]">Häufig</h3>
            {COMMON_BLOCKS.map((b) => (
              <BlockRow key={b.label} {...b} onAdd={() => onAdd(b.label)} />
            ))}
            <h3 className="pt-2 text-xs font-semibold text-[var(--ds-text-muted)]">Weitere Gruppen</h3>
            {BLOCK_GROUPS.map((group) => {
              const own = blocks.filter((b) => groupOf(b) === group.id);
              return own.length === 0 ? null : (
                <Fold key={group.id} label={group.label} hint={own.length}>
                  <div className="space-y-1.5">
                    {own.map((b) => {
                      const label = b.label ?? b.plugin_id;
                      return <BlockRow key={b.plugin_id} label={label} description={b.description ?? ""} icon={iconOf({ type: b.plugin_id })} onAdd={() => onAdd(label)} />;
                    })}
                  </div>
                </Fold>
              );
            })}
          </>
        )}
      </div>
      <div className="p-3 pt-0">
        <Button variant="secondary" className="w-full" onClick={onOpenMarket}>
          <Store className="h-4 w-4" />
          Mehr Bausteine
        </Button>
      </div>
    </Pane>
  );
}
