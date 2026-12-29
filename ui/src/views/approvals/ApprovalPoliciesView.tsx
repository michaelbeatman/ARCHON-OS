import { useCallback, useEffect, useState } from "react";
import { Bot, FileCheck, Inbox, Link2, SlidersHorizontal } from "lucide-react";
import { PageHeader, PageShell, SyncHeaderButton, Tabs, type TabItem } from "@/components/ui";
import { apiFetch, type AuditVerifyResponse } from "@/lib/api";
import { useTabInUrl } from "@/lib/tabUrl";
import { menuTitle } from "@/nav/navigation";
import { AuditTab } from "./AuditTab";
import { AutonomyTab } from "./AutonomyTab";
import { ProofsTab } from "./ProofsTab";
import { QueueTab } from "./QueueTab";
import { useOwnApprovalList } from "./RequestPane";
import { RulesTab } from "./RulesTab";
import { APPROVALS_API } from "./shared";

type LayoutTab = "queue" | "policies" | "autonomy" | "compliance" | "audit";

const TABS: ReadonlyArray<TabItem<LayoutTab>> = [
  { id: "queue", label: "Freigaben", icon: <Inbox className="h-5 w-5" /> },
  { id: "policies", label: "Regeln", icon: <SlidersHorizontal className="h-5 w-5" /> },
  { id: "autonomy", label: "Autonomie", icon: <Bot className="h-5 w-5" /> },
  { id: "compliance", label: "Nachweise", icon: <FileCheck className="h-5 w-5" /> },
  { id: "audit", label: "Protokoll", icon: <Link2 className="h-5 w-5" /> },
];

const isTab = (value: string | null): value is LayoutTab => TABS.some((t) => t.id === value);
const tabFromUrl = (): LayoutTab | null => {
  const tab = new URLSearchParams(window.location.search).get("tab");
  return isTab(tab) ? tab : null;
};

export function ApprovalPoliciesView() {
  const [layout, setLayout] = useState<LayoutTab>(() => tabFromUrl() ?? "queue");
  useEffect(() => {
    const onPop = () => {
      const tab = tabFromUrl();
      if (tab) setLayout(tab);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useTabInUrl(layout);
  useOwnApprovalList(layout === "queue");

  const [refreshToken, setRefreshToken] = useState(0);
  const [reloads, setReloads] = useState(0);
  const [broken, setBroken] = useState(false);
  const [waiting, setWaiting] = useState<number | null>(null);
  const bump = useCallback(() => setRefreshToken((value) => value + 1), []);

  // Das Siegel zeigt sich nur, wenn die Kette nicht stimmt.
  useEffect(() => {
    void apiFetch<AuditVerifyResponse>(`${APPROVALS_API}/audit-verify`)
      .then((data) => setBroken(data?.integrity?.valid === false))
      .catch(() => setBroken(false));
  }, [refreshToken]);

  const subtitle: Record<LayoutTab, string> = {
    queue: waiting === null ? "Was auf deine Entscheidung wartet" : waiting === 0 ? "Nichts wartet auf dich" : waiting === 1 ? "1 wartet auf dich" : `${waiting} warten auf dich`,
    policies: "Wann Archon dich fragen muss",
    autonomy: "Wie frei deine Agenten arbeiten",
    compliance: "KI-Verordnung und Buchführung",
    audit: "Wer was geändert hat",
  };

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={menuTitle("/autonomie")}
          subtitle={broken ? "Achtung: Das Protokoll ist beschädigt. Bitte unter „Protokoll“ prüfen." : subtitle[layout]}
          actions={
            <SyncHeaderButton
              onClick={() => {
                setReloads((v) => v + 1);
                bump();
              }}
              title="Neu laden"
            />
          }
          tabs={<Tabs variant="tiles" items={TABS} value={layout} onChange={setLayout} aria-label="Autonomie & Freigaben" />}
        />
      }
    >
      <div key={layout === "audit" ? "audit" : `${layout}-${reloads}`} className="flex h-full min-h-0 flex-1 flex-col px-5 pt-1 pb-3">
        {layout === "queue" && <QueueTab onChanged={bump} onCount={setWaiting} />}
        {layout === "policies" && <RulesTab onChanged={bump} />}
        {layout === "autonomy" && <AutonomyTab />}
        {layout === "compliance" && <ProofsTab />}
        {layout === "audit" && <AuditTab refreshToken={refreshToken} />}
      </div>
    </PageShell>
  );
}
