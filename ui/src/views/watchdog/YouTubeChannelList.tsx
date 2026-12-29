import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { Fold } from "@/components/ui/Flat";
import { addYouTubeChannel, removeYouTubeChannel, type YouTubeChannel } from "@/lib/api/youtube";

/** Kanäle, deren neue Videos immer mitgesucht werden (ohne Schlüssel und ohne Kontingent). */
export function YouTubeChannelList({
  channels,
  onChanged,
  onError,
}: {
  channels: YouTubeChannel[];
  onChanged: () => Promise<void>;
  onError: (text: string) => void;
}) {
  const [id, setId] = useState("");
  const [name, setName] = useState("");

  const run = async (job: () => Promise<unknown>, fallback: string) => {
    try {
      await job();
      await onChanged();
      return true;
    } catch (e) {
      onError(e instanceof Error ? e.message : fallback);
      return false;
    }
  };

  const add = async () => {
    const channel = { channel_id: id.trim(), name: name.trim(), category: "Eigene Kanäle" };
    if (await run(() => addYouTubeChannel(channel), "Der Kanal konnte nicht gespeichert werden.")) {
      setId("");
      setName("");
    }
  };

  return (
    <Fold label={`Kanäle, die du beobachtest (${channels.length})`}>
      <div className="flex flex-col gap-2">
        {channels.map((channel) => (
          <div key={channel.channel_id} className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate">{channel.name}</span>
            <button
              type="button"
              onClick={() => void run(() => removeYouTubeChannel(channel.channel_id), "Entfernen fehlgeschlagen.")}
              className="cursor-pointer text-[var(--ds-text-muted)] hover:text-[var(--ds-danger)]"
              aria-label={`${channel.name} entfernen`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-52">
            <Input value={id} onChange={(e) => setId(e.target.value)} placeholder="Kanal-Kennung (UC…)" aria-label="Kanal-Kennung" />
          </div>
          <div className="w-44">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Kanalname" aria-label="Kanalname" />
          </div>
          <Button onClick={() => void add()} disabled={!id.trim() || !name.trim()}>
            <Plus className="h-4 w-4" /> Kanal hinzufügen
          </Button>
        </div>
      </div>
    </Fold>
  );
}
