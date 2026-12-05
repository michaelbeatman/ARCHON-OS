/**
 * AgentChatCore — ChatCore im Agenten-Kader → Chat-Tab.
 *
 * Portiert das gemeinsame Chat-Modul in `#agent-pane-chat` (lazy Substate),
 * verdeckt die Frozen-Hülle im Pane. Profil-Pulldown aus dem geteilten
 * Profil-Cache (chatProfiles.ts). Sessions/Kontext: der Kader-Chat hat
 * aktuell keinen eigenen Session-/Kontext-Endpunkt — das Pulldown zeigt
 * ehrlich „Keine Session", die Kontext-Zone bleibt ausgeblendet (context=null),
 * bis ein Endpunkt existiert. Senden folgt mit dem Chat-Engine-Anschluss.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChatCore, type ChatProfile } from "./ChatCore";
import { getChatProfiles } from "./chatProfiles";

export function AgentChatCore() {
  const [ziel, setZiel] = useState<HTMLElement | null>(null);
  const [profile, setProfile] = useState<ChatProfile[]>([]);
  const [profilAktiv, setProfilAktiv] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void getChatProfiles().then((pl) => {
      if (alive) setProfile(pl);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Ziel-Container: existiert erst nach Klick auf den Chat-Tab + Lazy-Chunk.
  useEffect(() => {
    let alive = true;
    const find = () => {
      const pane = document.getElementById("agent-pane-chat");
      if (!pane) return false;
      if (!alive) return true;
      if (!pane.hasAttribute("data-acc-ready")) {
        pane.setAttribute("data-acc-ready", "1");
        // Frozen-Hülle im Pane verdecken (eigenes Portal kommt später dazu
        // und ist davon nicht betroffen — es wird erst NACH dem Verdecken
        // angehängt; bei Epoche-Remount ist der Pane neu, das Attribut weg).
        [...pane.children].forEach((k) => {
          if (k.nodeType === 1) (k as HTMLElement).style.display = "none";
        });
        setZiel(pane);
      }
      return true;
    };
    if (find()) return;
    const iv = window.setInterval(find, 400);
    const to = window.setTimeout(() => window.clearInterval(iv), 30000);
    return () => {
      alive = false;
      window.clearInterval(iv);
      window.clearTimeout(to);
    };
  }, []);

  if (!ziel) return null;
  const p = profile.find((x) => x.id === profilAktiv) ?? profile[0] ?? null;
  return createPortal(
    <ChatCore
      profile={p}
      profiles={profile}
      sessions={[]}
      messages={[]}
      onSelectProfile={(id) => setProfilAktiv(id)}
    />,
    ziel,
  );
}
