import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/App";
import { applyStoredTokenOverrides } from "@/lib/tokenOverrides";
import { applyStoredElementRules } from "@/lib/elementRules";
import "@/styles/tokens.css";
import "@/styles/global.css";
import "@/styles/app.css";
import "@/styles/legacy-aliases.css";
import "@/styles/parity.css";
import "@/styles/runtime-parity.css";

// Same-Origin-Standard: Alle relativen/same-origin fetch()-Aufrufe senden
// Session-Cookies mit (credentials: "include"), ohne externe CORS-URLs zu beeinflussen.
if (typeof window !== "undefined" && typeof window.fetch === "function") {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const isSameOrigin =
      urlStr.startsWith("/") ||
      (typeof window.location?.origin === "string" && urlStr.startsWith(window.location.origin));
    if (isSameOrigin && init?.credentials === undefined) {
      return nativeFetch(input, { ...init, credentials: "include" });
    }
    return nativeFetch(input, init);
  };
}

// DS-4: Gespeicherte Token-Overrides aus dem Live-Studio vor dem ersten
// Render anwenden (kein Flash falscher Token-Werte nach Reload).
applyStoredTokenOverrides();

// V4: Gespeicherte Element-Regeln des CSS-Live-Studios ebenfalls vor dem
// ersten Render anwenden (Persistence über Reloads, auch ohne Studio-Öffnung).
applyStoredElementRules();

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Root element #root not found");
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
