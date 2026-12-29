/** „Wer macht es?“: Automatisch, drei Vorschläge und die ganze Liste mit Suche. */

import { useMemo, useState } from "react";
import { Search, Sparkles } from "lucide-react";
import { Input } from "@/components/ui";
import type { AgentProfile } from "@/lib/api";
import { cn } from "@/lib/cn";
import { ProfileAvatar } from "@/views/profiles/ProfileAvatar";
import { matchesQuery } from "@/views/profiles/shared";

const SUGGESTION_COUNT = 3;

export interface NewTaskAgentPickerProps {
  profiles: ReadonlyArray<AgentProfile>;
  value: string;
  autoHint: string;
  onChange: (agentId: string) => void;
}

/** Gewählter Agent zuerst, danach Favoriten, sonst die Reihenfolge des Kaders. */
function suggestProfiles(profiles: ReadonlyArray<AgentProfile>, selectedId: string): AgentProfile[] {
  const rank = (p: AgentProfile) => (p.id === selectedId ? 0 : p.is_favorite ? 1 : 2);
  return [...profiles].sort((a, b) => rank(a) - rank(b)).slice(0, SUGGESTION_COUNT);
}

interface AgentOptionProps {
  active: boolean;
  icon: React.ReactNode;
  name: string;
  detail: string;
  onSelect: () => void;
}

function AgentOption({ active, icon, name, detail, onSelect }: AgentOptionProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className={cn(
        "flex w-full cursor-pointer items-center gap-2.5 rounded-[12px] border-2 px-2.5 py-1.5 text-left transition-colors",
        active
          ? "border-[var(--ds-text-primary)] shadow-[0_4px_6px_-1px_rgba(0,0,0,.1)]"
          : "border-transparent hover:bg-[var(--ds-bg-subtle)]",
      )}
    >
      {icon}
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-semibold text-[var(--ds-text-primary)]">{name}</span>
        <span className="block truncate text-xs text-[var(--ds-text-muted)]">{detail}</span>
      </span>
    </button>
  );
}

export function NewTaskAgentPicker({ profiles, value, autoHint, onChange }: NewTaskAgentPickerProps) {
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");

  const visible = useMemo(
    () => (showAll ? profiles.filter((p) => matchesQuery(p, query)) : suggestProfiles(profiles, value)),
    [profiles, query, showAll, value],
  );

  return (
    <div>
      {showAll && (
        <div className="mb-1.5">
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name oder Rolle suchen"
            aria-label="Agenten suchen"
            leadingIcon={<Search className="h-3.5 w-3.5" />}
          />
        </div>
      )}
      <div
        role="radiogroup"
        aria-label="Wer macht es?"
        className={cn("flex flex-col gap-0.5", showAll && "custom-scrollbar max-h-[212px] overflow-y-auto pr-1")}
      >
        <AgentOption
          active={!value}
          icon={
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--ds-bg-subtle)]">
              <Sparkles className="h-4 w-4" />
            </span>
          }
          name="Automatisch"
          detail={autoHint}
          onSelect={() => onChange("")}
        />
        {visible.map((profile) => {
          const person = (profile.person_name || profile.name || profile.id).trim();
          const role = profile.name && profile.name !== person ? profile.name : profile.category || "";
          return (
            <AgentOption
              key={profile.id}
              active={profile.id === value}
              icon={<ProfileAvatar profile={profile} size="sm" />}
              name={person}
              detail={role}
              onSelect={() => onChange(profile.id)}
            />
          );
        })}
        {showAll && visible.length === 0 && (
          <p className="px-3 py-2 text-xs text-[var(--ds-text-muted)]">Kein Agent gefunden.</p>
        )}
      </div>
      {(showAll || profiles.length > SUGGESTION_COUNT) && (
        <button
          type="button"
          onClick={() => {
            setShowAll((prev) => !prev);
            setQuery("");
          }}
          className="mt-1 cursor-pointer px-3 py-1 text-xs font-semibold text-[var(--ds-text-primary)] hover:underline"
        >
          {showAll ? "Weniger anzeigen" : `Alle Agenten (${profiles.length}) …`}
        </button>
      )}
    </div>
  );
}
