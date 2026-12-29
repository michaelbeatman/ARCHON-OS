/** „Öffnen“ im Editor: eigene Abläufe zuerst, darunter die Vorlagen nach Gruppen. */

import { useState } from "react";
import { Search } from "lucide-react";
import { Input, ListRow, Modal, PillFilter } from "@/components/ui";
import type { WorkflowTemplate } from "./contracts";
import { cleanTitle, groupOfTemplate, stepsText, TEMPLATE_GROUPS } from "./templateText";

const GROUPS = [{ id: "own", label: "Eigene" }, ...TEMPLATE_GROUPS.map(({ id, label }) => ({ id: id as string, label: label as string }))];

export function OpenFlowModal({ templates, activeId, onOpen, onClose }: { templates: ReadonlyArray<WorkflowTemplate>; activeId: string; onOpen: (tpl: WorkflowTemplate) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("all");
  const needle = query.trim().toLowerCase();
  const hits = templates.filter((t) => !needle || `${t.title} ${t.description ?? ""} ${t.category ?? ""} ${t.id}`.toLowerCase().includes(needle));
  const filled = GROUPS.map((g) => ({ ...g, list: hits.filter((t) => groupOfTemplate(t) === g.id) })).filter((g) => g.list.length > 0);
  return (
    <Modal open onClose={onClose} size="xl" title="Ablauf öffnen">
      <div className="space-y-4">
        <Input type="search" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ablauf suchen" aria-label="Ablauf suchen" leadingIcon={<Search className="h-4 w-4" />} />
        <PillFilter aria-label="Gruppe" items={[{ id: "all", label: "Alle" }, ...GROUPS]} value={group} onChange={setGroup} />
        {filled
          .filter((g) => group === "all" || g.id === group)
          .map((g) => (
            <section key={g.id}>
              <h3 className="mb-2 text-[13px] font-semibold text-[var(--ds-text-secondary)]">{g.label}</h3>
              <div className="grid gap-2 md:grid-cols-2">
                {g.list.map((tpl) => (
                  <ListRow key={tpl.id} title={cleanTitle(tpl)} sub={stepsText(tpl)} selected={tpl.id === activeId} onClick={() => onOpen(tpl)} />
                ))}
              </div>
            </section>
          ))}
        {filled.length === 0 ? <p className="py-6 text-center text-[13px] text-[var(--ds-text-muted)]">Nichts gefunden.</p> : null}
      </div>
    </Modal>
  );
}
