import { Bot, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import type { LogStreamController } from "./useLogStream";

interface StreamSourceSidebarProps {
  mode: "containers" | "profiles";
  stream: LogStreamController;
}

export function StreamSourceSidebar({ mode, stream }: StreamSourceSidebarProps) {
  const { t } = useI18n();

  return (
    <Card className="-mt-2 w-64 lg:w-72 shrink-0 flex flex-col overflow-hidden">
      <div className="p-2.5 border-b border-[var(--border-subtle)] flex items-center gap-1.5">
        {mode === "containers" ? (
          <Input
            value={stream.containerSearch}
            onChange={(e) => stream.setContainerSearch(e.target.value)}
            placeholder={t("view.log_stream.ph_containers_search", "Container suchen...")}
            leadingIcon={<Search className="w-3.5 h-3.5" />}
            className="font-mono font-sans!"
          />
        ) : (
          <>
            <Input
              value={stream.profileSearch}
              onChange={(e) => stream.setProfileSearch(e.target.value)}
              placeholder={t("view.log_stream.ph_profiles_search", "Agent / Rolle suchen...")}
              leadingIcon={<Search className="w-3.5 h-3.5" />}
              className="font-mono font-sans!"
            />
            <Button
              size="icon"
              variant="ghost"
              title="Profile neu laden"
              onClick={() => void stream.fetchProfiles()}
            >
              <RefreshCw className={cn("w-3.5 h-3.5", stream.profilesLoading && "animate-spin")} />
            </Button>
          </>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto archon-scroll p-2 space-y-1">
        {mode === "containers" &&
          stream.filteredContainers.map((c) => {
            const selected = stream.selectedContainer === c.id;
            const exited = c.id === "openmontage";
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => stream.selectContainer(c.id)}
                className={cn(
                  "w-full text-left p-2.5 rounded-[var(--radius-md)] border transition-colors cursor-pointer flex items-center justify-between gap-2",
                  selected
                    ? "bg-[var(--accent-soft)] border-[var(--accent-primary)] text-[var(--text-primary)]"
                    : "bg-[var(--surface-canvas)] border-[var(--border-subtle)] hover:bg-[var(--surface-muted)] text-[var(--text-secondary)]",
                )}
              >
                <div className="min-w-0">
                  <div className="font-mono font-sans! text-xs font-semibold truncate text-[var(--text-primary)]">
                    {c.name}
                  </div>
                  <div className="font-mono font-sans! text-xs text-[var(--text-muted)] truncate">{c.desc}</div>
                </div>
                <Badge tone={exited ? "neutral" : "success"}>{exited ? "EXITED" : c.port}</Badge>
              </button>
            );
          })}

        {mode === "profiles" && (
          <>
            {stream.profilesLoading && stream.profiles.length === 0 && (
              <div className="space-y-2 p-1">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            )}
            {stream.profilesError && (
              <EmptyState
                icon={<ShieldAlert className="w-4 h-4" />}
                title="Ladefehler"
                description={stream.profilesError}
                action={
                  <Button size="xs" onClick={() => void stream.fetchProfiles()}>
                    Erneut laden
                  </Button>
                }
              />
            )}
            {!stream.profilesLoading && !stream.profilesError && stream.filteredProfiles.length === 0 && (
              <EmptyState icon={<Bot className="w-4 h-4" />} title="Keine Profile gefunden" />
            )}
            {stream.filteredProfiles.map((p) => {
              const selected = stream.selectedProfileId === p.id;
              const displayName = p.person_name || p.name || p.id;
              const role = p.name || p.role || p.id;
              const avatar = p.avatar || "/static/avatars/avatar_001.jpg";
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => stream.selectProfile(p.id)}
                  className={cn(
                    "w-full text-left p-2 rounded-[var(--radius-md)] border transition-colors cursor-pointer flex items-center justify-between gap-2",
                    selected
                      ? "bg-[var(--accent-soft)] border-[var(--accent-primary)]"
                      : "bg-[var(--surface-canvas)] border-[var(--border-subtle)] hover:bg-[var(--surface-muted)]",
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={avatar}
                      alt={displayName}
                      className="w-7 h-7 rounded-[var(--radius-sm)] object-cover border border-[var(--border-subtle)] shrink-0 bg-[var(--surface-muted)]"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = "/static/avatars/avatar_001.jpg";
                      }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate text-[var(--text-primary)]">
                        {displayName}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] truncate">{role}</div>
                    </div>
                  </div>
                  <span className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate max-w-[68px]">
                    {p.id}
                  </span>
                </button>
              );
            })}
          </>
        )}
      </div>
    </Card>
  );
}
