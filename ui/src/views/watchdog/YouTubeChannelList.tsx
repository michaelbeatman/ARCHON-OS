import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input } from "@/components/ui";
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
    <Card className="shrink-0">
      <CardHeader className="py-2.5">
        <CardTitle className="text-xs">Kanäle, die du beobachtest</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-52">
            <Input value={id} onChange={(e) => setId(e.target.value)} placeholder="Kanal-Kennung (UC…)" />
          </div>
          <div className="w-44">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Kanalname" />
          </div>
          <Button size="sm" onClick={() => void add()} disabled={!id.trim() || !name.trim()}>
            <Plus className="h-3.5 w-3.5" />
            Kanal hinzufügen
          </Button>
        </div>
        {channels.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {channels.map((channel) => (
              <span
                key={channel.channel_id}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs"
              >
                {channel.name}
                <button
                  type="button"
                  onClick={() => void run(() => removeYouTubeChannel(channel.channel_id), "Entfernen fehlgeschlagen.")}
                  className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--ds-danger)]"
                  aria-label={`${channel.name} entfernen`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
