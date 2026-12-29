import { ExternalLink, RefreshCw, Workflow } from "lucide-react";
import { useState } from "react";
import { Button, Card } from "@/components/ui";

export function N8nAutomationView() {
  const [reloadKey, setReloadKey] = useState(0);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5 p-1 light:bg-white">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
            <Workflow className="h-4 w-4 text-[var(--accent-primary)]" />
            n8n Automation Mesh
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Deterministische Workflow-Automatisierung über den eingebetteten n8n-Proxy (/n8n-proxy/)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setReloadKey((k) => k + 1)}>
            <RefreshCw className="h-3.5 w-3.5" />
            Neu laden
          </Button>
          <a
            href="/n8n-proxy/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            In neuem Tab öffnen
          </a>
        </div>
      </header>

      <Card className="min-h-0 flex-1 overflow-hidden p-0">
        <iframe
          key={reloadKey}
          src="/n8n-proxy/"
          title="n8n Automation Mesh"
          className="h-full w-full border-0"
        />
      </Card>
    </div>
  );
}

export default N8nAutomationView;
