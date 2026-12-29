import { useMemo, useState } from "react";
import { MessageSquare, Network, Pencil, Plus, Spline, UserRound, X } from "lucide-react";
import { Avatar, Button, Chip, Fold, Pane, Select, TextLink } from "@/components/ui";
import type { OrgHierarchyLink, OrgHierarchyNode, RoleBudgetEntry } from "@/lib/api";
import { goTo, openDialog } from "@/lib/navigate";
import { formatEur } from "./format";
import { availableSuperiors } from "./orgHierarchyLinks";
import { avatarOf, nameOf, roleOf } from "./people";

const FACES = 4;

function openChat(id: string) {
  window.dispatchEvent(new CustomEvent("archon:master-chat-profile", { detail: { profileId: id, agentId: id } }));
  goTo("/app/operations?tab=chat");
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-3 text-[13px]">
      <span className="w-[92px] shrink-0 text-[var(--ds-text-muted)]">{label}</span>
      <span className="min-w-0 flex-1 break-words">{children}</span>
    </div>
  );
}

export interface PersonPaneProps {
  person: OrgHierarchyNode | null;
  nodes: OrgHierarchyNode[];
  links: OrgHierarchyLink[];
  budget?: RoleBudgetEntry;
  lang: string;
  onSelect: (id: string) => void;
  onAddLink: (from: string, to: string) => void;
  onRemoveLink: (from: string, to: string) => void;
  /** Fehlt in der Karten-Ansicht: dort gibt es nichts zu verbinden. */
  onDrawLink?: (id: string) => void;
}

/** Rechte Seite des Organigramms: die gewählte Person und was man mit ihr tun kann. */
export function PersonPane({ person, nodes, links, budget, lang, onSelect, onAddLink, onRemoveLink, onDrawLink }: PersonPaneProps) {
  const [editing, setEditing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  if (!person) {
    return (
      <Pane className="grid place-items-center p-6 text-center text-[13px] text-[var(--ds-text-muted)]">
        <span>
          <Network className="mx-auto mb-2 h-5 w-5" />
          Klick auf eine Person, um Team, Kosten und Verbindungen zu sehen.
        </span>
      </Pane>
    );
  }
  const people = (ids: string[]) => ids.map((id) => byId.get(id)).filter((n): n is OrgHierarchyNode => Boolean(n));
  const bosses = people(links.filter((l) => l.to === person.id).map((l) => l.from));
  const team = people(links.filter((l) => l.from === person.id).map((l) => l.to));
  const candidates = editing
    ? availableSuperiors(person.id, nodes, links).sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
    : [];
  const tasks = Number(person.active_tasks ?? 0);
  const paused = budget?.budget_status === "paused_budget";

  return (
    <Pane className="flex min-h-0 flex-col gap-4 overflow-y-auto p-4">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar src={avatarOf(person)} name={nameOf(person)} size={48} />
        <div className="min-w-0">
          <h2 className="text-[15px] leading-tight font-semibold break-words">{nameOf(person)}</h2>
          <p className="text-xs break-words text-[var(--ds-text-muted)]">{roleOf(person)}</p>
        </div>
      </div>
      {paused ? (
        <button type="button" className="w-fit cursor-pointer" onClick={() => goTo("/app/token-guard?tab=budgets")}>
          <Chip tone="bad">Gestoppt, Limit erreicht</Chip>
        </button>
      ) : null}

      <div className="flex flex-col gap-2">
        <Row label="Berichtet an">
          {bosses.length === 0 ? "niemanden" : null}
          {bosses.map((boss) => (
            <span key={boss.id} className="mr-2 inline-flex items-center gap-1">
              <TextLink className="text-[13px]! font-medium!" onClick={() => onSelect(boss.id)}>
                {nameOf(boss)}
              </TextLink>
              {editing ? (
                <button
                  type="button"
                  aria-label={`Nicht mehr an ${nameOf(boss)} berichten`}
                  onClick={() => onRemoveLink(boss.id, person.id)}
                  className="cursor-pointer text-[var(--ds-text-muted)] hover:text-red-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </span>
          ))}
          <button
            type="button"
            aria-label="Vorgesetzte ändern"
            aria-pressed={editing}
            onClick={() => setEditing((v) => !v)}
            className="ml-1 cursor-pointer align-middle text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        </Row>
        {editing ? (
          <Select
            aria-label="Vorgesetzten hinzufügen"
            className="w-full"
            value=""
            onChange={(e) => {
              if (e.target.value) onAddLink(e.target.value, person.id);
              setEditing(false);
            }}
          >
            <option value="">Vorgesetzten hinzufügen …</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {roleOf(c) ? `${nameOf(c)} (${roleOf(c)})` : nameOf(c)}
              </option>
            ))}
          </Select>
        ) : null}
        <Row label="Team">{team.length === 1 ? "1 Person" : `${team.length || "keine"} Personen`}</Row>
        <Row label="Aufgaben">{tasks ? `${tasks} offen` : "keine offen"}</Row>
        {budget ? <Row label="Kosten heute">{formatEur(budget.cost_eur_today, lang)}</Row> : null}
      </div>

      <div className="flex flex-col gap-2">
        <Button variant="primary" className="w-full" onClick={() => openDialog("openNewTaskModal", { assignee: person.id })}>
          <Plus className="h-4 w-4" />
          Aufgabe geben
        </Button>
        <Button variant="secondary" className="w-full" onClick={() => goTo(`/app/agenten-kader?agent=${encodeURIComponent(person.id)}`)}>
          <UserRound className="h-4 w-4" />
          Akte öffnen
        </Button>
        <Button variant="secondary" className="w-full" onClick={() => openChat(person.id)}>
          <MessageSquare className="h-4 w-4" />
          Chatten
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-[13px] font-semibold">Direkt unterstellt</h3>
        {team.length === 0 ? <p className="text-xs text-[var(--ds-text-muted)]">Niemand</p> : null}
        {showAll ? (
          team.map((member) => (
            <div key={member.id} className="flex min-w-0 items-center gap-2 text-[13px]">
              <Avatar src={avatarOf(member)} name={nameOf(member)} size={24} />
              <button type="button" onClick={() => onSelect(member.id)} className="min-w-0 flex-1 cursor-pointer truncate text-left hover:underline">
                {nameOf(member)}
              </button>
              <button
                type="button"
                aria-label={`Verbindung zu ${nameOf(member)} entfernen`}
                title="Verbindung entfernen"
                onClick={() => onRemoveLink(person.id, member.id)}
                className="cursor-pointer text-[var(--ds-text-muted)] hover:text-red-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        ) : (
          <div className="flex items-center">
            {team.slice(0, FACES).map((member, i) => (
              <button
                key={member.id}
                type="button"
                title={nameOf(member)}
                aria-label={nameOf(member)}
                onClick={() => onSelect(member.id)}
                className={i ? "-ml-1.5 cursor-pointer" : "cursor-pointer"}
              >
                <Avatar src={avatarOf(member)} name={nameOf(member)} size={28} />
              </button>
            ))}
          </div>
        )}
        {team.length > 0 ? (
          <TextLink className="w-fit" onClick={() => setShowAll((v) => !v)}>
            {showAll ? "Weniger zeigen" : "Alle zeigen und bearbeiten"}
          </TextLink>
        ) : null}
        {onDrawLink ? (
          <Button variant="secondary" className="w-full" onClick={() => onDrawLink(person.id)}>
            <Spline className="h-4 w-4" />
            Verbindung ziehen
          </Button>
        ) : null}
      </div>

      <Fold label="Technik">
        <div className="flex flex-col gap-2">
          <Row label="Modell">{[person.model || "Standard", person.provider].filter(Boolean).join(" bei ")}</Row>
          <Row label="Bereich">{person.category || "ohne"}</Row>
          <Row label="Kennung">{person.id}</Row>
          <Row label="Ebene">{person.tier ?? 3}</Row>
        </div>
      </Fold>
    </Pane>
  );
}
