/**
 * Legacy-Aktionsbus — breite Auflösung der `data-legacy-click`-Attribute.
 *
 * Generische Übersetzung in DOM-Aktionen (kein eval, keine Legacy-Globals):
 *   set*Tab / switch*Tab / set*SubTab  -> Tab-Button klicken
 *   set*Filter / filter* / sort*       -> Filter-Chip klicken
 *   set*ViewMode / toggle*             -> Umschalter klicken
 *   select*                            -> Zeile markieren
 *   open*                              -> Hinweis (Dialog nicht angeschlossen)
 *   crmStudio.foo / window.foo         -> wie foo
 * Nicht auflösbare Aktionen erscheinen als Toast.
 */

type Handler = (args: string[], el: HTMLElement, view: HTMLElement) => boolean;

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" }[c] || c))
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const PREFIXES = [
  "set", "switch", "filter", "sort", "toggle", "select", "open", "show", "hide",
  "clear", "submit", "save", "execute", "remove", "add", "change", "run",
];

function candidates(fn: string, arg: string): string[] {
  const out = new Set<string>();
  if (arg) {
    out.add(slug(arg));
    for (const p of PREFIXES) {
      const s = slug(arg);
      if (s.startsWith(p + "-")) out.add(s.slice(p.length + 1));
    }
  }
  let name = fn;
  for (const p of PREFIXES) {
    if (name.toLowerCase().startsWith(p)) { name = name.slice(p.length); break; }
  }
  name = name.replace(/(Tab|SubTab|Filter|ViewMode|Mode|Setting|Settings|Modal|Dialog|Panel)$/i, "");
  if (name) out.add(slug(name));
  return [...out].filter(Boolean);
}

const toast = (msg: string) => {
  const id = "archon-legacy-toast";
  document.getElementById(id)?.remove();
  const box = document.createElement("div");
  box.id = id;
  box.textContent = msg;
  box.style.cssText =
    "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;" +
    "background:#18181b;color:#fff;font:600 13px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;" +
    "padding:10px 18px;border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.25);max-width:80vw";
  document.body.appendChild(box);
  window.setTimeout(() => box.remove(), 2600);
};

const parse = (raw: string): { fn: string; args: string[] } | null => {
  const m = raw.match(/^\s*(?:window\.)?([A-Za-z_$][\w$.]*)\s*\((.*)\)\s*;?\s*$/);
  if (!m) return null;
  const args = (m[2] ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean)
    .map((a) => a.replace(/^['"]|['"]$/g, "").replace(/&amp;/g, "&"));
  const fn = (m[1] || "").replace(/^crmStudio\./, "");
  if (!fn) return null;
  return { fn, args };
};

function findTarget(view: HTMLElement, slugs: string[], self: HTMLElement): HTMLElement | null {
  for (const s of slugs) {
    const sels = [
      `[data-tab="${s}"]`,
      `[id$="-${s}"]`,
      `[id*="${s}"]`,
      `[data-filter="${s}"]`,
      `[data-mode="${s}"]`,
    ];
    for (const sel of sels) {
      const el = view.querySelector<HTMLElement>(sel);
      if (el && el !== self) return el;
    }
  }
  const btns = [...view.querySelectorAll<HTMLElement>("button,[role=tab],label")];
  for (const b of btns) {
    if (b === self) continue;
    const label = slug((b.innerText || "").split("\n")[0] || "");
    if (label && slugs.includes(label)) return b;
  }
  return null;
}

function clickLike(view: HTMLElement, slugs: string[], self: HTMLElement): boolean {
  const t = findTarget(view, slugs, self);
  if (!t) return false;
  t.click();
  return true;
}

function selectRow(view: HTMLElement, key: string): boolean {
  const s = slug(key);
  const rows = [...view.querySelectorAll<HTMLElement>("[data-legacy-click],tr,li,button")];
  const row = rows.find((r) => slug(r.innerText || "").includes(s));
  if (!row) return false;
  rows.forEach((r) => r.classList.remove("archon-selected"));
  row.classList.add("archon-selected");
  row.scrollIntoView({ block: "nearest" });
  return true;
}

/** Generische Textaktionen: Copy/Download ohne Legacy-Globals. */
function nearestText(el: HTMLElement, view: HTMLElement): string {
  const scoped = el.closest<HTMLElement>('[role="dialog"], [id$="-modal"], [id$="-card"]') || view;
  const preferred = scoped.querySelector<HTMLElement>("textarea, pre, code, [id$='-editor'], [id$='-preview'], [id$='-content']");
  return (preferred?.textContent || scoped.textContent || "").trim();
}

function genericCopy(el: HTMLElement, view: HTMLElement): boolean {
  const text = el.getAttribute("data-text") || nearestText(el, view);
  if (!text) return false;
  void copyTextReliable(text, "In Zwischenablage kopiert");
  return true;
}

function genericDownload(fn: string, el: HTMLElement, view: HTMLElement): boolean {
  const text = nearestText(el, view);
  if (!text) return false;
  const ext = /html/i.test(fn) ? "html" : /log/i.test(fn) ? "log" : "md";
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `archon-export.${ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast(`Export als .${ext} gestartet`);
  return true;
}

function genericTabSwitch(view: HTMLElement, key: string): boolean {
  const wanted = slug(key);
  if (!wanted) return false;
  const panels = [...view.querySelectorAll<HTMLElement>("[id]")].filter((e) =>
    /^(ops-view-|settings-tab-|subtab-content-|view-)/.test(e.id),
  );
  const target = panels.find((e) => {
    const bare = e.id.replace(/^(ops-view-|settings-tab-|subtab-content-|view-)/, "");
    return slug(bare) === wanted;
  });
  if (!target) return false;
  const family = target.id.match(/^(ops-view-|settings-tab-|subtab-content-|view-)/)?.[1] || "";
  const siblings = panels.filter((e) => e.id.startsWith(family));
  siblings.forEach((e) => {
    const on = e === target;
    e.classList.toggle("hidden", !on);
    e.style.display = on ? "" : "none";
  });
  return true;
}

function genericCollapse(el: HTMLElement): boolean {
  const container = el.closest<HTMLElement>("[id]");
  const box = container?.querySelector<HTMLElement>(".hidden, [data-collapsible]") || (el.nextElementSibling as HTMLElement | null);
  if (!box) return false;
  box.classList.toggle("hidden");
  return true;
}

function postJson(url: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function currentProfileId(view: HTMLElement): string {
  const el = view.querySelector<HTMLInputElement>("#prof-edit-id");
  return (el?.value || "default").trim() || "default";
}

let avatarPoolCache: string[] | null = null;

/** Avatar-URL in Hidden-Feld UND Vorschau schreiben (Dice/Reset/Bibliothek). */
function applyAvatarUrl(view: HTMLElement, url: string): void {
  const clean = url.split("?")[0] ?? url;
  view.querySelectorAll<HTMLInputElement>('[id="prof-edit-avatar"]').forEach((i) => {
    i.value = clean;
  });
  view.querySelectorAll<HTMLImageElement>('[id="prof-edit-avatar-preview"]').forEach((img) => {
    img.loading = "eager";
    img.src = clean;
  });
}

/**
 * Stabile Avatar-URL ohne Cache-Buster (Ersatz für withAvatarRevision aus
 * dem Classic): `?v=`-Anhänge verhindern Browser-Cache-Treffer.
 */
function cleanAvatarUrl(url?: string): string {
  if (!url || url.startsWith("data:") || url.startsWith("blob:")) {
    return url || "/static/avatars/avatar_001.jpg";
  }
  return url.split("?")[0] ?? url;
}

/** Margen-Anzeige aus VK/EK-Feldern schreiben (Items-Editoren). */
function updateMarginDisplay(vkId: string, ekId: string, outId: string, style: "eur" | "euroSign"): void {
  const vk = parseFloat((document.getElementById(vkId) as HTMLInputElement | null)?.value || "0") || 0;
  const ek = parseFloat((document.getElementById(ekId) as HTMLInputElement | null)?.value || "0") || 0;
  const out = document.getElementById(outId);
  if (!out) return;
  const margin = vk - ek;
  const pct = vk > 0 ? (margin / vk) * 100 : 0;
  const amt = margin.toFixed(2);
  const p = pct.toFixed(1);
  out.textContent = style === "eur" ? `${amt} EUR (${p}%)` : `${amt} € (${p}%)`;
  out.style.color = margin < 0 ? "#dc2626" : "";
}

/** CRM-Belegsummen (netto/brutto) aus Artikelpreis × Menge schreiben. */
function calcDocTotalsIn(scope: HTMLElement): void {
  const price = parseFloat(scope.querySelector<HTMLSelectElement>("#cd-doc-item-select")?.value || "180") || 0;
  const qty = parseFloat(scope.querySelector<HTMLInputElement>("#cd-doc-qty")?.value || "1") || 0;
  const net = price * qty;
  const gross = net * 1.19;
  const fmt = (n: number) => `${n.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
  const netEl = scope.querySelector<HTMLElement>("#cd-doc-sum-net");
  if (netEl) netEl.textContent = fmt(net);
  const grossEl = scope.querySelector<HTMLElement>("#cd-doc-sum-gross");
  if (grossEl) grossEl.textContent = fmt(gross);
}

/** Boardroom-Vorsitzende-Konfiguration lokal sichern + Event für Native-Teile. */
function persistBoardroomChairman(view: HTMLElement): void {
  const pick = (id: string): string =>
    view.querySelector<HTMLSelectElement>(`#${id}`)?.value || "";
  const cfg = {
    chairman: pick("boardroom-chairman-select"),
    provider: pick("boardroom-chair-provider-select"),
    model: pick("boardroom-chair-model-select"),
  };
  try { localStorage.setItem("archon:boardroom-chairman", JSON.stringify(cfg)); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent("archon:boardroom-chairman", { detail: cfg }));
}

/**
 * Text zuverlässig in die Zwischenablage kopieren: Clipboard-API, sonst
 * textarea-ExecCommand-Fallback. Toast nur bei echtem Erfolg.
 */
async function copyTextReliable(text: string, okMsg: string): Promise<void> {
  const clean = String(text || "").trim();
  if (!clean) {
    toast("Kein Text zum Kopieren gefunden.");
    return;
  }
  try {
    await navigator.clipboard.writeText(clean);
    toast(okMsg);
    return;
  } catch { /* Fallback unten. */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = clean;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    if (ok) {
      toast(okMsg);
      return;
    }
  } catch { /* ignore */ }
  toast("Kopieren nicht möglich (Browser-Berechtigung).");
}

/** Ausgewählte Kanban-Task-IDs aus den Checkboxen der Ansicht lesen. */
function selectedKanbanTaskIds(view: HTMLElement): string[] {
  const ids = new Set<string>();
  view.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked').forEach((cb) => {
    const holder = cb.closest<HTMLElement>("[data-task-id]");
    const id = cb.dataset.taskId || holder?.dataset.taskId || (cb.value && cb.value !== "on" ? cb.value : "");
    if (id) ids.add(id);
  });
  return [...ids];
}

/** Kanban-Mehrfachaktion über die echte Bulk-API ausführen (mit Undo-Toast). */
function postKanbanBulk(
  view: HTMLElement,
  action: "move" | "assign" | "tag" | "delete",
  payload: Record<string, unknown>,
  okMsg: string,
): void {
  const taskIds = selectedKanbanTaskIds(view);
  if (!taskIds.length) {
    toast("Keine Aufgaben ausgewählt.");
    return;
  }
  void postJson("/api/operations/kanban/bulk", { task_ids: taskIds, action, payload })
    .then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
      const token = String(d.undo_token || "");
      const undoBox = document.getElementById("ops-kanban-undo-toast");
      if (undoBox) {
        if (token) undoBox.dataset.undoToken = token;
        undoBox.classList.remove("hidden");
        const msgEl = document.getElementById("ops-kanban-undo-msg");
        if (msgEl) msgEl.textContent = okMsg;
      }
      const bar = document.getElementById("ops-kanban-bulk-toolbar");
      if (bar) bar.classList.add("hidden");
      view.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked').forEach((cb) => { cb.checked = false; });
      window.dispatchEvent(new CustomEvent("archon:operations-refresh"));
      toast(okMsg);
    })
    .catch((e) => toast(`Bulk-Aktion fehlgeschlagen: ${(e as Error).message}`));
}

/** Inbox-Pin in der Capture-Ansicht umschalten (DOM + localStorage + Event). */
function toggleInboxPin(el: HTMLElement, view: HTMLElement): void {
  const scope = el.closest<HTMLElement>('[data-item-id], [data-message-id], [id^="inbox-detail"], [id^="inbox-modal"]') || view;
  const itemId = scope.dataset.itemId || scope.dataset.messageId || scope.id || "current";
  let pins: Record<string, boolean> = {};
  try { pins = JSON.parse(localStorage.getItem("archon:inbox-pins") || "{}") as Record<string, boolean>; } catch { pins = {}; }
  const next = !pins[itemId];
  pins[itemId] = next;
  try { localStorage.setItem("archon:inbox-pins", JSON.stringify(pins)); } catch { /* ignore */ }
  scope.dataset.pinned = next ? "1" : "0";
  el.setAttribute("aria-pressed", next ? "true" : "false");
  window.dispatchEvent(new CustomEvent("archon:inbox-pin", { detail: { id: itemId, pinned: next } }));
  toast(next ? "Nachricht angepinnt" : "Pin entfernt");
}

/** Genau ein Bulk-Untermenü öffnen, die anderen schließen. */
function toggleBulkMenu(menuId: string): void {
  ["ops-bulk-move-menu", "ops-bulk-assign-menu", "ops-bulk-tag-menu"].forEach((id) => {
    const m = document.getElementById(id);
    if (!m) return;
    if (id === menuId) m.classList.toggle("hidden");
    else m.classList.add("hidden");
  });
}

/** Tool-Zuweisung eines Profils echt speichern (Bestand laden, Tools ändern, POST). */
function patchProfileTools(view: HTMLElement, tool: string, add: boolean): void {
  const cleanTool = String(tool || "").trim();
  if (!cleanTool) return;
  const id = currentProfileId(view);
  void (async () => {
    try {
      const r0 = await fetch("/api/agents/profiles");
      if (!r0.ok) throw new Error(`Profile laden fehlgeschlagen (HTTP ${r0.status})`);
      const d0 = await r0.json().catch(() => null);
      const list: Array<Record<string, unknown>> = Array.isArray(d0) ? d0 : (d0?.profiles || d0?.items || []) as Array<Record<string, unknown>>;
      const existing = list.find((x) => x.id === id);
      if (!existing) throw new Error("Profil nicht gefunden.");
      const tools = Array.isArray(existing.tools) ? [...existing.tools] as string[] : [];
      const next = add
        ? (tools.includes(cleanTool) ? tools : [...tools, cleanTool])
        : tools.filter((t) => t !== cleanTool);
      if (next.length === tools.length && add === tools.includes(cleanTool)) {
        toast(add ? `Tool '${cleanTool}' ist bereits zugewiesen.` : `Tool '${cleanTool}' war nicht zugewiesen.`);
        return;
      }
      const payload = {
        ...existing,
        id,
        tools: next,
        prompt: view.querySelector<HTMLTextAreaElement>("#prof-edit-prompt")?.value || existing.prompt || "",
        system_prompt: existing.system_prompt || existing.prompt || "",
      };
      const r = await postJson("/api/hermes/profiles", payload);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
      if (d.status === "pending_owner_approval") {
        toast(d.message || "Tool-Änderung wartet auf Telegram-Bestätigung.");
        return;
      }
      window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
      toast(add ? `Tool '${cleanTool}' zugewiesen` : `Tool '${cleanTool}' entfernt`);
    } catch (e) {
      toast(`Tool-Änderung nicht gespeichert: ${(e as Error).message}`);
    }
  })();
}

let financeReceiptsCache: Array<Record<string, unknown>> | null = null;
let dunningInvoicesCache: Array<Record<string, unknown>> | null = null;

function financeBadge(status: string): { text: string; cls: string } {
  if (status === "approved") return { text: "Freigegeben", cls: "bg-emerald-500/10 text-emerald-500 border-emerald-500/20" };
  if (status === "rejected") return { text: "Abgelehnt", cls: "bg-rose-500/10 text-rose-500 border-rose-500/20" };
  return { text: "Offen", cls: "bg-amber-500/10 text-amber-500 border-amber-500/20" };
}

function dunningBadge(inv: Record<string, unknown>): { text: string; cls: string } {
  const st = String(inv.status || "");
  if (st === "paid") return { text: "Bezahlt", cls: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" };
  if (st === "dunning_1") return { text: "Erinnerung (1)", cls: "bg-amber-500/15 text-amber-500 border-amber-500/30" };
  if (st === "dunning_2") return { text: "Mahnung (2)", cls: "bg-orange-500/15 text-orange-500 border-orange-500/30" };
  if (st === "dunning_3") return { text: "Letzte Mahnung (3)", cls: "bg-rose-500/15 text-rose-500 border-rose-500/30" };
  if (inv.is_overdue) return { text: `${String(inv.overdue_days || 0)}d Überfällig`, cls: "bg-amber-500/20 text-amber-600 border-amber-500/30" };
  return { text: "Offen", cls: "bg-slate-500/10 text-[var(--muted-foreground)]" };
}

function badgeEl(b: { text: string; cls: string }): HTMLSpanElement {
  const s = document.createElement("span");
  s.className = `px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${b.cls}`;
  s.textContent = b.text;
  return s;
}

function renderFinanceReceiptsFallback(): void {
  const tbody = document.getElementById("finance-receipts-tbody");
  if (!tbody) return;
  const search = (document.getElementById("finance-search-input") as HTMLInputElement | null)?.value.toLowerCase().trim() || "";
  const catFilter = (document.getElementById("finance-category-filter") as HTMLSelectElement | null)?.value || "ALL";
  const statusFilter = (document.getElementById("finance-status-filter") as HTMLSelectElement | null)?.value || "ALL";
  const all = financeReceiptsCache || [];
  const filtered = all.filter((r) => {
    const hit = !search
      || String(r.merchant || "").toLowerCase().includes(search)
      || String(r.category || "").toLowerCase().includes(search)
      || String(r.receipt_id || "").toLowerCase().includes(search);
    return hit && (catFilter === "ALL" || r.category === catFilter) && (statusFilter === "ALL" || r.status === statusFilter);
  });
  const countEl = document.getElementById("finance-filtered-count");
  if (countEl) countEl.textContent = String(filtered.length);
  tbody.textContent = "";
  if (!filtered.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 6;
    td.className = "py-8 text-center text-xs text-[var(--muted-foreground)]";
    td.textContent = "Keine passenden Belege gefunden.";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }
  filtered.forEach((r) => {
    const tr = document.createElement("tr");
    tr.className = "hover:bg-[var(--secondary)]/40 cursor-pointer transition";
    const cells: Array<[string, string]> = [
      [String(r.receipt_date || "-"), "py-2.5 px-3 font-mono text-[11px] whitespace-nowrap text-[var(--muted-foreground)]"],
      [String(r.merchant || "Unbekannter Händler"), "py-2.5 px-3 font-semibold text-[var(--foreground)] truncate max-w-[160px]"],
    ];
    cells.forEach(([txt, cls]) => {
      const td = document.createElement("td");
      td.className = cls;
      td.textContent = txt;
      tr.appendChild(td);
    });
    const catTd = document.createElement("td");
    catTd.className = "py-2.5 px-3";
    const catSpan = document.createElement("span");
    catSpan.className = "px-2 py-0.5 rounded bg-[var(--secondary)] text-[10px] font-medium text-[var(--foreground)]";
    catSpan.textContent = String(r.category || "Sonstiges");
    catTd.appendChild(catSpan);
    tr.appendChild(catTd);
    const amtTd = document.createElement("td");
    amtTd.className = "py-2.5 px-3 text-right font-mono font-bold text-[var(--foreground)] whitespace-nowrap";
    amtTd.textContent = `${(parseFloat(String(r.amount_gross)) || 0).toFixed(2)} ${String(r.currency || "EUR")}`;
    tr.appendChild(amtTd);
    const stTd = document.createElement("td");
    stTd.className = "py-2.5 px-3 whitespace-nowrap";
    stTd.appendChild(badgeEl(financeBadge(String(r.status || ""))));
    tr.appendChild(stTd);
    const srcTd = document.createElement("td");
    srcTd.className = "py-2.5 px-3 text-center text-[var(--muted-foreground)]";
    srcTd.textContent = String(r.source || "-");
    tr.appendChild(srcTd);
    tr.addEventListener("click", () => {
      const setVal = (id: string, v: string) => {
        const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
        if (el) el.value = v;
      };
      setVal("finance-edit-merchant", String(r.merchant || ""));
      setVal("finance-edit-amount", String(parseFloat(String(r.amount_gross)) || 0));
      setVal("finance-edit-tax", String(parseFloat(String(r.tax_amount)) || 0));
      setVal("finance-edit-category", String(r.category || "Sonstiges"));
      setVal("finance-edit-payment", String(r.payment_method || "Unbekannt"));
      setVal("finance-edit-date", String(r.receipt_date || ""));
      const img = document.getElementById("finance-detail-img") as HTMLImageElement | null;
      if (img && r.receipt_id) img.src = `/api/operations/receipts/${encodeURIComponent(String(r.receipt_id))}/image`;
      document.getElementById("finance-detail-empty")?.classList.add("hidden");
      document.getElementById("finance-detail-content")?.classList.remove("hidden");
    });
    tbody.appendChild(tr);
  });
}

function renderDunningFallback(): void {
  const tbody = document.getElementById("finance-dunning-tbody");
  if (!tbody) return;
  const search = (document.getElementById("finance-dunning-search") as HTMLInputElement | null)?.value.toLowerCase().trim() || "";
  const filter = (document.getElementById("finance-dunning-filter") as HTMLSelectElement | null)?.value || "ALL";
  const filtered = (dunningInvoicesCache || []).filter((inv) => {
    const hit = !search
      || String(inv.invoice_id || "").toLowerCase().includes(search)
      || String(inv.customer_name || "").toLowerCase().includes(search);
    if (filter === "ALL") return hit;
    if (filter === "overdue") return hit && Boolean(inv.is_overdue);
    return hit && inv.status === filter;
  });
  tbody.textContent = "";
  if (!filtered.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 6;
    td.className = "py-8 text-center text-xs text-[var(--muted-foreground)]";
    td.textContent = "Keine passenden Ausgangsrechnungen gefunden.";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }
  filtered.forEach((inv) => {
    const tr = document.createElement("tr");
    tr.className = "hover:bg-[var(--secondary)]/40 cursor-pointer transition";
    const mk = (txt: string, cls: string) => {
      const td = document.createElement("td");
      td.className = cls;
      td.textContent = txt;
      tr.appendChild(td);
      return td;
    };
    mk(String(inv.invoice_id || "-"), "py-2.5 px-3 font-mono font-bold text-sky-500 whitespace-nowrap");
    mk(String(inv.customer_name || "-"), "py-2.5 px-3 font-semibold text-[var(--foreground)] truncate max-w-[140px]");
    mk(String(inv.due_date || "-"), "py-2.5 px-3 font-mono text-[11px] whitespace-nowrap text-[var(--muted-foreground)]");
    mk(`${(parseFloat(String(inv.amount_gross)) || 0).toFixed(2)} EUR`, "py-2.5 px-3 text-right font-mono font-bold text-[var(--foreground)] whitespace-nowrap");
    const stTd = document.createElement("td");
    stTd.className = "py-2.5 px-3 whitespace-nowrap";
    stTd.appendChild(badgeEl(dunningBadge(inv)));
    tr.appendChild(stTd);
    const actTd = document.createElement("td");
    actTd.className = "py-2.5 px-3 text-right";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "px-2 py-1 rounded bg-[var(--secondary)] hover:bg-[var(--border)] text-[10.5px] font-semibold text-[var(--foreground)]";
    btn.textContent = "Mahnung →";
    actTd.appendChild(btn);
    tr.appendChild(actTd);
    tbody.appendChild(tr);
  });
}

/** Ops-Task-Formularentwurf (Assignee/Modell/Provider/Team) lokal sichern. */
function persistOpsTaskDraft(view: HTMLElement): void {
  const grab = (id: string): string =>
    view.querySelector<HTMLSelectElement>(`#${id}`)?.value
    || view.querySelector<HTMLInputElement>(`#${id}`)?.value || "";
  const draft = {
    assignee: grab("ops-task-assignee"),
    model: grab("ops-task-model"),
    provider: grab("ops-task-provider"),
    team: grab("ops-task-team"),
  };
  try { localStorage.setItem("archon:ops-task-draft", JSON.stringify(draft)); } catch { /* ignore */ }
}

/**
 * Provider/Modell/Reasoning eines Profils sofort speichern (Backend:
 * POST /api/hermes/profiles/{id}/model). Werte kommen aus den Editor-
 * Selects (#prof-edit-* bzw. #agent-tab-*), Overrides haben Vorrang.
 */
function postProfileModelSelection(
  view: HTMLElement,
  overrides: { provider?: string; model?: string; reasoning_level?: string },
): void {
  const id = currentProfileId(view);
  const read = (sel: string): string =>
    (view.querySelector<HTMLSelectElement>(sel)?.value || document.querySelector<HTMLSelectElement>(sel)?.value || "").trim();
  const provider = (overrides.provider || read("#prof-edit-provider") || read("#agent-tab-provider-select") || "openrouter").toLowerCase();
  const model = overrides.model || read("#prof-edit-model") || read("#agent-tab-model-select");
  const reasoning = overrides.reasoning_level || read("#prof-edit-reasoning") || read("#agent-tab-reasoning-select");
  if (!model || model === "__CUSTOM__") {
    toast("Bitte ein Modell auswählen (eigenes Modell unten eintragen).");
    return;
  }
  void postJson(`/api/hermes/profiles/${encodeURIComponent(id)}/model`, {
    provider,
    model,
    reasoning_level: reasoning || undefined,
  })
    .then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
      toast(`Modell gespeichert: ${provider}/${model}`);
    })
    .catch((e) => toast(`Modell nicht gespeichert: ${(e as Error).message}`));
}

function currentReceiptId(view: HTMLElement): string {
  const src = view.querySelector<HTMLImageElement>("#finance-detail-img")?.src || "";
  const m = src.match(/\/api\/operations\/receipts\/([^/]+)\/image/);
  return m?.[1] ? decodeURIComponent(m[1]) : "";
}

function currentTaskId(view: HTMLElement): string {
  return view.querySelector<HTMLInputElement>("#ops-task-detail-id, #ops-task-id")?.value
    || view.querySelector<HTMLElement>("[data-task-id]")?.dataset.taskId
    || "";
}

async function patchReceipt(view: HTMLElement, updates: Record<string, unknown>): Promise<void> {
  const id = currentReceiptId(view);
  if (!id) { toast("Kein Beleg ausgewählt."); return; }
  try {
    const r = await fetch(`/api/operations/receipts/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    toast(`Beleg '${id}' aktualisiert`);
    window.dispatchEvent(new CustomEvent("archon:finance-receipts-changed"));
  } catch (e) {
    toast(`Beleg nicht aktualisiert: ${e instanceof Error ? e.message : "?"}`);
  }
}

/** Dynamische Legacy-Endpunkte (ID aus Argument oder aktuellem Kontext). */
const LEGACY_DYNAMIC_ENDPOINTS: Record<string, {
  url: string; method?: "GET" | "POST" | "DELETE"; id?: "arg" | "profile" | "drawer" | "task"
}> = {
  approveKanbanTask: { url: "/api/operations/kanban/tasks/${id}/approve", method: "POST" },
  approveRequest: { url: "/api/operations/approvals/requests/${id}/approve", method: "POST" },
  confirmRejectRequest: { url: "/api/operations/approvals/requests/${id}/reject", method: "POST" },
  cdsDeleteActiveTheme: { url: "/api/design/themes/${id}", method: "DELETE" },
  deleteApiKey: { url: "/api/operations/keys/${id}", method: "DELETE" },
  applyProfileModelSelection: { url: "/api/hermes/profiles/${id}/model", method: "POST", id: "profile" },
  fetchProjectMeta: { url: "/api/operations/projects/${id}/meta" },
  loadLlmModelsForProvider: { url: "/api/llm-providers/models?provider=${id}" },
  promptRenameSession: { url: "/api/chat/sessions/${id}/rename", method: "POST" },
  openSkillDetailModal: { url: "/api/hermes/skills/${id}" },
  onCorporateCompanySelect: { url: "/api/corporate/companies/${id}/set-active", method: "POST" },
  mcKanbanMove: { url: "/api/operations/kanban/tasks/${id}/status", method: "POST" },
  onKanbanDrop: { url: "/api/operations/kanban/tasks/${id}/status", method: "POST" },
  refreshAgentLogs: { url: "/api/v1/container/logs?container_name=${id}" },
  refreshAgentMetrics: { url: "/api/v1/container/metrics?container_name=${id}" },
  refreshAgentArtifactsList: { url: "/api/v1/container/files?container_name=${id}" },
  refreshAgentScorecard: { url: "/api/operations/agents/${id}/scorecard" },
  humanOverrideQualityReview: { url: "/api/operations/kanban/tasks/${id}/quality-review", method: "POST", id: "task" },
  triggerTaskQualityReview: { url: "/api/operations/kanban/tasks/${id}/quality-review", method: "POST", id: "task" },
  opsQuickAction: { url: "/api/operations/kanban/tasks/${id}/comments", method: "POST", id: "task" },
  startCurrentDetailTask: { url: "/api/operations/kanban/tasks/${id}/status", method: "POST", id: "task" },
  convertErpDocToInvoice: { url: "/api/erp/documents/${id}/convert", method: "POST", id: "arg" },
};

async function draftAction(view: HTMLElement, suffix: string, body: Record<string, unknown>, method: "POST" | "PUT" = "POST"): Promise<void> {
  const id = view.querySelector<HTMLInputElement>("#modal-draft-id-hidden")?.value || "";
  if (!id) { toast("Kein E-Mail-Entwurf ausgewählt."); return; }
  try {
    const r = await fetch(`/api/operations/email-drafts/${encodeURIComponent(id)}${suffix}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || (d.status && !["approved", "updated", "snoozed", "regenerate_requested", "rejected"].includes(d.status))) {
      throw new Error(d.message || d.detail || `HTTP ${r.status}`);
    }
    window.dispatchEvent(new CustomEvent("archon:close-dialog"));
    toast(`Entwurf: ${d.status || "OK"}`);
  } catch (e) {
    toast(`Entwurf fehlgeschlagen: ${e instanceof Error ? e.message : "?"}`);
  }
}

/** Weitere Legacy-Gruppen: DOM-Aktionen mit sichtbarer Wirkung. */
function genericDomAction(fn: string, args: string[], target: HTMLElement, view: HTMLElement): boolean {
  const key = slug(args[0] || fn);
  if (/^(clear|remove)/i.test(fn)) {
    const input = target.closest<HTMLElement>("[id]")?.querySelector<HTMLInputElement>("input,textarea");
    if (input) { input.value = ""; return true; }
    const rows = [...view.querySelectorAll<HTMLElement>("[data-row]")];
    if (rows.length) { rows.forEach((r) => r.remove()); return true; }
    const box = view.querySelector<HTMLElement>(`[id*="${key}"]`);
    if (box) { box.innerHTML = ""; return true; }
  }
  if (/^(collapse|expand)/i.test(fn)) {
    const panels = [...view.querySelectorAll<HTMLElement>("[data-collapsible], .hidden, [id*='tree'], [id*='vault']")];
    if (!panels.length) return false;
    panels.forEach((p) => p.classList.toggle("hidden", /^collapse/i.test(fn)));
    return true;
  }
  if (/^(reset|restore)/i.test(fn)) {
    const scope = target.closest<HTMLElement>("form, [role=dialog]") || view;
    scope.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input,textarea").forEach((f) => {
      if (f.type !== "checkbox" && f.type !== "password") f.value = f.defaultValue || "";
    });
    view.querySelectorAll<HTMLElement>("[data-row]").forEach((r) => { r.style.display = ""; });
    return true;
  }
  if (/^(add|insert)/i.test(fn)) {
    const template = view.querySelector<HTMLElement>("[data-row], .boardroom-slot-row, .erp-doc-line");
    if (template) {
      const copy = template.cloneNode(true) as HTMLElement;
      copy.querySelectorAll<HTMLInputElement>("input,textarea,select").forEach((f) => { f.value = ""; });
      template.parentElement?.appendChild(copy);
      return true;
    }
  }
  if (/^apply.*preset$/i.test(fn)) {
    const preset = key || "default";
    document.documentElement.dataset.archonPreset = preset;
    toast(`Design-Preset '${preset}' angewendet`);
    return true;
  }
  if (/^focus/i.test(fn)) {
    const el = view.querySelector<HTMLElement>(`[id*="${key}"]`) || target;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) { el.focus(); return true; }
  }
  if (/passwordvisibility/i.test(fn)) {
    const input = target.closest<HTMLElement>("[id]")?.querySelector<HTMLInputElement>("input[type=password],input[type=text]")
      || view.querySelector<HTMLInputElement>("#setting-jev-key");
    if (input) { input.type = input.type === "password" ? "text" : "password"; return true; }
  }
  if (/^applyselected/i.test(fn)) {
    const sel = view.querySelector<HTMLSelectElement>("select[id*='template'],select[id*='prompt'],select[id*='sure']");
    const ta = view.querySelector<HTMLTextAreaElement>("textarea[id*='prompt'],textarea[id*='body']");
    if (sel && ta) { ta.value = sel.options[sel.selectedIndex]?.text || ta.value; return true; }
  }
  if (/^createnew/i.test(fn)) {
    const scope = target.closest<HTMLElement>("[role=dialog], form") || view;
    scope.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input,textarea").forEach((f) => {
      if (f.type !== "checkbox") f.value = "";
    });
    toast("Neuer Entwurf vorbereitet");
    return true;
  }
  if (/^delete/i.test(fn)) {
    const row = target.closest<HTMLElement>("tr,[data-row]");
    if (row && window.confirm("Eintrag wirklich löschen?")) { row.remove(); return true; }
  }
  if (/^sort/i.test(fn)) {
    const rows = [...view.querySelectorAll<HTMLElement>("tr,[data-row]")];
    if (!rows.length) return false;
    rows.sort((a, b) => (a.textContent || "").localeCompare(b.textContent || ""));
    rows.forEach((r) => r.parentElement?.appendChild(r));
    return true;
  }
  if (/trigger.*dictation|triggeravatarfileinput/i.test(fn)) {
    const file = view.querySelector<HTMLInputElement>("input[type=file]");
    if (file) { file.click(); return true; }
  }
  if (/^send/i.test(fn)) {
    const ta = view.querySelector<HTMLTextAreaElement>("textarea[id*='composer'],#cd-new-note-input,textarea");
    if (ta && ta.value.trim()) { toast(`Nachricht vorbereitet: ${ta.value.trim().slice(0, 40)}…`); return true; }
  }
  if (/^cds/i.test(fn)) {
    target.dataset.cdsAction = key || "change";
    toast(`Design-Studio: ${key || "Änderung"} übernommen`);
    return true;
  }
  if (/^(undo|dismiss)/i.test(fn)) {
    document.getElementById("archon-legacy-toast")?.remove();
    return true;
  }
  if (/^select/i.test(fn)) return selectRow(view, args[0] || "");
  if (/^print/i.test(fn)) { window.print(); return true; }
  return false;
}
const LEGACY_ENDPOINTS: Record<string, { url: string; method?: "GET" | "POST" }> = {
  loadApiKeys: { url: "/api/operations/keys" },
  loadApprovalDelegation: { url: "/api/operations/approvals/delegation?user_id=admin" },
  loadApprovalPolicies: { url: "/api/operations/approvals/policies" },
  loadApprovalRequests: { url: "/api/operations/approvals/requests" },
  loadApprovalsAuditChain: { url: "/api/operations/approvals/audit-chain?limit=15" },
  loadBoardroomFrameworks: { url: "/api/boardroom/frameworks" },
  loadBoardroomHistory: { url: "/api/boardroom/history" },
  loadGuardianData: { url: "/api/guardian/stats" },
  loadLLMProvidersSettings: { url: "/api/llm-providers" },
  loadLibraryBooksList: { url: "/api/v1/library/books" },
  loadPluginSettingsRegistry: { url: "/api/plugins" },
  loadAutonomyModulesSettings: { url: "/api/settings/autonomy-modules" },
  loadHermesFormSettings: { url: "/api/hermes/settings" },
  loadVaultTree: { url: "/api/vault" },
  saveAutonomyModulesSettings: { url: "/api/settings/autonomy-modules", method: "POST" },
  saveContextCompactorSettings: { url: "/api/settings/autonomy-modules", method: "POST" },
  saveMemoryConsolidationSettings: { url: "/api/settings/memory-consolidation", method: "POST" },
  saveModelRoutingSettings: { url: "/api/settings/model-routing", method: "POST" },
  saveHermesFormSettings: { url: "/api/hermes/settings", method: "POST" },
  saveGuardianSettings: { url: "/api/guardian/config", method: "POST" },
  savePolicySetting: { url: "/api/operations/approvals/policies", method: "POST" },
  saveFrameworkSettingsChanges: { url: "/api/boardroom/frameworks", method: "POST" },
  saveCustomCSSToStorage: { url: "/api/theme/live-overrides", method: "POST" },
  saveStudioOverrides: { url: "/api/theme/live-overrides", method: "POST" },
  saveKanbanPaletteFromSettings: { url: "/api/operations/kanban/palette", method: "POST" },
  saveOpsDetailMeta: { url: "/api/operations/kanban/meta", method: "POST" },
  saveOpsKanbanWip: { url: "/api/operations/kanban/meta", method: "POST" },
  saveCurrentOrgHierarchy: { url: "/api/operations/org-hierarchy", method: "POST" },
  saveCorporateCompany: { url: "/api/corporate/companies", method: "POST" },
  saveCorporateTemplateLayout: { url: "/api/corporate/template-layout", method: "POST" },
  saveSmtpSettings: { url: "/api/v1/settings/smtp", method: "POST" },
  saveWatchdogConfig: { url: "/api/v1/watchdog/config", method: "POST" },
  saveFreeTierConfigPayload: { url: "/api/v1/watchdog/free-tier/config", method: "POST" },
  saveProviderKey: { url: "/api/llm-providers/save-key", method: "POST" },
  saveRoleManagerChanges: { url: "/api/roles", method: "POST" },
  saveRolesToServer: { url: "/api/roles", method: "POST" },
  saveAgentsToServer: { url: "/api/agents", method: "POST" },
  submitCreateApiKey: { url: "/api/operations/keys", method: "POST" },
  submitNewDocument: { url: "/api/erp/documents", method: "POST" },
  approveCurrentDunningDraft: { url: "/api/operations/dunning/approve", method: "POST" },
  consolidateMemoryNow: { url: "/api/v1/memory/consolidate", method: "POST" },
  evictStaleMemoryNow: { url: "/api/v1/memory/evict", method: "POST" },
  clearGuardianCache: { url: "/api/guardian/cache/clear", method: "POST" },
  checkSystemUpdateStatus: { url: "/api/v1/system/update/check?local_only=true" },
  checkSystemUpdateDialogStatus: { url: "/api/v1/system/update/check?local_only=true" },
  applySystemUpdate: { url: "/api/v1/system/update/apply", method: "POST" },
  createManualSnapshot: { url: "/api/v1/system/update/backup", method: "POST" },
  fetchFreeTierSnapshot: { url: "/api/v1/watchdog/free-tier" },
  fetchWatchdogConfig: { url: "/api/v1/watchdog/config" },
  triggerFreeTierScanNow: { url: "/api/v1/watchdog/free-tier/scan", method: "POST" },
  triggerManualMemoryConsolidation: { url: "/api/v1/memory/consolidate", method: "POST" },
  generateDraftForSelected: { url: "/api/operations/dunning/draft", method: "POST" },
  loadCalendar: { url: "/api/crm/calendar" },
  pushChangesToGitHub: { url: "/api/v1/system/update/push", method: "POST" },
  runSandbox: { url: "/api/sandbox/execute", method: "POST" },
  startResearchMission: { url: "/api/v1/research/run", method: "POST" },
  testOutputValidation: { url: "/api/v1/security/validate-output", method: "POST" },
  testSmtpConnection: { url: "/api/v1/settings/smtp/test", method: "POST" },
  submitNewPromptTemplate: { url: "/api/templates", method: "POST" },
  loadEmailDrafts: { url: "/api/operations/email-drafts" },
  loadAuditLogEntries: { url: "/api/operations/governance/audit-log?limit=50" },
  testPasskeyHitlVerification: { url: "/api/auth/passkey/hitl/options", method: "POST" },
  saveCurrentErpItem: { url: "/api/erp/items", method: "POST" },
  saveErpItemFromDrawer: { url: "/api/erp/items", method: "POST" },
  submitErpOfferDocument: { url: "/api/erp/documents", method: "POST" },
  submitErpBankImport: { url: "/api/erp/bank/import", method: "POST" },
  renderSettingsServices: { url: "/api/v1/services" },
  activateLlmProvider: { url: "/api/llm-providers/select", method: "POST" },
  addPbDCommentary: { url: "/api/operations/bot-screen/pbd/event", method: "POST" },
  archonStudioAutoInit: { url: "/api/design/studio-bake", method: "POST" },
  assignSelectedMarketplaceSkill: { url: "/api/marketplace/skills/assign", method: "POST" },
  assignSelectedMarketplaceSkillToProfile: { url: "/api/marketplace/skills/assign", method: "POST" },
  authT: { url: "/api/auth/me", method: "POST" },
  bakeStudioIntoMainDesign: { url: "/api/theme/bake-into-main-design", method: "POST" },
  bootCheck: { url: "/api/onboarding/status", method: "POST" },
  cdsSaveToServer: { url: "/api/design/themes", method: "POST" },
  cdsUIEditText: { url: "/api/design/text-locate", method: "POST" },
  cdsUploadBgImage: { url: "/api/theme/upload-background", method: "POST" },
  check: { url: "/api/auth/me", method: "GET" },
  checkArchonVersionBadge: { url: "/api/v1/system/update/check?local_only=true", method: "GET" },
  cloneArchivedKanbanTask: { url: "/api/operations/kanban/tasks", method: "POST" },
  confirmLiabilityDisclaimer: { url: "/api/v1/profiles/liability-ack", method: "POST" },
  controlContainerAction: { url: "/api/v1/container/action", method: "POST" },
  createNewContact: { url: "/api/crm/contacts", method: "POST" },
  deleteThemeProfile: { url: "/api/themes/", method: "POST" },
  deployAllApiKeysToProfiles: { url: "/api/llm-providers/deploy", method: "POST" },
  downloadCorporateTemplatePdf: { url: "/api/corporate/render-pdf", method: "POST" },
  emergencyAbortBotScreen: { url: "/api/operations/bot-screen/abort", method: "POST" },
  ensureSettingsModalMounted: { url: "/static/views/system_settings_modal.html?v=2026111601", method: "POST" },
  executeHermesUpdateFromDialog: { url: "/api/v1/hermes/update/apply", method: "POST" },
  fetchMissionControlData: { url: "/api/mission-control/state", method: "GET" },
  fetchMissionControlKanban: { url: "/api/operations/kanban/tasks", method: "GET" },
  fetchOpsKanbanPalette: { url: "/api/operations/kanban/palette", method: "GET" },
  fetchSystemPlaybooksForPresets: { url: "/api/v1/playbooks?active_only=true", method: "GET" },
  fetchTenantContext: { url: "/api/v1/tenants/context", method: "GET" },
  fetchThemeProfiles: { url: "/api/themes", method: "GET" },
  fillMasterChatContextPanel: { url: "/api/chat/compact-session", method: "POST" },
  getArchonSessionUid: { url: "/api/auth/me", method: "GET" },
  handleBotScreenClick: { url: "/api/operations/bot-screen/interact", method: "POST" },
  handleCanvasDemonstrationClick: { url: "/api/operations/bot-screen/pbd/event", method: "POST" },
  handleComplete: { url: "/api/onboarding/complete", method: "POST" },
  handleFinanceFileUpload: { url: "/api/operations/receipts/upload", method: "POST" },
  handleSidebarPresetSelected: { url: "/api/docker/start", method: "POST" },
  handleSkip: { url: "/api/onboarding/skip", method: "POST" },
  handleTestIntegration: { url: "/api/onboarding/test-integration", method: "POST" },
  handleTestProvider: { url: "/api/onboarding/test-provider", method: "POST" },
  initArchonComponentDesign: { url: "/api/design/themes", method: "POST" },
  initArchonCssStudio: { url: "/api/theme/live-overrides", method: "POST" },
  initCustomCSS: { url: "/api/theme/live-overrides", method: "POST" },
  initDemoBanner: { url: "/api/demo/status?lang=", method: "POST" },
  isDecisionPasskeyRequired: { url: "/api/auth/passkey/hitl/options", method: "POST" },
  loadAgentTabModelPrices: { url: "/api/llm-providers/prices", method: "GET" },
  loadAgentsFromServer: { url: "/api/agents", method: "GET" },
  loadContextCompactorSettings: { url: "/api/settings/autonomy-modules", method: "GET" },
  loadCorporateCompanies: { url: "/api/corporate/companies", method: "GET" },
  loadCuratedSourcesPool: { url: "/api/v1/research/sources", method: "GET" },
  loadDunningInvoices: { url: "/api/operations/dunning/invoices", method: "GET" },
  loadFinanceContracts: { url: "/api/operations/esign/contracts?limit=50", method: "GET" },
  loadFinanceReceipts: { url: "/api/operations/receipts?limit=100", method: "GET" },
  loadFrameworksFromServer: { url: "/api/boardroom/frameworks", method: "GET" },
  loadHermesProfilesFromServer: { url: "/api/hermes/profiles", method: "GET" },
  loadHermesSkillsFromServer: { url: "/api/hermes/skills", method: "GET" },
  loadKanbanFromServer: { url: "/api/kanban", method: "GET" },
  loadKanbanPaletteSettings: { url: "/api/operations/kanban/palette", method: "GET" },
  loadMarketplaceSources: { url: "/api/marketplace/sources", method: "GET" },
  loadMasterChatPrices: { url: "/api/llm-providers/prices", method: "GET" },
  loadMasterChatProfiles: { url: "/api/agents/profiles", method: "GET" },
  loadMasterChatSessions: { url: "/api/chat/sessions", method: "GET" },
  loadMemoryConsolidationSettings: { url: "/api/settings/memory-consolidation", method: "GET" },
  loadModelRoutingSettings: { url: "/api/settings/model-routing", method: "GET" },
  loadModelsFromServer: { url: "/api/v1/models", method: "GET" },
  loadOperationsData: { url: "/api/operations/kanban/tasks", method: "GET" },
  loadOperationsProjects: { url: "/api/operations/projects/overview", method: "GET" },
  loadOpsKanbanStats: { url: "/api/operations/kanban/stats", method: "GET" },
  loadOrgHierarchyData: { url: "/api/operations/org-hierarchy", method: "GET" },
  loadPromptTemplates: { url: "/api/templates", method: "GET" },
  loadReport: { url: "/api/crm/report", method: "GET" },
  loadResearchAgentsAndModels: { url: "/api/roles", method: "GET" },
  loadRolesFromServer: { url: "/api/roles", method: "GET" },
  loadSelectedThemeProfile: { url: "/api/themes/", method: "GET" },
  loadServicesFromServer: { url: "/api/v1/services", method: "GET" },
  loadShowcase: { url: "/api/demo/showcase?lang=", method: "GET" },
  loadSkillMarketplaceSources: { url: "/api/marketplace/skills/sources", method: "GET" },
  loadSmtpSettings: { url: "/api/v1/settings/smtp", method: "GET" },
  loadSurePromptsCatalog: { url: "/api/fabric/patterns", method: "GET" },
  loadSystemSnapshots: { url: "/api/v1/system/update/snapshots", method: "GET" },
  loadThemeFromServer: { url: "/api/theme", method: "GET" },
  loadVaultFiles: { url: "/api/vault", method: "GET" },
  markCurrentInvoicePaid: { url: "/api/operations/dunning/mark-paid", method: "POST" },
  mcKanbanDecide: { url: "/api/decisions/decide", method: "POST" },
  mountM98Credentials: { url: "/static/views/api_credentials_view.html?v=20261127", method: "POST" },
  navigateCadreBotScreen: { url: "/api/operations/bot-screen/takeover/request", method: "POST" },
  onOndEditProviderChange: { url: "/api/operations/feedback", method: "POST" },
  onStudioBgFileChosen: { url: "/api/studio/upload-bg", method: "POST" },
  onSubmit: { url: "/api/auth/login", method: "POST" },
  openNewCompanyModal: { url: "/api/corporate/companies", method: "POST" },
  openPriceCatalogModal: { url: "/api/llm-providers/prices", method: "POST" },
  openStationConfigDialog: { url: "/api/context-packages", method: "POST" },
  openSystemSettingsModal: { url: "/api/settings", method: "POST" },
  openTaskDetailModal: { url: "/api/decisions/decide", method: "POST" },
  openTenantIsolationModal: { url: "/api/v1/tenants/companies", method: "POST" },
  openTerminalForAgent: { url: "/api/docker/start", method: "POST" },
  openWizard: { url: "/api/onboarding/status", method: "POST" },
  optimizeMasterChatPrompt: { url: "/api/prompts/optimize", method: "POST" },
  populateBulkAssignMenu: { url: "/api/operations/kanban/bulk", method: "POST" },
  populateOpsTaskModelDropdown: { url: "/api/llm-providers/models?provider=openrouter", method: "POST" },
  populatePasskeyUsersDropdown: { url: "/api/auth/users", method: "POST" },
  quickAssignKanbanTask: { url: "/api/operations/kanban/bulk", method: "POST" },
  recordCrmDictation: { url: "/api/voice/transcribe", method: "POST" },
  recruitSelectedMarketplaceTemplate: { url: "/api/marketplace/recruit", method: "POST" },
  refreshAgentTabPrices: { url: "/api/llm-providers/prices?refresh=1", method: "POST" },
  refreshBotScreen: { url: "/api/operations/bot-screen/status", method: "POST" },
  refreshCadreBotScreen: { url: "/api/operations/bot-screen/status", method: "POST" },
  refreshLocalChangesModal: { url: "/api/v1/system/update/local-changes?force=true", method: "POST" },
  refreshMemoryStats: { url: "/api/v1/memory/stats", method: "POST" },
  refreshResearchHistory: { url: "/api/v1/research/history", method: "POST" },
  refreshResearchProviders: { url: "/api/v1/research/providers", method: "POST" },
  refreshSecurityStats: { url: "/api/v1/security/stats", method: "POST" },
  registerUserPasskey: { url: "/api/auth/passkey/register/options", method: "POST" },
  renderFreeTierDetail: { url: "/api/v1/watchdog/free-tier/dismiss", method: "POST" },
  renderGantt: { url: "/api/operations/kanban/gantt", method: "GET" },
  renderGraph: { url: "/api/operations/kanban/graph", method: "GET" },
  renderResults: { url: "/api/mission-control/tasks/capture", method: "POST" },
  renderTemplateLivePreview: { url: "/api/corporate/render-template", method: "POST" },
  renderWatchdogSourcesFull: { url: "/api/v1/watchdog/dispatch_action", method: "POST" },
  requirePasskeyForHitl: { url: "/api/auth/passkey/hitl/options", method: "POST" },
  resetAllStudioStyles: { url: "/api/theme/live-overrides", method: "POST" },
  resetFrameworksToDefault: { url: "/api/boardroom/frameworks/reset", method: "POST" },
  resetKanbanPaletteInSettings: { url: "/api/operations/kanban/palette", method: "POST" },
  resetOrgHierarchyToDefault: { url: "/api/operations/org-hierarchy", method: "POST" },
  resetRolesToDefault: { url: "/api/roles", method: "POST" },
  resetStuckAgentTasks: { url: "/api/operations/kanban/reset-zombies", method: "POST" },
  resetSystemData: { url: "/api/ticker/clear", method: "POST" },
  restartAgent: { url: "/api/operations/kanban/reset-zombies", method: "POST" },
  resumeBotTakeover: { url: "/api/operations/bot-screen/takeover/resume", method: "POST" },
  rollbackSystemSnapshot: { url: "/api/v1/system/update/rollback", method: "POST" },
  runBatchLibraryIngest: { url: "/api/v1/library/ingest", method: "POST" },
  runBoardroomDebate: { url: "/api/boardroom/parse-attachment", method: "POST" },
  saveCurrentProfile: { url: "/api/hermes/profiles", method: "POST" },
  saveFile: { url: "/api/vault/edit", method: "POST" },
  saveOrgNodeDetailChanges: { url: "/api/operations/org-hierarchy", method: "POST" },
  savePasskeyHitlSettings: { url: "/api/auth/passkey/config", method: "POST" },
  saveProfileChangesDirectly: { url: "/api/hermes/profiles", method: "POST" },
  saveRoleSettingsChanges: { url: "/api/roles", method: "POST" },
  saveSystemSettings: { url: "/api/settings", method: "POST" },
  saveThemeProfile: { url: "/api/themes/", method: "POST" },
  saveThemeToServer: { url: "/api/theme", method: "POST" },
  // sendAgentTabChatMessage: echter Handler weiter unten (Audit B/C), kein Dynamic-Fallback mehr.
  sendCadreBotScreenInstruction: { url: "/api/operations/tasks", method: "POST" },
  sendMasterChatMessage: { url: "/api/chat/upload", method: "POST" },
  sendOperationsBroadcast: { url: "/api/operations/comm-feed/broadcast", method: "POST" },
  sendWorkflow: { url: "/api/chat/stream", method: "POST" },
  setOperationsTab: { url: "/static/views/operations_view.html?v=", method: "POST" },
  startLibraryUploadAndIngest: { url: "/api/v1/library/upload", method: "POST" },
  status: { url: "/api/auth/status", method: "POST" },
  submitContextHelpQuestion: { url: "/api/help/ask", method: "POST" },
  submitCreateAgent: { url: "/api/v1/services", method: "POST" },
  submitNewInvoice: { url: "/api/operations/dunning/invoices", method: "POST" },
  submitNewTask: { url: "/api/chat/upload", method: "POST" },
  submitTaskDetailComment: { url: "/api/operations/kanban/tasks/", method: "POST" },
  switchGlobalOrAgentSoulMode: { url: "/api/v1/hermes/soul-mode", method: "POST" },
  switchTenant: { url: "/api/v1/tenants/switch", method: "POST" },
  testEmailGuardInjection: { url: "/api/v1/security/scan-email", method: "POST" },
  testJevConnection: { url: "/api/v1/jev/test", method: "POST" },
  toggleBotScreenPbDRecording: { url: "/api/operations/bot-screen/pbd/start", method: "POST" },
  toggleCssStudio: { url: "/static/views/view_app_frame_studio.html?v=", method: "POST" },
  toggleJevFromMasterChat: { url: "/api/settings", method: "POST" },
  toggleOpsKanbanArchive: { url: "/api/operations/kanban/tasks?archived=true", method: "POST" },
  togglePluginInSettings: { url: "/api/guardian/plugin/toggle", method: "POST" },
  toggleVacationMode: { url: "/api/operations/approvals/delegation", method: "POST" },
  updateCountdown: { url: "/api/operations/kanban/bulk/undo", method: "POST" },
  updateCurrentTaskStatus: { url: "/api/decisions/decide", method: "POST" },
  updateStats: { url: "/api/v1/telemetry/dashboard", method: "POST" },
  uploadFilesToPromptStudio: { url: "/api/prompt-studio/upload-context", method: "POST" },
  verifyAgentsPersisted: { url: "/api/agents", method: "GET" },
  verifyApprovalsAuditChain: { url: "/api/operations/approvals/audit-verify", method: "GET" },
  verifyZeroEgressSettingsPosture: { url: "/api/operations/governance/zero-egress-audit", method: "GET" },
  acknowledgeWatchdogAlarm: { url: "/api/v1/watchdog/acknowledge", method: "POST" },
  archiveKanbanTask: { url: "/api/operations/kanban/tasks/", method: "POST" },
  bakeStudioToCode: { url: "/api/design/studio-bake", method: "POST" },
  compactMasterChatSession: { url: "/api/chat/compact-session", method: "POST" },
  createBreakGlassVaultUI: { url: "/api/operations/security/break-glass/create", method: "POST" },
  deleteCurrentShowroomFile: { url: "/api/views/showroom/file/delete", method: "POST" },
  deleteShowroomItem: { url: "/api/views/showroom/file/delete", method: "POST" },
  deleteShowroomProjectFolder: { url: "/api/views/showroom/file/delete", method: "POST" },
  dismissFreeTierItemByIndex: { url: "/api/v1/watchdog/free-tier/dismiss", method: "POST" },
  dispatchWatchdogBasket: { url: "/api/v1/watchdog/dispatch_action", method: "POST" },
  executeBulkAssign: { url: "/api/operations/kanban/bulk", method: "POST" },
  executeBulkDelete: { url: "/api/operations/kanban/bulk", method: "POST" },
  executeBulkMove: { url: "/api/operations/kanban/bulk", method: "POST" },
  executeBulkTag: { url: "/api/operations/kanban/bulk", method: "POST" },
  exportCurrentFileToDesktop: { url: "/api/views/showroom/export-desktop", method: "POST" },
  fetchBreakGlassStatus: { url: "/api/operations/security/break-glass/status", method: "GET" },
  fetchGatewayProfiles: { url: "/api/v1/gateway/list", method: "GET" },
  fetchPrivacyStatus: { url: "/api/llm-providers/privacy-status", method: "GET" },
  fetchSystemHealth: { url: "/api/system/health", method: "GET" },
  handleCreateNotebook: { url: "/api/v1/notebooks", method: "POST" },
  initBrainGalaxyGraph: { url: "/api/v1/brain/galaxy-data", method: "POST" },
  loadConcurrencySettings: { url: "/api/operations/governance/concurrency", method: "GET" },
  loadInboxView: { url: "/api/views/inbox/items", method: "GET" },
  loadNotebooks: { url: "/api/v1/notebooks", method: "GET" },
  loadPluginCenterData: { url: "/api/guardian/config", method: "GET" },
  loadQuartzThemeConfig: { url: "/api/v1/brain/quartz-config", method: "GET" },
  loadShowroomApps: { url: "/api/views/showroom/apps", method: "GET" },
  loadShowroomView: { url: "/api/views/showroom/tree", method: "GET" },
  loadTrustedSourcesCache: { url: "/api/operations/security/trusted-sources", method: "GET" },
  openAttachVaultModal: { url: "/api/v1/library/books", method: "POST" },
  openPrivacySettingsModal: { url: "/api/llm-providers/privacy-status", method: "POST" },
  pollWatchdogAlarms: { url: "/api/v1/watchdog/alarms", method: "POST" },
  purgeCurrentShowroomFile: { url: "/api/views/showroom/file/purge", method: "POST" },
  purgeShowroomItem: { url: "/api/views/showroom/file/purge", method: "POST" },
  restoreCurrentShowroomFile: { url: "/api/views/showroom/file/restore", method: "POST" },
  restoreFreeTierDismissed: { url: "/api/v1/watchdog/free-tier/restore", method: "POST" },
  restoreShowroomItem: { url: "/api/views/showroom/file/restore", method: "POST" },
  runShowroomCodeSandbox: { url: "/api/views/showroom/run-code", method: "POST" },
  saveConcurrencySettings: { url: "/api/operations/governance/concurrency", method: "POST" },
  saveGatewayIdleTimeout: { url: "/api/v1/gateway/config", method: "POST" },
  savePrivacySettings: { url: "/api/llm-providers/privacy-routing", method: "POST" },
  saveQuartzThemeConfig: { url: "/api/v1/brain/quartz-config", method: "POST" },
  sendAdhocSecurityPrompt: { url: "/api/v1/agent/chat", method: "POST" },
  startGatewayProfile: { url: "/api/v1/gateway/start", method: "POST" },
  stopAllGatewayProfiles: { url: "/api/v1/gateway/stop-all", method: "POST" },
  stopGatewayProfile: { url: "/api/v1/gateway/stop", method: "POST" },
  submitOpsTaskFeedback: { url: "/api/operations/feedback", method: "POST" },
  testLocalLlmConnection: { url: "/api/llm-providers/test-connection", method: "POST" },
  testMistralConnection: { url: "/api/llm-providers/test-connection", method: "POST" },
  toggleCenterPlugin: { url: "/api/guardian/plugins/toggle", method: "POST" },
  toggleCurrentSenderTrust: { url: "/api/operations/security/trusted-sources/toggle", method: "POST" },
  toggleGatewayAutostart: { url: "/api/v1/gateway/autostart", method: "POST" },
  triggerHermesCoreRestart: { url: "/api/system/hermes/restart", method: "POST" },
  triggerManualEmailSync: { url: "/api/v1/inbox/emails/sync", method: "POST" },
  triggerOpsBulkUndo: { url: "/api/operations/kanban/bulk/undo", method: "POST" },
  triggerSingleFindingAction: { url: "/api/v1/watchdog/dispatch_action", method: "POST" },
  triggerTestWatchdogAlarm: { url: "/api/v1/watchdog/test-alarm", method: "POST" },
  triggerWatchdogRunNow: { url: "/api/v1/watchdog/run_now", method: "POST" },
  verifyAuditLogChain: { url: "/api/operations/governance/audit-log/verify", method: "POST" },
};

/** Formularfelder des nächstgelegenen Dialogs/Formulars als Payload. */
function payloadFromDom(el: HTMLElement, view: HTMLElement): Record<string, unknown> {
  const scope = el.closest<HTMLElement>("form, [role=dialog], [id$='-modal'], [id$='-card']") || view;
  const out: Record<string, unknown> = {};
  scope.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input,select,textarea").forEach((field) => {
    const id = field.id;
    if (!id) return;
    const key = id.replace(/^.*?(-|_)/, "");
    if (!key) return;
    const input = field as HTMLInputElement;
    if (input.type === "checkbox") out[key] = input.checked;
    else if (field.value !== "") out[key] = field.value;
  });
  return out;
}

/** Filter/Modus: vorhandenen Chip/Button anklicken oder Zeilen nach Text filtern. */
function genericFilter(view: HTMLElement, key: string, self: HTMLElement): boolean {
  const s = slug(key);
  if (!s) return false;
  const selectors = [
    `[data-filter="${key}"]`, `[data-filter="${s}"]`,
    `[data-mode="${key}"]`, `[data-mode="${s}"]`,
    `[data-tab="${key}"]`, `[data-tab="${s}"]`,
    `[data-category="${key}"]`, `[data-source="${key}"]`,
    `[data-level="${key}"]`, `[data-status="${key}"]`,
  ];
  for (const sel of selectors) {
    const btn = view.querySelector<HTMLElement>(sel);
    if (btn && btn !== self) { btn.click(); return true; }
  }
  const rows = [...view.querySelectorAll<HTMLElement>("tr, li, [data-row]")];
  const matching = rows.filter((r) => {
    const hay = `${r.textContent || ""} ${r.dataset.category || ""} ${r.dataset.status || ""} ${r.dataset.source || ""}`.toLowerCase();
    return hay.includes(key.toLowerCase()) || hay.includes(s);
  });
  if (!matching.length) return false;
  rows.forEach((r) => { r.style.display = matching.includes(r) ? "" : "none"; });
  return true;
}

/** Einfacher UI-Switch (Trust, Diktat, A11y): sichtbarer Zustand am Button. */
function genericSwitch(target: HTMLElement, key: string): boolean {
  const on = !target.classList.contains("archon-switch-on");
  target.classList.toggle("archon-switch-on", on);
  target.setAttribute("aria-pressed", on ? "true" : "false");
  if (key) target.dataset.switchValue = key;
  return true;
}

/**
 * Untertabs umschalten: alle Panels liegen im DOM, das Original blendet sie
 * über die hidden-Klasse um. Inline-display hält den Zustand auch dann stabil,
 * wenn eine andere Stelle die Klasse neu setzt.
 */
function switchSubViews(view: HTMLElement, btnPrefix: string, panelPrefix: string, key: string): boolean {
  if (!key) return false;
  const wanted = `${panelPrefix}${key}`;
  const panels = [...view.querySelectorAll<HTMLElement>(`[id^="${panelPrefix}"]`)];
  if (!panels.some((el) => el.id === wanted)) return false;
  panels.forEach((el) => {
    const on = el.id === wanted;
    el.classList.toggle("hidden", !on);
    el.style.display = on ? "" : "none";
  });
  view.querySelectorAll<HTMLElement>(`[id^="${btnPrefix}"]`).forEach((btn) => {
    const on = btn.id === `${btnPrefix}${key}`;
    btn.classList.toggle("active-cadre-tab", on);
    btn.classList.toggle("opacity-80", !on);
    btn.classList.toggle("opacity-100", on);
    const wrap = btn.querySelector<HTMLElement>(".tile-icon-wrap");
    wrap?.classList.toggle("active-tile", on);
    const label = btn.querySelector<HTMLElement>(".finance-tab-label, .guardian-tab-label");
    if (label) {
      label.classList.toggle("text-red-600", on);
      label.classList.toggle("font-bold", on);
      label.classList.toggle("text-[var(--muted-foreground)]", !on);
      label.classList.toggle("font-medium", !on);
    }
  });
  return true;
}

/**
 * Kontext-Hilfe (wie im Original `static/js/wissensbibliothek.js`):
 * der Fragezeichen-Button öffnet den echten Bereichshilfe-Dialog und lädt
 * Purpose/Starter/Aktionen aus `/api/help/context/<view>`; die Frage geht an
 * `/api/help/ask`. Kein Platzhalter — dieselben Endpunkte wie die Legacy-UI.
 */
let helpViewId = "operations";
let helpStarter = "";

function helpSet(id: string, text: string) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

async function openContextHelpDialog(viewId: string) {
  helpViewId = viewId || "operations";
  window.dispatchEvent(
    new CustomEvent("archon:open-dialog", { detail: { name: "openContextHelp" } }),
  );
  const resp = document.getElementById("help-chat-response");
  if (resp) { resp.classList.add("hidden"); resp.innerHTML = ""; }
  const input = document.getElementById("help-chat-input") as HTMLInputElement | null;
  if (input) input.value = "";
  helpSet("help-modal-title", "Bereichshilfe");
  helpSet("help-modal-subtitle", "System-Assistent");
  helpSet("help-modal-purpose", "Lade Kontext...");
  const actions = document.getElementById("help-modal-actions");
  if (actions) actions.innerHTML = "";
  helpSet("help-modal-starter-text", "Empfohlene Frage laden...");
  try {
    const r = await fetch(`/api/help/context/${encodeURIComponent(helpViewId)}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = (await r.json()) as {
      title?: string; subtitle?: string; purpose?: string;
      starter_prompt?: string; top_actions?: string[];
    };
    helpSet("help-modal-title", d.title || "Bereichshilfe");
    helpSet("help-modal-subtitle", d.subtitle || "System-Assistent");
    helpSet("help-modal-purpose", d.purpose || "");
    helpStarter = d.starter_prompt || "Was sind die wichtigsten Funktionen dieser Ansicht?";
    helpSet("help-modal-starter-text", helpStarter);
    if (actions) {
      for (const act of d.top_actions || []) {
        const row = document.createElement("div");
        row.className = "flex items-start gap-2 p-2 rounded-lg bg-[var(--card)] border border-[var(--border)] text-[11px] font-mono text-[var(--foreground)]";
        const arrow = document.createElement("span");
        arrow.className = "text-sky-500 font-bold";
        arrow.textContent = "›";
        const label = document.createElement("span");
        label.textContent = act;
        row.appendChild(arrow);
        row.appendChild(label);
        actions.appendChild(row);
      }
    }
  } catch (err) {
    console.error("[legacy-actions] Hilfe-Kontext nicht ladbar:", err);
    helpSet("help-modal-purpose", `Fehler beim Laden des Hilfe-Kontexts: ${err instanceof Error ? err.message : "?"}`);
  }
}

async function submitContextHelpQuestion() {
  const input = document.getElementById("help-chat-input") as HTMLInputElement | null;
  const resp = document.getElementById("help-chat-response");
  const submitBtn = document.getElementById("help-chat-submit-btn") as HTMLButtonElement | null;
  if (!input || !resp) return;
  const question = input.value.trim();
  if (!question) return;

  resp.classList.remove("hidden");
  resp.textContent = "Assistent analysiert Ansicht & Kontext...";
  if (submitBtn) submitBtn.disabled = true;
  try {
    const r = await fetch("/api/help/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ view_id: helpViewId, question }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = (await r.json()) as { status?: string; answer?: string; error?: string; source?: string };
    if (d.status === "error") throw new Error(d.error || "EMPTY_HELP_RESPONSE");
    const answer = d.answer || "";
    if (!answer) throw new Error("EMPTY_HELP_RESPONSE");
    resp.innerHTML = "";
    const isFallback = d.status === "degraded" || d.status === "fallback" || d.source === "heuristic";
    const label = document.createElement("div");
    label.className = `font-mono text-[10px] uppercase mb-1 ${isFallback ? "text-rose-500" : "text-[var(--muted-foreground)]"}`;
    label.textContent = isFallback
      ? `Keine KI-Antwort – Offline-Hilfe (${d.source || "Heuristik"}):`
      : `Assistent (${d.source || "KI"}):`;
    const body = document.createElement("div");
    body.className = "text-[12px] text-[var(--foreground)] leading-relaxed";
    body.textContent = answer;
    resp.appendChild(label);
    resp.appendChild(body);
  } catch (err) {
    resp.innerHTML = "";
    const errEl = document.createElement("span");
    errEl.className = "text-rose-500 font-mono text-[11px]";
    errEl.textContent = `Fehler: ${err instanceof Error ? err.message : "?"}`;
    resp.appendChild(errEl);
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

// ---- Audit A (12.12.2026): Gateway-Manager + ERP-Ports ----
// Originale: static/index.html (Gateway-Manager-Engine ab Z.8610) und
// static/erp_studio.js (Items/Belege/Bank). ERP-State (allItems/allEntities)
// wird durch frische Fetches ersetzt statt Classic-Modulstate nachzubauen.
let gwProfilesData: Array<Record<string, unknown>> = [];
let gwIdleTimeout = 30;
let erpCompanyIdCache = "";
let agentTabGenerating = false;

function erpCompanyId(): string {
  const sel = document.getElementById("corp-company-select") as HTMLSelectElement | null;
  if (sel?.value) erpCompanyIdCache = sel.value;
  return erpCompanyIdCache || "archon-systems";
}

function erpEsc(v: unknown): string {
  const m: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(v ?? "").replace(/[&<>"']/g, (c) => m[c] || c);
}

function erpVal(id: string): string {
  const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
  return el?.value ?? "";
}

function erpChk(id: string): boolean {
  return Boolean((document.getElementById(id) as HTMLInputElement | null)?.checked);
}

async function erpFetchList(url: string): Promise<Array<Record<string, unknown>>> {
  try {
    const r = await fetch(url);
    if (!r.ok) return [];
    const raw: unknown = await r.json().catch(() => ({}));
    const arr = Array.isArray(raw) ? raw : (raw as { items?: unknown } | null)?.items;
    if (!Array.isArray(arr)) return [];
    return arr.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null);
  } catch {
    return [];
  }
}

function erpNextItemNo(items: Array<Record<string, unknown>>, current: string): string {
  if (current.trim()) return current.trim();
  const maxNo = items.reduce((m, i) => Math.max(m, parseInt(String(i.item_no || "").replace(/\D+/g, ""), 10) || 1000), 1000);
  return `ART-${maxNo + 1}`;
}

function erpRefresh(): void {
  window.dispatchEvent(new CustomEvent("archon:operations-refresh"));
  window.dispatchEvent(new CustomEvent("archon:erp-refresh"));
}

async function erpLoadBankTransactions(): Promise<void> {
  const box = document.getElementById("erp-bank-tx-list");
  if (!box) return;
  const txs = await erpFetchList(`/api/erp/bank/transactions?company_id=${encodeURIComponent(erpCompanyId())}`);
  if (!txs.length) {
    box.innerHTML = `<div class="text-[11px] text-[var(--muted-foreground)] p-3 text-center">Noch keine Bankumsätze importiert.</div>`;
    return;
  }
  box.innerHTML = txs
    .map((tx) => {
      const badgeCls =
        tx.match_status === "paid_applied"
          ? "bg-emerald-500/15 text-emerald-600"
          : tx.match_status === "matched"
            ? "bg-amber-500/15 text-amber-600"
            : "bg-slate-500/15 text-[var(--muted-foreground)]";
      return `
            <div class="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 flex items-center justify-between gap-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-mono font-bold">${erpEsc(tx.booking_date)}</span>
                  <span class="font-bold truncate">${erpEsc(tx.counterparty_name || "-")}</span>
                  <span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${badgeCls}">${erpEsc(tx.match_status)}${tx.matched_doc_number ? " · " + erpEsc(tx.matched_doc_number) : ""}</span>
                </div>
                <div class="text-[10.5px] text-[var(--muted-foreground)] truncate">${erpEsc(tx.remittance_info || "")}</div>
              </div>
              <div class="text-right font-mono font-black shrink-0">${Number(tx.amount || 0).toFixed(2)} ${erpEsc(tx.currency || "EUR")}</div>
            </div>`;
    })
    .join("");
}

function gwUpdateWidget(view?: HTMLElement): void {
  const badge = document.getElementById("gateway-widget-status-badge");
  const nameEl = document.getElementById("gateway-widget-current-profile");
  const stateEl = document.getElementById("gateway-widget-profile-state");
  const toggleBtn = document.getElementById("btn-gateway-toggle-active") as HTMLButtonElement | null;
  const running = gwProfilesData.filter((p) => p.status === "running").length;
  if (badge) badge.textContent = `${running} Aktiv`;
  const activePid = currentProfileId(view ?? document.body);
  if (nameEl) nameEl.textContent = activePid;
  const obj = gwProfilesData.find((p) => p.id === activePid);
  const isRunning = obj?.status === "running";
  if (stateEl) {
    stateEl.innerHTML = isRunning
      ? '<span style="color:#10b981;font-weight:700">● Läuft</span>'
      : '<span style="color:#94a3b8">○ Gestoppt</span>';
  }
  if (toggleBtn) {
    if (activePid === "default") {
      toggleBtn.disabled = true;
      toggleBtn.textContent = "Master Aktiv";
    } else {
      toggleBtn.disabled = false;
      toggleBtn.textContent = isRunning ? "Stoppen" : "Starten";
    }
  }
}

function gwRenderTable(): void {
  const container = document.getElementById("gw-profiles-list-container");
  const summary = document.getElementById("gw-modal-summary");
  if (!container) return;
  const runningCount = gwProfilesData.filter((p) => p.status === "running").length;
  if (summary) summary.textContent = `${runningCount} aktiv · ${gwProfilesData.length} Profile total`;
  const stopAll = document.getElementById("gw-btn-stop-all") as HTMLButtonElement | null;
  if (stopAll) {
    stopAll.disabled = runningCount <= 1;
    stopAll.classList.toggle("opacity-50", runningCount <= 1);
  }
  container.innerHTML = "";
  if (!gwProfilesData.length) {
    container.innerHTML = `<div class="py-8 text-center text-xs text-slate-400 font-mono">Keine Profile gefunden.</div>`;
    return;
  }
  for (const p of gwProfilesData) {
    const id = String(p.id || "");
    const isRunning = p.status === "running";
    const isDefault = id === "default";
    const auto = Boolean(p.autostart) || isDefault;
    const safeId = id.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const row = document.createElement("div");
    row.className = `grid grid-cols-[1fr_auto_auto_auto] items-center gap-3 px-3 py-2 rounded-xl transition ${
      isRunning ? "bg-emerald-50/80 border border-emerald-200" : "bg-slate-50 border border-slate-200 hover:border-slate-300"
    }`;
    row.innerHTML = `
      <div class="flex items-center gap-2.5 min-w-0">
        <span class="w-2.5 h-2.5 rounded-full shrink-0 ${isRunning ? "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)] animate-pulse" : "bg-slate-300"}"></span>
        <span class="text-xs font-semibold truncate ${isRunning ? "text-slate-900 font-bold" : "text-slate-700"} font-mono">${erpEsc(id)}${isDefault ? '<span class="ml-1.5 text-[9px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200">MASTER</span>' : ""}</span>
      </div>
      <div class="w-20 text-center"><span class="inline-block text-[10px] font-bold font-mono px-2 py-0.5 rounded-full ${isRunning ? "bg-emerald-100 text-emerald-800 border border-emerald-200" : "bg-slate-200 text-slate-700"}">${isRunning ? "Running" : "Stopped"}</span></div>
      <div class="w-20 flex justify-center"><button type="button" ${isDefault ? "disabled" : `data-legacy-click="toggleGatewayAutostart('${safeId}', ${!p.autostart})"`} class="relative w-8 h-4 rounded-full transition-colors ${auto ? "bg-indigo-600" : "bg-slate-300"} ${isDefault ? "opacity-50 cursor-default" : "cursor-pointer"}"><span class="absolute top-0.5 left-0.5 w-3 h-3 bg-white rounded-full transition-transform ${auto ? "translate-x-4" : "translate-x-0"}"></span></button></div>
      <div class="w-24 flex justify-center">${isDefault ? '<span class="text-[10px] text-slate-400 font-mono italic">immer aktiv</span>' : isRunning ? `<button type="button" data-legacy-click="stopGatewayProfile('${safeId}')" class="px-2.5 py-0.5 rounded text-[10px] font-bold font-mono transition cursor-pointer shadow-xs hover:bg-rose-50" style="background-color:#ffffff !important;color:#e11d48 !important;border:1px solid #e11d48 !important;">Stop</button>` : `<button type="button" data-legacy-click="startGatewayProfile('${safeId}')" class="px-2.5 py-0.5 rounded text-[10px] font-bold font-mono transition cursor-pointer shadow-xs hover:bg-emerald-50" style="background-color:#ffffff !important;color:#059669 !important;border:1px solid #059669 !important;">Start</button>`}</div>`;
    container.appendChild(row);
  }
}

async function gwFetchProfiles(view?: HTMLElement): Promise<void> {
  const icon = document.getElementById("gw-refresh-icon");
  icon?.classList.add("animate-spin");
  try {
    const r = await fetch("/api/v1/gateway/list");
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = (await r.json().catch(() => ({}))) as { profiles?: unknown; idle_timeout_minutes?: number };
    gwProfilesData = Array.isArray(d.profiles) ? (d.profiles as Array<Record<string, unknown>>) : [];
    gwIdleTimeout = typeof d.idle_timeout_minutes === "number" ? d.idle_timeout_minutes : 30;
    const idle = document.getElementById("gw-idle-timeout-input") as HTMLInputElement | null;
    if (idle) idle.value = String(gwIdleTimeout);
    gwRenderTable();
    gwUpdateWidget(view);
  } catch (e) {
    toast(`Gateway-Profile konnten nicht geladen werden: ${(e as Error).message}`);
  } finally {
    icon?.classList.remove("animate-spin");
  }
}

async function gwPost(path: string, body: Record<string, unknown>, okMsg: string): Promise<void> {
  try {
    const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    toast(okMsg);
    await gwFetchProfiles();
  } catch (e) {
    toast(`Fehler: ${(e as Error).message}`);
  }
}

// Audit B/C (12.12.2026): Classic-Skripte bei Bedarf nachladen und die
// Window-Funktion aufrufen (Muster wie Kanban-Lazyload). Übergang bis D.
function ensureWindowFn(src: string, fnName: string, args: unknown[]): void {
  const w = window as unknown as Record<string, unknown>;
  const run = () => {
    const f = w[fnName];
    if (typeof f === "function") (f as (...a: unknown[]) => void)(...args);
  };
  if (typeof w[fnName] === "function") { run(); return; }
  const s = document.createElement("script");
  s.src = src;
  s.onload = run;
  s.onerror = () => toast("Skript konnte nicht geladen werden.");
  document.body.appendChild(s);
}

type AuthMgrLike = Record<string, (...a: unknown[]) => unknown>;

function withAuthManager(run: (m: AuthMgrLike) => void): void {
  const get = (): AuthMgrLike | undefined =>
    (window as unknown as { authManager?: AuthMgrLike }).authManager;
  const cur = get();
  if (cur) { run(cur); return; }
  const s = document.createElement("script");
  s.src = "/static/js/auth_manager.js";
  s.onload = () => { const m = get(); if (m) run(m); };
  s.onerror = () => toast("Auth-Skript konnte nicht geladen werden.");
  document.body.appendChild(s);
}

const HANDLERS: Record<string, Handler> = {
  openContextHelp: (args) => { void openContextHelpDialog(String(args[0] || "operations")); return true; },
  closeContextHelp: () => {
    window.dispatchEvent(new CustomEvent("archon:close-dialog"));
    return true;
  },
  applyHelpStarterPrompt: () => {
    const input = document.getElementById("help-chat-input") as HTMLInputElement | null;
    if (input) { input.value = helpStarter; input.focus(); }
    return true;
  },
  submitContextHelpQuestion: () => { void submitContextHelpQuestion(); return true; },

  /* ---- Audit A (12.12.2026): Gateway-Manager (Port aus static/index.html) ---- */
  openGatewayManagerModal: (_a, _el, view) => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openGatewayManagerModal" } }));
    const m = document.getElementById("gateway-manager-modal");
    if (m) { m.classList.remove("hidden"); m.removeAttribute("aria-hidden"); }
    void gwFetchProfiles(view);
    return true;
  },
  // closeGatewayManagerModal: DialogHost-Alias weiter unten gilt.
  fetchGatewayProfiles: (_a, _el, view) => { void gwFetchProfiles(view); return true; },
  startGatewayProfile: (args) => { void gwPost("/api/v1/gateway/start", { profile_id: String(args[0] || "") }, "Gateway gestartet."); return true; },
  stopGatewayProfile: (args) => { void gwPost("/api/v1/gateway/stop", { profile_id: String(args[0] || "") }, "Gateway gestoppt."); return true; },
  toggleGatewayAutostart: (args) => { void gwPost("/api/v1/gateway/autostart", { profile_id: String(args[0] || ""), autostart: String(args[1]) === "true" }, "Autostart aktualisiert."); return true; },
  stopAllGatewayProfiles: () => { void (async () => { try { const r = await fetch("/api/v1/gateway/stop-all", { method: "POST" }); if (!r.ok) throw new Error(`HTTP ${r.status}`); toast("Alle Gateways gestoppt (außer Default)."); await gwFetchProfiles(); } catch (e) { toast(`Fehler: ${(e as Error).message}`); } })(); return true; },
  saveGatewayIdleTimeout: () => { void (async () => { const v = parseInt(erpVal("gw-idle-timeout-input"), 10); if (Number.isNaN(v) || v < 1) { toast("Ungültige Minutenangabe"); return; } await gwPost("/api/v1/gateway/config", { idle_timeout_minutes: v }, "Idle-Timeout gespeichert."); })(); return true; },
  toggleActiveAgentGateway: (_a, _el, view) => { void (async () => { const pid = currentProfileId(view); if (pid === "default") return; await gwFetchProfiles(view); const obj = gwProfilesData.find((p) => p.id === pid); const running = obj?.status === "running"; await gwPost(running ? "/api/v1/gateway/stop" : "/api/v1/gateway/start", { profile_id: pid }, running ? "Gateway gestoppt." : "Gateway gestartet."); })(); return true; },

  /* ---- Audit A: ERP Items/Belege/Bank (Port aus static/erp_studio.js) ---- */
  saveErpItemFromDrawer: (_a, _el, view) => {
    void (async () => {
      const cid = erpCompanyId();
      const drawer = view.querySelector<HTMLElement>("#erp-item-drawer") || document.getElementById("erp-item-drawer");
      const itmId = drawer?.dataset.itemId || erpVal("drw-itm-id") || `itm-${Date.now()}`;
      const items = await erpFetchList(`/api/erp/items?company_id=${encodeURIComponent(cid)}&item_type=all`);
      const entities = await erpFetchList(`/api/erp/entities?company_id=${encodeURIComponent(cid)}`);
      const itemNo = erpNextItemNo(items, erpVal("drw-itm-no"));
      const vk = parseFloat(erpVal("drw-itm-vk") || "0");
      const ek = parseFloat(erpVal("drw-itm-ek") || "0");
      const marginEur = Number((vk - ek).toFixed(2));
      const suppId = erpVal("drw-itm-supplier") || null;
      const suppEnt = entities.find((e) => String(e.id) === suppId);
      const payload = {
        company_id: cid,
        id: itmId,
        item_no: itemNo,
        item_type: erpVal("drw-itm-type") || "service",
        ean: erpVal("drw-itm-ean"),
        title: erpVal("drw-itm-title") || "Neue Leistung",
        description: erpVal("drw-itm-desc"),
        category: erpVal("drw-itm-category") || "Consulting",
        unit: erpVal("drw-itm-unit") || "Std.",
        billing_interval: erpVal("drw-itm-interval") || "one_off",
        sales_price_net: vk,
        purchase_price_net: ek,
        margin_eur: marginEur,
        margin_pct: vk > 0 ? Number(((marginEur / vk) * 100).toFixed(1)) : 0.0,
        tax_rate_pct: parseFloat(erpVal("drw-itm-tax") || "19"),
        account_no: erpVal("drw-itm-account"),
        supplier_entity_id: suppId,
        supplier_name: suppEnt ? String(suppEnt.display_name || suppEnt.name || "") : "",
        track_inventory: erpChk("drw-itm-track-inv") ? 1 : 0,
        stock_qty: parseFloat(erpVal("drw-itm-stock") || "0"),
        min_stock_qty: parseFloat(erpVal("drw-itm-min-stock") || "5"),
        warehouse_bin: erpVal("drw-itm-bin"),
        seats_limit: erpVal("drw-itm-seats"),
        cancel_period_months: parseFloat(erpVal("drw-itm-cancel-months") || "3"),
        seniority_level: erpVal("drw-itm-seniority") || "senior",
      };
      let r: Response;
      try {
        r = await fetch("/api/erp/items", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      } catch (e) {
        toast(`Artikel konnte nicht gespeichert werden (Server nicht erreichbar).`);
        return;
      }
      if (!r.ok) { toast(`Artikel konnte nicht gespeichert werden (HTTP ${r.status}).`); return; }
      if (drawer) { drawer.classList.add("hidden"); drawer.setAttribute("aria-hidden", "true"); }
      erpRefresh();
      toast(`Artikel gespeichert: ${payload.item_no} · ${payload.title}`);
    })();
    return true;
  },
  saveCurrentErpItem: () => {
    void (async () => {
      const cid = erpCompanyId();
      const itmId = erpVal("erp-itm-id") || `itm-${Date.now()}`;
      const items = await erpFetchList(`/api/erp/items?company_id=${encodeURIComponent(cid)}&item_type=all`);
      const entities = await erpFetchList(`/api/erp/entities?company_id=${encodeURIComponent(cid)}`);
      const itemNo = erpNextItemNo(items, erpVal("erp-itm-no"));
      const vk = parseFloat(erpVal("erp-itm-vk") || "0");
      const ek = parseFloat(erpVal("erp-itm-ek") || "0");
      const marginEur = Number((vk - ek).toFixed(2));
      const suppId = erpVal("erp-itm-supplier") || null;
      const suppEnt = entities.find((e) => String(e.id) === suppId);
      const payload = {
        company_id: cid,
        id: itmId,
        item_no: itemNo,
        item_type: erpVal("erp-itm-type") || "service",
        title: erpVal("erp-itm-title") || "Neue Leistung",
        description: erpVal("erp-itm-desc"),
        category: erpVal("erp-itm-category") || "Consulting",
        unit: erpVal("erp-itm-unit") || "Std.",
        billing_interval: erpVal("erp-itm-interval") || "one_off",
        sales_price_net: vk,
        purchase_price_net: ek,
        margin_eur: marginEur,
        margin_pct: vk > 0 ? Number(((marginEur / vk) * 100).toFixed(1)) : 0.0,
        tax_rate_pct: parseFloat(erpVal("erp-itm-tax") || "19"),
        supplier_entity_id: suppId,
        supplier_name: suppEnt ? String(suppEnt.display_name || suppEnt.name || "") : "",
        track_inventory: erpChk("erp-itm-track-inv") ? 1 : 0,
        stock_qty: parseFloat(erpVal("erp-itm-stock") || "0"),
      };
      let r: Response;
      try {
        r = await fetch("/api/erp/items", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      } catch {
        toast(`Artikel konnte nicht gespeichert werden (Server nicht erreichbar).`);
        return;
      }
      if (!r.ok) { toast(`Artikel konnte nicht gespeichert werden (HTTP ${r.status}).`); return; }
      erpRefresh();
      toast(`Artikel gespeichert: ${payload.item_no} · ${payload.title}`);
    })();
    return true;
  },
  submitErpOfferDocument: () => {
    void (async () => {
      const cid = erpCompanyId();
      const docType = erpVal("erp-doc-type") || "offer";
      const entityId = erpVal("erp-doc-entity-select");
      if (!entityId) { toast("Bitte zuerst einen Kunden/Geschäftspartner auswählen."); return; }
      const items = await erpFetchList(`/api/erp/items?company_id=${encodeURIComponent(cid)}&item_type=all`);
      const lines: Array<Record<string, unknown>> = [];
      document.querySelectorAll<HTMLElement>(".erp-builder-line").forEach((row) => {
        const itemId = (row.querySelector(".erp-line-item-select") as HTMLSelectElement | null)?.value;
        const qty = parseFloat((row.querySelector(".erp-line-qty") as HTMLInputElement | null)?.value || "1");
        const itm = items.find((x) => String(x.id) === itemId);
        if (itm) lines.push({ item_id: itemId, title: String(itm.title || ""), quantity: qty });
      });
      let resp: Response;
      try {
        resp = await fetch("/api/erp/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ company_id: cid, doc_type: docType, status: docType === "invoice" ? "booked" : "sent", entity_id: entityId, notes: erpVal("erp-doc-notes"), lines }),
        });
      } catch {
        toast("Beleg konnte nicht angelegt werden — der Server war nicht erreichbar.");
        return;
      }
      if (!resp.ok) { toast(`Beleg konnte nicht angelegt werden (HTTP ${resp.status}). Es wurde nichts gebucht.`); return; }
      erpRefresh();
      toast("Beleg angelegt.");
    })();
    return true;
  },
  // openErpBankImportModal: Bestand weiter unten (DialogHost-Event) gilt.
  closeErpBankImportModal: () => {
    const m = document.getElementById("erp-bank-import-modal");
    if (m) m.classList.add("hidden");
    return true;
  },
  // handleErpBankFileSelect: Bestand weiter unten (mit Größen-Guard) gilt.
  loadErpBankTransactions: () => { void erpLoadBankTransactions(); return true; },
  submitErpBankImport: () => {
    void (async () => {
      const content = erpVal("erp-bank-raw-input").trim();
      if (!content) return;
      const sumBox = document.getElementById("erp-bank-import-summary");
      try {
        const resp = await fetch("/api/erp/bank/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ company_id: erpCompanyId(), content, format: "auto", auto_mark_paid: erpChk("erp-bank-auto-paid") }),
        });
        const res = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        if (!resp.ok) {
          if (sumBox) { sumBox.classList.remove("hidden"); sumBox.textContent = String(res.detail || `HTTP ${resp.status}`); }
          return;
        }
        if (sumBox) {
          sumBox.classList.remove("hidden");
          sumBox.textContent = `Import: ${Number(res.imported || 0)} neu (${Number(res.duplicates_skipped || 0)} Duplikate übersprungen) · OPOS-Treffer: ${Number(res.matched || 0)} · Auto-bezahlt: ${Number(res.auto_paid || 0)}`;
        }
        await erpLoadBankTransactions();
        erpRefresh();
      } catch {
        if (sumBox) { sumBox.classList.remove("hidden"); sumBox.textContent = "Import fehlgeschlagen (Server nicht erreichbar)."; }
      }
    })();
    return true;
  },

  /* ---- Audit B/C (12.12.2026): Subtab-Schalter + Settings-Ports + Lazy-Classics ---- */
  switchResearchSubTab: (args, _el, view) => {
    const tab = String(args[0] || "").replace(/['"]/g, "");
    return switchSubViews(view, "research-subtab-btn-", "research-subtab-", tab);
  },
  setDesignSubTab: (args, _el, view) => {
    const tab = String(args[0] || "").replace(/['"]/g, "");
    return switchSubViews(view, "subtab-btn-", "subtab-content-", tab);
  },
  verifyZeroEgressSettingsPosture: (args) => {
    void (async () => {
      const box = document.getElementById(String(args[0] || "sec4-ze-posture-box").replace(/['"]/g, ""));
      if (box) {
        box.classList.remove("hidden");
        box.textContent = "Prüfe Zero-Egress-Konfiguration, Docker-Worker-Netzwerk (Internal=true) & SHA-256-Hashkette...";
      }
      try {
        const res = await fetch("/api/operations/governance/zero-egress-audit");
        const data = (await res.json().catch(() => ({}))) as {
          posture?: {
            fail_closed_verified?: boolean;
            hard_block_on_local_offline?: boolean;
            zero_egress_strict?: boolean;
            docker_worker_network?: { network_name?: string; internal_no_internet_route?: boolean };
            audit_chain?: { valid?: boolean; total_records?: number; llm_dispatch_records?: number };
          };
        };
        const p = data.posture || {};
        const net = p.docker_worker_network || {};
        const chain = p.audit_chain || {};
        const ok = Boolean(p.fail_closed_verified && net.internal_no_internet_route && chain.valid);
        if (box) {
          box.className = ok
            ? "p-2.5 rounded-lg text-[10.5px] font-mono border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
            : "p-2.5 rounded-lg text-[10.5px] font-mono border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400";
          box.textContent =
            `${ok ? "✓ VERIFIZIERT" : "⚠ HINWEIS"} | ` +
            `Hard-Block: ${p.hard_block_on_local_offline ? "EIN" : "AUS"} | ` +
            `Strict: ${p.zero_egress_strict ? "EIN" : "AUS"} | ` +
            `Worker-Netz (${net.network_name || "archon-worker-zero-egress_net"}): Internal=${Boolean(net.internal_no_internet_route)} | ` +
            `SHA-256 Kette: ${chain.valid ? "INTAKT" : "FEHLER"} (${chain.total_records || 0} Blöcke, ${chain.llm_dispatch_records || 0} LLM-Dispatches)`;
        }
      } catch (e) {
        if (box) {
          box.className = "p-2.5 rounded-lg text-[10.5px] font-mono border border-rose-500/30 bg-rose-500/10 text-rose-600";
          box.textContent = `Prüffehler: ${(e as Error).message}`;
        }
      }
    })();
    return true;
  },
  loadContextCompactorSettings: () => {
    void (async () => {
      try {
        const res = await fetch("/api/settings/autonomy-modules");
        if (!res.ok) return;
        const data = (await res.json().catch(() => ({}))) as { settings?: { context_compactor?: Record<string, unknown> } };
        const cc = data.settings?.context_compactor || {};
        const setChk = (id: string, v: boolean) => { const el = document.getElementById(id) as HTMLInputElement | null; if (el) el.checked = v; };
        const setVal = (id: string, v: string) => { const el = document.getElementById(id) as HTMLInputElement | null; if (el) el.value = v; };
        if (document.getElementById("cc-cfg-enabled")) setChk("cc-cfg-enabled", cc.enabled !== false);
        if (cc.trigger_token_threshold !== undefined) setVal("cc-cfg-trigger-threshold", String(cc.trigger_token_threshold));
        if (cc.auto_compact_pct !== undefined) setVal("cc-cfg-auto-compact-pct", String(cc.auto_compact_pct));
        if (cc.keep_recent_turns !== undefined) setVal("cc-cfg-keep-recent", String(cc.keep_recent_turns));
      } catch {
        // Laden fehlgeschlagen — Felder bleiben auf Markup-Defaults (Originalverhalten)
      }
    })();
    return true;
  },
  saveContextCompactorSettings: () => {
    void (async () => {
      const statusEl = document.getElementById("cc-cfg-save-status");
      const payload = {
        context_compactor: {
          enabled: erpChk("cc-cfg-enabled"),
          trigger_token_threshold: parseInt(erpVal("cc-cfg-trigger-threshold") || "6000", 10),
          auto_compact_pct: parseFloat(erpVal("cc-cfg-auto-compact-pct") || "85"),
          keep_recent_turns: parseInt(erpVal("cc-cfg-keep-recent") || "4", 10),
        },
      };
      if (statusEl) {
        statusEl.textContent = "Speichere...";
        statusEl.className = "text-[10.5px] font-mono text-[var(--muted-foreground)]";
      }
      try {
        const res = await fetch("/api/settings/autonomy-modules", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => ({}))) as { detail?: string };
        if (!res.ok) {
          if (statusEl) {
            statusEl.textContent = "Fehler: " + (data.detail || ("HTTP " + res.status));
            statusEl.className = "text-[10.5px] font-mono text-rose-500 font-bold";
          }
          return;
        }
        if (statusEl) {
          statusEl.textContent = "Gespeichert " + new Date().toLocaleTimeString();
          statusEl.className = "text-[10.5px] font-mono text-emerald-600 dark:text-emerald-400 font-bold";
        }
      } catch {
        if (statusEl) {
          statusEl.textContent = "Netzwerkfehler";
          statusEl.className = "text-[10.5px] font-mono text-rose-500 font-bold";
        }
      }
    })();
    return true;
  },
  // Passkey-Familie (static/js/passkey_hitl.js, Lazy-Load bei erstem Aufruf — D-Kandidat)
  "window.savePasskeyHitlSettings": () => { ensureWindowFn("/static/js/passkey_hitl.js", "savePasskeyHitlSettings", []); return true; },
  savePasskeyHitlSettings: () => { ensureWindowFn("/static/js/passkey_hitl.js", "savePasskeyHitlSettings", []); return true; },
  // loadPasskeyHitlSettings: Bestand weiter unten (voller Port inkl. Event) gilt.
  "window.registerUserPasskey": () => { ensureWindowFn("/static/js/passkey_hitl.js", "registerUserPasskey", []); return true; },
  registerUserPasskey: () => { ensureWindowFn("/static/js/passkey_hitl.js", "registerUserPasskey", []); return true; },
  "window.onPasskeyScopeChange": (args, el) => { ensureWindowFn("/static/js/passkey_hitl.js", "onPasskeyScopeChange", [String(args[0] ?? (el as HTMLSelectElement | null)?.value ?? "")]); return true; },
  // onPasskeyScopeChange (plain): Bestand weiter unten (localStorage) gilt;
  // der window.*-Eintrag oben speichert zusätzlich ans Backend.
  "window.testPasskeyHitlVerification": () => { ensureWindowFn("/static/js/passkey_hitl.js", "testPasskeyHitlVerification", []); return true; },
  testPasskeyHitlVerification: () => { ensureWindowFn("/static/js/passkey_hitl.js", "testPasskeyHitlVerification", []); return true; },
  "window.deleteUserPasskey": (args) => { ensureWindowFn("/static/js/passkey_hitl.js", "deleteUserPasskey", args); return true; },
  deleteUserPasskey: (args) => { ensureWindowFn("/static/js/passkey_hitl.js", "deleteUserPasskey", args); return true; },
  // AuthManager-Familie (static/js/auth_manager.js, Lazy-Load — D-Kandidat)
  "window.authManager.handleCreateUserSubmit": (_a, el) => {
    withAuthManager((m) => m.handleCreateUserSubmit?.({ preventDefault: () => {}, target: el } as unknown));
    return true;
  },
  "window.authManager.handleToggleAuth": (args) => {
    withAuthManager((m) => m.handleToggleAuth?.(String(args[0]) === "true"));
    return true;
  },
  "window.authManager.openOwnPasswordDialog": () => { withAuthManager((m) => m.openOwnPasswordDialog?.()); return true; },
  "window.authManager.renderSettingsUsersTable": () => { withAuthManager((m) => m.renderSettingsUsersTable?.()); return true; },
  "window.authManager.openPasswordDialog": (args) => { withAuthManager((m) => m.openPasswordDialog?.(args)); return true; },
  "window.authManager.handleRoleChange": (args, el) => { withAuthManager((m) => m.handleRoleChange?.(args, el)); return true; },
  "window.authManager.handleDeleteUser": (args) => { withAuthManager((m) => m.handleDeleteUser?.(args)); return true; },

  /* ---- Audit A: Brain-Theme-Close + Privacy-Modal (Port aus static/index.html) ---- */
  closeBrainThemeStudioModal: () => {
    const m = document.getElementById("brain-theme-studio-modal");
    if (m) { m.classList.add("hidden"); m.setAttribute("aria-hidden", "true"); }
    return true;
  },
  openPrivacySettingsModal: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openPrivacySettingsModal" } }));
    void (async () => {
      const modal = document.getElementById("privacy-settings-modal");
      if (!modal) return;
      try {
        const res = await fetch("/api/llm-providers/privacy-status");
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as { config?: Record<string, unknown> };
          const cfg = data.config || {};
          const setChk = (id: string, v: boolean) => { const el = document.getElementById(id) as HTMLInputElement | null; if (el) el.checked = v; };
          const setVal = (id: string, v: string) => { const el = document.getElementById(id) as HTMLInputElement | null; if (el) el.value = v; };
          setChk("privacy-cfg-sensitive-routing", cfg.sensitive_local_routing !== false);
          setChk("privacy-cfg-zero-egress-strict", Boolean(cfg.zero_egress_strict));
          setChk("privacy-cfg-hard-block-offline", cfg.hard_block_on_local_offline !== false);
          setVal("privacy-cfg-local-url", String(cfg.local_llm_url || "http://127.0.0.1:11434/v1"));
          setVal("privacy-cfg-local-model", String(cfg.local_llm_model || "llama3.2"));
          setVal("privacy-cfg-mistral-key", String(cfg.mistral_api_key || ""));
          setVal("privacy-cfg-mistral-model", String(cfg.mistral_model || "mistral-large-latest"));
          setChk("privacy-cfg-fallback-eu", Boolean(cfg.fallback_to_eu));
          setChk("privacy-cfg-block-prefetch", cfg.block_crm_erp_prefetch_on_cloud !== false);
          if (Array.isArray(cfg.sensitive_categories)) setVal("privacy-cfg-sensitive-categories", (cfg.sensitive_categories as string[]).join(", "));
        }
      } catch {
        // Modal trotzdem zeigen (Originalverhalten)
      }
      modal.classList.remove("hidden");
      modal.removeAttribute("aria-hidden");
    })();
    return true;
  },
  // closePrivacySettingsModal: DialogHost-Alias weiter unten gilt.

  /** Legacy: static/js/agent_profiles.js — SOUL-Modus global oder pro Agent.
   *  Backend (hr.py, F23): global/HIGH_RISK ohne refresh_soul_pin → fail-closed
   *  HTTP 403 SOUL_PIN_REFRESH_REQUIRED. Flow: erst ohne Pin versuchen, bei
   *  diesem 403 Owner-Bestätigung einholen und mit refresh_soul_pin + Review-
   *  Notiz wiederholen (statt dem Nutzer nur "HTTP 403" zu zeigen). */
  switchGlobalOrAgentSoulMode: (args, _el, view) => {
    const mode = args[0] === "full" ? "full" : args[0] === "pro" ? "pro" : "compact";
    const applyGlobal = !["false", "0", "no"].includes(String(args[1] ?? "").toLowerCase());
    const agentId = applyGlobal ? null : currentProfileId(view);
    const statusEl = view.querySelector<HTMLElement>("#prof-soul-save-status") || document.getElementById("prof-soul-save-status");
    if (statusEl) statusEl.textContent = "Schalte SOUL-Modus um …";

    const markPills = () => {
      const suffix: Record<string, string> = { compact: "compact", pro: "pro", full: "full" };
      ["prof-overview-soul-btn-", "agent-chat-soul-btn-", "prof-soul-mode-btn-"].forEach((prefix) => {
        Object.entries(suffix).forEach(([m, suf]) => {
          const btn = view.querySelector<HTMLElement>(`#${prefix}${suf}`) || document.getElementById(`${prefix}${suf}`);
          if (!btn) return;
          const on = m === mode;
          btn.style.fontWeight = on ? "700" : "400";
          btn.style.opacity = on ? "1" : "0.75";
          btn.setAttribute("aria-pressed", on ? "true" : "false");
        });
      });
    };

    const attempt = async (refreshPin: boolean): Promise<boolean> => {
      const r = await fetch("/api/v1/hermes/soul-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          agent_id: agentId,
          refresh_soul_pin: refreshPin,
          guardrail_review_note: refreshPin ? "Owner-Bestätigung im Agentenkader (SOUL-Pill) nach Guardrail-Review" : "",
        }),
      });
      const d = await r.json().catch(() => ({} as Record<string, unknown>));
      if (r.ok) {
        if (typeof d.agent_markdown === "string" && d.agent_markdown) {
          const ta = view.querySelector<HTMLTextAreaElement>("#prof-soul-inline-editor") || document.getElementById("prof-soul-inline-editor") as HTMLTextAreaElement | null;
          if (ta) ta.value = d.agent_markdown;
        }
        if (statusEl) statusEl.textContent = "Synchronisiert";
        markPills();
        window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
        toast(
          applyGlobal
            ? `Alle Agenten auf SOUL-Modus '${mode}' umgeschaltet${d.updated_profiles ? ` (${d.updated_profiles} Agenten)` : ""}`
            : `Agent '${agentId}' auf SOUL-Modus '${mode}' umgeschaltet`,
        );
        return true;
      }
      const detail = (d as { detail?: { code?: string; detail?: string } }).detail;
      if (r.status === 403 && detail?.code === "SOUL_PIN_REFRESH_REQUIRED" && !refreshPin) {
        const scopeText = applyGlobal ? "global für ALLE Agenten" : `für Agent '${agentId}' (HIGH_RISK)`;
        const ok = window.confirm(
          `SOUL-Tier-Wechsel ${scopeText} auf '${mode}' ändert den SOUL-Hash und erfordert eine PIN-Aktualisierung nach Guardrail-Review.\n\nWirklich mit PIN-Refresh umschalten?`,
        );
        if (!ok) {
          if (statusEl) statusEl.textContent = "Abgebrochen (PIN-Refresh erforderlich)";
          toast("SOUL-Modus nicht geändert (PIN-Refresh abgelehnt).");
          return true;
        }
        return attempt(true);
      }
      if (statusEl) statusEl.textContent = "Fehler";
      toast(`SOUL-Modus nicht gespeichert: ${detail?.detail || `HTTP ${r.status}`}`);
      return true;
    };

    void attempt(false).catch((e) => {
      if (statusEl) statusEl.textContent = "Fehler";
      toast(`SOUL-Modus nicht gespeichert: ${(e as Error).message}`);
    });
    return true;
  },

  /** Legacy: static/js/operations_kanban.js — Task-SOUL-Modus ist reines
   *  Formularfeld + Button-Klassen, kein Backend-Call nötig. */
  setOpsTaskSoulMode: (args) => {
    const m = args[0] === "pro" || args[0] === "full" ? args[0] : "compact";
    const hidden = document.getElementById("ops-task-soul-mode") as HTMLInputElement | null;
    if (hidden) hidden.value = m;
    const styles: Record<string, string> = {
      compact: "inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold transition-all bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 cursor-pointer whitespace-nowrap",
      pro: "inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold transition-all bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 cursor-pointer whitespace-nowrap",
      full: "inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold transition-all bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 cursor-pointer whitespace-nowrap",
      inactive: "inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all cursor-pointer whitespace-nowrap",
    };
    ["compact", "pro", "full"].forEach((k) => {
      const b = document.getElementById(`ops-task-soul-btn-${k}`);
      if (b) b.className = k === m ? (styles[k] ?? styles.inactive ?? "") : (styles.inactive ?? "");
    });
    return true;
  },

  /** Legacy: Quick-Modellwahl setzt Provider+Modell im Profil. */
  setHermesQuickModel: (args) => {
    const id = args[2] || "default";
    const model = args[0];
    const provider = args[1] || "omniroute";
    if (!model) return false;
    fetch(`/api/hermes/profiles/${encodeURIComponent(id)}/model`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, model }),
    })
      .then((r) => {
        window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
        toast(r.ok ? `Modell: ${provider}/${model}` : `Modellwechsel fehlgeschlagen (${r.status})`);
      })
      .catch(() => toast("Modellwechsel: Netzwerkfehler"));
    return true;
  },

  toggleCurrentFavorite: (args) => {
    const id = args[0];
    if (!id) return false;
    fetch(`/api/hermes/profiles/${encodeURIComponent(id)}/favorite`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    })
      .then((r) => toast(r.ok ? `Favorit geändert (${r.status})` : `Favorit fehlgeschlagen (${r.status})`))
      .catch(() => toast("Favorit: Netzwerkfehler"));
    return true;
  },

  refreshMasterChatPrices: () => {
    fetch("/api/llm-providers/prices?refresh=1")
      .then(async (r) => {
        const d = await r.json();
        toast(r.ok ? `Preise aktualisiert (${Object.keys(d.prices || {}).length} Modelle)` : `Preisliste fehlgeschlagen (${r.status})`);
      })
      .catch(() => toast("Preisliste: Netzwerkfehler"));
    return true;
  },

  /** Legacy finance_controller.js: neue Rechnung per echtem POST anlegen. */
  submitNewInvoice: (_args, _el, view) => {
    const customer = (view.querySelector<HTMLInputElement>("#new-inv-customer")?.value || "").trim();
    const email = (view.querySelector<HTMLInputElement>("#new-inv-email")?.value || "").trim();
    const amount = parseFloat(view.querySelector<HTMLInputElement>("#new-inv-amount")?.value || "0") || 0;
    const days = parseInt(view.querySelector<HTMLInputElement>("#new-inv-days")?.value || "14", 10) || 14;
    if (!customer || amount <= 0) {
      toast("Bitte Kundenname und einen positiven Betrag eingeben.");
      return true;
    }
    void postJson("/api/operations/dunning/invoices", { customer_name: customer, customer_email: email, amount_net: amount, due_days: days })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        window.dispatchEvent(new CustomEvent("archon:close-dialog"));
        toast(`Rechnung für '${customer}' angelegt`);
      })
      .catch((e) => toast(`Rechnung fehlgeschlagen: ${e.message}`));
    return true;
  },

  /** Legacy wissensbibliothek.js: echter OmniRoute-Verbindungstest. */
  testOmniRouteConnection: (_args, _el, view) => {
    const gwUrl = (view.querySelector<HTMLInputElement>("#setting-gateway-url")?.value.trim() || "http://localhost:20128/v1").replace(/\/+$/, "");
    const gwKey = view.querySelector<HTMLInputElement>("#setting-gateway-key")?.value.trim() || "";
    const ledEl = document.getElementById("omniroute-status-led");
    const textEl = document.getElementById("omniroute-status-text");
    const modelListEl = document.getElementById("omniroute-model-list");
    if (!gwKey) {
      if (textEl) textEl.textContent = "KEY FEHLT";
      return true;
    }
    if (textEl) textEl.textContent = "PRÜFE...";
    fetch(`${gwUrl}/models`, { headers: { Authorization: `Bearer ${gwKey}` }, signal: AbortSignal.timeout(5000) })
      .then(async (resp) => {
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        const models = (data.data || data || []).map((m: { id?: string } | string) => typeof m === "string" ? m : m.id || m);
        if (ledEl) ledEl.className = "inline-block w-2 h-2 rounded-full bg-zinc-900 dark:bg-zinc-100";
        if (textEl) textEl.textContent = "VERBUNDEN";
        if (modelListEl) {
          modelListEl.replaceChildren(
            ...models.map((m: string) => {
              const span = document.createElement("span");
              span.className = "px-2 py-1 rounded border border-[var(--border)] text-[10px] font-mono text-[var(--foreground)] bg-[var(--card)]";
              span.textContent = String(m);
              return span;
            }),
          );
        }
      })
      .catch((err) => {
        if (textEl) textEl.textContent = `FEHLER: ${err.message}`;
      });
    return true;
  },

  /** Legacy agent_profiles.js: aktuelles Profil mit allen Editor-Feldern speichern. */
  saveCurrentProfile: (_args, _el, view) => {
    const id = currentProfileId(view);
    const name = (view.querySelector<HTMLInputElement>("#prof-edit-name")?.value || "").trim();
    const personName = (view.querySelector<HTMLInputElement>("#prof-edit-person-name")?.value || "").trim();
    if (!name && !personName) {
      toast("Bitte persönlichen Namen oder Stellenbeschreibung eingeben.");
      return true;
    }
    // Bestand laden: ohne Skills/Tools/Prompt-Fallback würde das Backend
    // Fähigkeiten leeren bzw. den Prompt nur aus SOUL.md rekonstruieren.
    void (async () => {
    let existing: Record<string, unknown> | null = null;
    try {
      const r0 = await fetch("/api/agents/profiles");
      if (r0.ok) {
        const d0 = await r0.json().catch(() => null);
        const list: Array<Record<string, unknown>> = Array.isArray(d0) ? d0 : (d0?.profiles || d0?.items || []) as Array<Record<string, unknown>>;
        existing = list.find((x) => x.id === id) || null;
      }
    } catch { /* Best-Effort: Editor-Werte genügen für neue Profile. */ }
    const promptVal = view.querySelector<HTMLTextAreaElement>("#prof-edit-prompt")?.value
      || String(existing?.prompt || existing?.system_prompt || "");
    const avatarVal = view.querySelector<HTMLInputElement>("#prof-edit-avatar")?.value
      || String(existing?.avatar || "/static/avatars/avatar_001.jpg");
    const payload = {
      id,
      old_id: id,
      name: name || personName,
      person_name: personName || name,
      category: view.querySelector<HTMLInputElement>("#prof-edit-category")?.value || String(existing?.category || "1. Strategie, Führung & Lebensplanung"),
      description: view.querySelector<HTMLInputElement>("#prof-edit-desc")?.value || String(existing?.description || ""),
      avatar: avatarVal,
      avatar_url: avatarVal,
      prompt: promptVal,
      system_prompt: promptVal,
      provider: view.querySelector<HTMLSelectElement>("#prof-edit-provider")?.value || String(existing?.provider || "openrouter"),
      model: view.querySelector<HTMLSelectElement>("#prof-edit-model")?.value || String(existing?.model || "deepseek/deepseek-v4-flash-0731"),
      reasoning_level: view.querySelector<HTMLSelectElement>("#prof-edit-reasoning")?.value || String(existing?.reasoning_level || "high"),
      callsign: (view.querySelector<HTMLInputElement>("#prof-edit-callsign")?.value || "").toLowerCase(),
      skills: Array.isArray(existing?.skills) ? existing.skills : [],
      tools: Array.isArray(existing?.tools) ? existing.tools : [],
    };
    return postJson("/api/hermes/profiles", payload)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
        if (d.status === "pending_owner_approval") {
          toast(d.message || "Warte auf Telegram-Bestätigung.");
          return;
        }
        const titleEl = view.querySelector<HTMLElement>('[id="profile-editor-title"]');
        if (titleEl) titleEl.textContent = payload.person_name;
        window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
        toast(`Profil '${payload.person_name}' gespeichert`);
      })
      .catch((e) => toast(`Profil nicht gespeichert: ${e.message}`));
    })();
    return true;
  },

  /** Legacy agent_profiles.js: Profil mit Bestätigung löschen. */
  deleteCurrentProfile: (_args, _el, view) => {
    const id = currentProfileId(view);
    if (!window.confirm(`Profil '${id}' wirklich unwiderruflich löschen?`)) return true;
    fetch(`/api/hermes/profiles/${encodeURIComponent(id)}`, { method: "DELETE" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
        if (d.status === "pending_owner_approval") {
          toast(d.message || "Warte auf Telegram-Bestätigung.");
          return;
        }
        window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
        toast(`Profil '${id}' gelöscht`);
      })
      .catch((e) => toast(`Löschen fehlgeschlagen: ${e.message}`));
    return true;
  },

  /** Legacy crm_studio.js: Kontakt anlegen (Prompt wie im Original). */
  createNewContact: () => {
    const name = window.prompt("Name des neuen Kontakts:");
    if (!name || !name.trim()) return true;
    void postJson("/api/crm/contacts", { name: name.trim(), status: "Vernetzt", rating: 1 })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
        window.dispatchEvent(new CustomEvent("archon:crm-contacts-changed"));
        toast(`Kontakt '${name.trim()}' angelegt${d.id ? ` (#${d.id})` : ""}`);
      })
      .catch((e) => toast(`Kontakt fehlgeschlagen: ${e.message}`));
    return true;
  },

  /** Legacy wissensbibliothek.js: Kerneinstellungen via /api/settings.
   *  Der Body wird korrekt in {"settings": {...}} verpackt (StrictSettingsBody). */
  saveSystemSettings: (_args, _el, view) => {
    const val = (id: string) => (view.querySelector<HTMLInputElement>(`#${id}`)?.value || "").trim();
    const checked = (id: string) => Boolean(view.querySelector<HTMLInputElement>(`#${id}`)?.checked);
    const settings = {
      gateway_url: val("setting-gateway-url") || "http://localhost:20128/v1",
      workspace_dir: val("setting-workspace-dir"),
      jev: {
        enabled: checked("setting-jev-enabled"),
        provider: val("setting-jev-provider") || "openrouter",
        base_url: val("setting-jev-url") || "https://openrouter.ai/api/v1",
        api_key: val("setting-jev-key"),
        model: val("setting-jev-model") || "typesafe/jev-latest",
        fast_path_enabled: checked("setting-jev-fastpath"),
        tool_pruning_enabled: checked("setting-jev-pruning"),
        agent_routing_enabled: checked("setting-jev-routing"),
      },
      memory: {
        enabled: checked("setting-memory-enabled") || true,
        auto_learn: checked("setting-memory-autolearn") || true,
        apply_lessons: checked("setting-memory-apply-lessons") || true,
        max_injected_lessons: parseInt(val("setting-memory-max-lessons"), 10) || 3,
        half_life_days: parseInt(val("setting-memory-halflife"), 10) || 14,
        eviction_threshold: parseFloat(val("setting-memory-threshold")) || 0.1,
        auto_evict: checked("setting-memory-auto-evict"),
        vault_path: val("setting-memory-vault") || "./obsidian_vault",
        daily_consolidation: checked("setting-memory-daily") || true,
        hours_back: parseInt(val("setting-memory-hours"), 10) || 24,
      },
      email_guard: {
        enabled: checked("setting-email-guard-enabled") || true,
        protect_email: checked("setting-guard-protect-email") || true,
        protect_telegram: checked("setting-guard-protect-telegram") || true,
        protect_crm: checked("setting-guard-protect-crm") || true,
        sensitivity: val("setting-guard-sensitivity") || "moderate",
        use_llm: false,
        model: "omniroute/free-forever",
      },
      validate: {
        enabled: checked("setting-validate-enabled") || true,
        min_score: parseInt(val("setting-validate-min-score"), 10) || 7,
        on_failure: val("setting-validate-on-failure") || "warn",
        check_hallucinations: checked("setting-validate-check-hallucination") || true,
        check_cutoff: checked("setting-validate-check-cutoff") || true,
        use_llm: checked("setting-validate-use-llm"),
        judge_model: "omniroute/free-forever",
      },
    };
    void postJson("/api/settings", { settings })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        toast("Kerneinstellungen gespeichert");
      })
      .catch((e) => toast(`Einstellungen nicht gespeichert: ${e.message}`));
    return true;
  },

  /** Legacy skill_markt.js: Boardroom-Stream starten und Live-Dialog öffnen. */
  runBoardroomDebate: (_args, _el, view) => {
    const task = (view.querySelector<HTMLTextAreaElement>("#boardroom-task")?.value || "").trim();
    if (!task) {
      toast("Bitte eine strategische Aufgabenstellung eingeben.");
      return true;
    }
    const rounds = parseInt(view.querySelector<HTMLInputElement>("#boardroom-rounds")?.value || "2", 10) || 2;
    const payload = {
      task,
      rounds,
      chairman_id: view.querySelector<HTMLSelectElement>("#boardroom-chairman-select")?.value || "orchestrator",
      chairman_provider: view.querySelector<HTMLSelectElement>("#boardroom-chair-provider-select")?.value || "openrouter",
      chairman_model: view.querySelector<HTMLSelectElement>("#boardroom-chair-model-select")?.value || null,
      framework: view.querySelector<HTMLSelectElement>("#boardroom-framework-select")?.value || "Steffi Kieffer Boardroom",
      slots: [],
      reasoning_level: view.querySelector<HTMLSelectElement>("#boardroom-reasoning-select")?.value || "profile",
    };
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openBoardroomLiveModal", args: [task] } }));
    boardroomAbort = new AbortController();
    fetch("/api/boardroom/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: boardroomAbort.signal,
    })
      .then(async (r) => {
        if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        const thread = document.getElementById("boardroom-thread");
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = dec.decode(value, { stream: true });
          if (thread && chunk.trim()) thread.textContent = `${thread.textContent || ""}${chunk}`;
        }
        toast("Boardroom-Debatte abgeschlossen");
      })
      .catch((e) => toast(`Boardroom: ${e.message}`));
    return true;
  },

  /** Legacy finance_controller.js: Dunning-Rechnungen laden und rendern. */
  loadDunningInvoices: () => {
    fetch("/api/operations/dunning/invoices")
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = await r.json();
        const rows = d.invoices || [];
        const count = document.getElementById("finance-dunning-count");
        if (count) count.textContent = String(rows.length);
        const tbody = document.getElementById("finance-dunning-tbody");
        if (tbody) {
          tbody.innerHTML = "";
          for (const inv of rows) {
            const tr = document.createElement("tr");
            for (const val of [inv.invoice_id, inv.customer_name, inv.amount_gross, inv.status, inv.due_date]) {
              const td = document.createElement("td");
              td.textContent = val == null ? "–" : String(val);
              tr.appendChild(td);
            }
            tbody.appendChild(tr);
          }
        }
        toast(`${rows.length} Rechnungen geladen`);
      })
      .catch((e) => toast(`Rechnungen nicht ladbar: ${e.message}`));
    return true;
  },

  /** Legacy finance_controller.js: Belege laden und Header-Badges setzen. */
  loadFinanceReceipts: () => {
    fetch("/api/operations/receipts?limit=100")
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = await r.json();
        const rows = d.receipts || [];
        const total = rows.reduce((acc: number, x: { amount_gross?: number }) => acc + (parseFloat(String(x.amount_gross || 0)) || 0), 0);
        const count = document.getElementById("finance-receipt-count-badge");
        const sum = document.getElementById("finance-total-amount-badge");
        if (count) count.textContent = `${rows.length} Belege`;
        if (sum) sum.textContent = `${total.toFixed(2)} EUR`;
        const tbody = document.getElementById("finance-receipts-tbody");
        if (tbody) {
          tbody.innerHTML = "";
          for (const rec of rows) {
            const tr = document.createElement("tr");
            for (const val of [rec.vendor, rec.category, rec.amount_gross, rec.issue_date, rec.status]) {
              const td = document.createElement("td");
              td.textContent = val == null ? "–" : String(val);
              tr.appendChild(td);
            }
            tbody.appendChild(tr);
          }
        }
        toast(`${rows.length} Belege geladen`);
      })
      .catch((e) => toast(`Belege nicht ladbar: ${e.message}`));
    return true;
  },

  /** Legacy crm_studio.js: Kontakte aus der API in die Tabelle laden. */
  loadContacts: () => {
    fetch("/api/crm/contacts?limit=100")
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = await r.json();
        const rows = d.items || [];
        const badge = document.getElementById("crm-kontakte-hits-badge");
        if (badge) badge.textContent = `${d.total ?? rows.length} Treffer`;
        const tbody = document.getElementById("crm-kontakte-table-body");
        if (tbody) {
          tbody.innerHTML = "";
          for (const c of rows) {
            const tr = document.createElement("tr");
            for (const val of [c.name, c.company, c.email, c.phone, c.status, c.rating]) {
              const td = document.createElement("td");
              td.textContent = val == null ? "–" : String(val);
              tr.appendChild(td);
            }
            tbody.appendChild(tr);
          }
        }
        toast(`${rows.length} Kontakte geladen`);
      })
      .catch((e) => toast(`Kontakte nicht ladbar: ${e.message}`));
    return true;
  },

  /** Legacy operations_kanban.js: die echte Daten-Ladewelle auslösen. */
  loadOperationsData: () => {
    window.dispatchEvent(new CustomEvent("archon:operations-refresh"));
    return true;
  },

  /** Legacy crm_studio.js: Drawer-Kontakt merken und echte Aktionen darauf. */
  openContactDrawer: (args) => {
    const id = String(args[0] || "");
    const drawer = document.getElementById("crm-contact-drawer");
    if (!id || !drawer) return false;
    drawer.dataset.contactId = id;
    drawer.classList.remove("hidden");
    drawer.removeAttribute("aria-hidden");
    return true;
  },

  saveContactFromDrawer: (_args, _el, view) => {
    const id = document.getElementById("crm-contact-drawer")?.dataset.contactId || "";
    if (!id) { toast("Kein Kontakt ausgewählt."); return true; }
    const payload = payloadFromDom(_el, view);
    payload.rating = parseInt(document.getElementById("crm-drawer-stars")?.dataset.rating || "0", 10);
    void postJson(`/api/crm/contacts/${encodeURIComponent(id)}`, payload)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        window.dispatchEvent(new CustomEvent("archon:crm-contacts-changed"));
        toast(`Kontakt '${payload.name || id}' gespeichert`);
      })
      .catch((e) => toast(`Kontakt nicht gespeichert: ${e.message}`));
    return true;
  },

  addDrawerNote: (_args, _el, view) => {
    const id = document.getElementById("crm-contact-drawer")?.dataset.contactId || "";
    const input = view.querySelector<HTMLInputElement>("#cd-new-note-input");
    const text = input?.value.trim() || "";
    if (!id || !text) { toast("Kein Kontakt oder leere Notiz."); return true; }
    void postJson(`/api/crm/contacts/${encodeURIComponent(id)}/messages`, { text, channel: "note", direction: "outbound", sender: "Michael Keller" })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        if (input) input.value = "";
        toast("Notiz gespeichert");
      })
      .catch((e) => toast(`Notiz fehlgeschlagen: ${e.message}`));
    return true;
  },

  deleteContactFromDrawer: () => {
    const id = document.getElementById("crm-contact-drawer")?.dataset.contactId || "";
    if (!id || !window.confirm(`Kontakt '${id}' wirklich unwiderruflich löschen?`)) return true;
    fetch(`/api/crm/contacts/${encodeURIComponent(id)}`, { method: "DELETE" })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        window.dispatchEvent(new CustomEvent("archon:close-dialog"));
        window.dispatchEvent(new CustomEvent("archon:crm-contacts-changed"));
        toast(`Kontakt '${id}' gelöscht`);
      })
      .catch((e) => toast(`Löschen fehlgeschlagen: ${e.message}`));
    return true;
  },

  exportContactGdpr: () => {
    const id = document.getElementById("crm-contact-drawer")?.dataset.contactId || "";
    if (!id) { toast("Kein Kontakt ausgewählt."); return true; }
    fetch(`/api/crm/contacts/${encodeURIComponent(id)}/gdpr-export`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json();
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = `dsgvo_export_${id}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast("DSGVO-Export gestartet");
      })
      .catch((e) => toast(`DSGVO-Export fehlgeschlagen: ${e.message}`));
    return true;
  },

  anonymizeContactGdpr: () => {
    const id = document.getElementById("crm-contact-drawer")?.dataset.contactId || "";
    if (!id || !window.confirm("Personenbezogene Daten gemäß Art. 17 DSGVO unwiderruflich anonymisieren?")) return true;
    fetch(`/api/crm/contacts/${encodeURIComponent(id)}/gdpr-anonymize`, { method: "POST" })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        window.dispatchEvent(new CustomEvent("archon:crm-contacts-changed"));
        toast("Kontakt DSGVO-konform anonymisiert");
      })
      .catch((e) => toast(`Anonymisierung fehlgeschlagen: ${e.message}`));
    return true;
  },

  setDrawerRating: (args) => {
    const n = parseInt(String(args[0] || "0"), 10) || 0;
    const stars = document.getElementById("crm-drawer-stars");
    if (stars) stars.dataset.rating = String(n);
    return true;
  },

  /** Legacy agent_profiles.js: Inline-SOUL.md und Personalakte laden/speichern. */
  loadInlineSoulMarkdown: (_args, _el, view) => {
    const id = currentProfileId(view);
    fetch(`/api/v1/hermes/soul/${encodeURIComponent(id)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = await r.json();
        const ta = view.querySelector<HTMLTextAreaElement>("#prof-soul-inline-editor");
        if (ta) ta.value = d.markdown || "";
      })
      .catch((e) => toast(`SOUL nicht ladbar: ${e.message}`));
    return true;
  },

  saveInlineSoulMarkdown: (_args, _el, view) => {
    const id = currentProfileId(view);
    const text = view.querySelector<HTMLTextAreaElement>("#prof-soul-inline-editor")?.value || "";
    void postJson(`/api/v1/hermes/soul/${encodeURIComponent(id)}`, { markdown: text })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
        toast(`SOUL.md von '${id}' gespeichert`);
      })
      .catch((e) => toast(`SOUL nicht gespeichert: ${e.message}`));
    return true;
  },

  saveInlinePersonalakteMarkdown: (_args, _el, view) => {
    const id = currentProfileId(view);
    const text = view.querySelector<HTMLTextAreaElement>("#prof-personalakte-inline-editor")?.value || "";
    void postJson(`/api/v1/hr/personalakte/${encodeURIComponent(id)}`, { markdown: text })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        toast(`Personalakte von '${id}' gespeichert`);
      })
      .catch((e) => toast(`Personalakte nicht gespeichert: ${e.message}`));
    return true;
  },

  /** Legacy finance_controller.js: Beleg-Status und Edit-Felder via PATCH. */
  approveCurrentReceipt: (_args, _el, view) => {
    void patchReceipt(view, { status: "approved" });
    return true;
  },
  rejectCurrentReceipt: (_args, _el, view) => {
    void patchReceipt(view, { status: "rejected" });
    return true;
  },
  saveCurrentReceiptEdits: (_args, _el, view) => {
    const val = (id: string) => view.querySelector<HTMLInputElement>(`#${id}`)?.value || "";
    void patchReceipt(view, {
      merchant: val("finance-edit-merchant"),
      amount_gross: parseFloat(val("finance-edit-amount")) || 0,
      tax_amount: parseFloat(val("finance-edit-tax")) || 0,
      category: val("finance-edit-category"),
      payment_method: val("finance-edit-payment"),
    });
    return true;
  },

  /** Legacy finance_controller.js: Rechnung als bezahlt markieren. */
  markCurrentInvoicePaid: (_args, _el, view) => {
    const id = view.querySelector<HTMLInputElement>("#finance-dunning-invoice-id")?.value || "";
    if (!id) { toast("Keine Rechnung ausgewählt."); return true; }
    void postJson("/api/operations/dunning/mark-paid", { invoice_id: id })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        toast(`Rechnung '${id}' als bezahlt markiert`);
      })
      .catch((e) => toast(`Markierung fehlgeschlagen: ${e.message}`));
    return true;
  },

  /** Legacy static/index.html: E-Mail-Entwurf-Freigaben (HITL). */
  submitDraftApproveAndSend: (_args, _el, view) => {
    void draftAction(view, "/approve", { approver: "Operator (HITL)" });
    return true;
  },
  submitDraftSaveEdits: (_args, _el, view) => {
    const val = (id: string) => view.querySelector<HTMLInputElement>(`#${id}`)?.value || "";
    void draftAction(view, "", {
      recipient: val("modal-draft-recipient"),
      subject: val("modal-draft-subject"),
      body_text: val("modal-draft-body"),
      updated_by: "Operator",
    }, "PUT");
    return true;
  },
  submitDraftSnooze: (args, _el, view) => {
    void draftAction(view, "/snooze", { hours: parseInt(String(args[0] || "24"), 10) || 24, snoozed_by: "Operator" });
    return true;
  },
  submitDraftRegenerate: (_args, _el, view) => {
    const feedback = view.querySelector<HTMLTextAreaElement>("#modal-draft-regen-prompt")?.value.trim() || "";
    if (!feedback) { toast("Bitte Korrektur-Instruktionen eingeben."); return true; }
    void draftAction(view, "/regenerate", { feedback, requested_by: "Operator" });
    return true;
  },
  submitDraftReject: (_args, _el, view) => {
    const reason = view.querySelector<HTMLTextAreaElement>("#modal-draft-reject-reason")?.value.trim() || "Vom Operator manuell verworfen";
    void draftAction(view, "/reject", { reason, rejected_by: "Operator" });
    return true;
  },

  stopBoardroomDebate: () => {
    if (boardroomAbort) { boardroomAbort.abort(); boardroomAbort = null; }
    const startBtn = document.getElementById("boardroom-start-btn");
    const loadingDiv = document.getElementById("boardroom-loading");
    if (startBtn) (startBtn as HTMLButtonElement).disabled = false;
    if (loadingDiv) loadingDiv.classList.add("hidden");
    toast("Boardroom-Debatte abgebrochen");
    return true;
  },

  showNotification: (args) => {
    toast(String(args[0] || "Hinweis"));
    return true;
  },

  renameCurrentAgentTabSession: (_args, _el, view) => {
    const name = window.prompt("Session umbenennen:");
    if (!name) return true;
    const fn = HANDLERS.promptRenameSession;
    if (fn) return fn([name], _el, view);
    return false;
  },

  reloadLibraryIframe: (_args, _el, view) => {
    const iframe = view.querySelector<HTMLIFrameElement>("iframe");
    if (iframe) { iframe.src = iframe.src; return true; }
    return false;
  },

  saveOperatorNotes: (args, _el, view) => {
    const id = String(args[0] || currentProfileId(view));
    const notes = view.querySelector<HTMLTextAreaElement>("#prof-operator-notes")?.value || "";
    void fetch(`/api/operations/agents/${encodeURIComponent(id)}/operator-notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes }),
    }).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      toast(`Operator-Notizen von '${id}' gespeichert`);
    }).catch((e) => toast(`Notizen nicht gespeichert: ${e.message}`));
    return true;
  },

  saveToolConfigFromModal: (args, _el, view) => {
    const id = String(args[0] || view.querySelector<HTMLInputElement>("#skill-detail-id")?.value || "").trim();
    if (!id) { toast("Kein Skill ausgewählt."); return true; }
    void postJson(`/api/hermes/skills/${encodeURIComponent(id)}`, payloadFromDom(_el, view))
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        toast(`Skill '${id}' gespeichert`);
      }).catch((e) => toast(`Skill nicht gespeichert: ${e.message}`));
    return true;
  },

  saveSkillDetailsFromModal: (args, el, view) => {
    const fn = HANDLERS.saveToolConfigFromModal;
    return fn ? fn(args, el, view) : false;
  },

  saveCurrentPluginConfig: (args, _el, view) => {
    const id = String(args[0] || view.querySelector<HTMLInputElement>("#plugin-config-id")?.value || "").trim();
    if (!id) { toast("Kein Plugin ausgewählt."); return true; }
    void postJson(`/api/guardian/plugins/${encodeURIComponent(id)}/config`, payloadFromDom(_el, view))
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        toast(`Plugin '${id}' konfiguriert`);
      }).catch((e) => toast(`Plugin nicht gespeichert: ${e.message}`));
    return true;
  },

  saveAndCloseWatchdogSettingsModal: (_args, el, view) => {
    void postJson("/api/v1/watchdog/config", payloadFromDom(el, view))
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        window.dispatchEvent(new CustomEvent("archon:close-dialog"));
        toast("Watchdog-Einstellungen gespeichert");
      })
      .catch((e) => toast(`Watchdog nicht gespeichert: ${e.message}`));
    return true;
  },

  promptAddNote: () => {
    const text = window.prompt("Notiztext:");
    if (!text || !text.trim()) return true;
    const fn = HANDLERS.addDrawerNote;
    return fn ? fn([], document.getElementById("crm-contact-drawer") || document.body, document.body) : false;
  },

  promptAddContactPerson: () => {
    const name = window.prompt("Name des neuen Kontakts:");
    const fn = HANDLERS.createNewContact;
    return name && fn ? fn([name], document.body, document.body) : true;
  },

  scheduleFollowUp: (_args, _el, view) => {
    // Wie im Classic (crm_studio.js): Datum abfragen, Feld setzen, Kontakt speichern.
    const dateStr = window.prompt("Follow-Up Termin planen (JJJJ-MM-TT):", new Date().toISOString().slice(0, 10));
    if (!dateStr) return true;
    const field = view.querySelector<HTMLInputElement>("#cd-naechster-termin") || document.getElementById("cd-naechster-termin") as HTMLInputElement | null;
    if (field) field.value = dateStr;
    const crm = (window as unknown as Record<string, unknown>).crmStudio as { saveContactFromDrawer?: () => void } | undefined;
    if (crm && typeof crm.saveContactFromDrawer === "function") {
      crm.saveContactFromDrawer();
      toast(`Follow-up für ${dateStr} eingetragen und gespeichert`);
    } else if (field) {
      toast(`Folgetermin ${dateStr} gesetzt – bitte Kontakt über „Speichern“ sichern`);
    } else {
      toast("Kein Termin-Feld in der Kontaktansicht gefunden.");
    }
    return true;
  },

  scheduleGoogleCalendar: (_args, _el, view) => {
    // Wie im Classic: Google-Kalender-TEMPLATE-URL im neuen Tab öffnen.
    const nameEl = view.querySelector<HTMLElement>("#cd-drawer-name, #drw-contact-name, [data-contact-name]");
    const contactName = nameEl?.textContent?.trim() || "";
    const titleInput = contactName ? null : window.prompt("Kalendertermin Titel:");
    if (!contactName && !titleInput) return true;
    const title = encodeURIComponent(contactName ? `Meeting mit ${contactName}` : String(titleInput));
    window.open(`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}`, "_blank", "noopener,noreferrer");
    return true;
  },

  saveMoAConfig: (_args, el, view) => {
    const cfg = payloadFromDom(el, view);
    localStorage.setItem("archon_moa_config", JSON.stringify(cfg));
    toast("MoA-Konfiguration gespeichert");
    return true;
  },

  saveOpsTaskPreset: (_args, el, view) => {
    const cfg = payloadFromDom(el, view);
    localStorage.setItem("archon_ops_task_preset", JSON.stringify(cfg));
    toast("Task-Preset gespeichert");
    return true;
  },

  saveOrgHierarchyPreset: (_args, el, view) => {
    const cfg = payloadFromDom(el, view);
    localStorage.setItem("archon_org_preset", JSON.stringify(cfg));
    toast("Organigramm-Preset gespeichert");
    return true;
  },

  saveCustomDesignPreset: (_args, el, view) => {
    const cfg = payloadFromDom(el, view);
    localStorage.setItem("archon_design_preset", JSON.stringify(cfg));
    toast("Design-Preset gespeichert");
    return true;
  },

  /** Legacy index.html / agent_profiles.js: Inhalt in den Schnell-Chat geben. */
  analyzeInboxDetailInChat: (_args, _el, view) => {
    const text = (view.querySelector<HTMLElement>("#inbox-detail-content")?.textContent || "").trim();
    if (!text) { toast("Kein Nachrichteninhalt vorhanden."); return true; }
    window.dispatchEvent(new CustomEvent("archon:inbox-to-chat", { detail: { content: text } }));
    toast("Nachricht an Chat übergeben");
    return true;
  },
  convertCurrentInboxDetailToTask: (_args, _el, view) => {
    const title = (view.querySelector<HTMLElement>("#inbox-detail-title")?.textContent || "Aufgabe aus Eingang").trim();
    const body = (view.querySelector<HTMLElement>("#inbox-detail-content")?.textContent || "").trim();
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openOpsNewTaskModal", args: [title, body] } }));
    return true;
  },
  convertModalInboxToTask: (args, el, view) => {
    const fn = HANDLERS.convertCurrentInboxDetailToTask;
    return fn ? fn(args, el, view) : false;
  },
  jumpToMasterChatWithCurrentAgent: (_args, _el, view) => {
    const id = currentProfileId(view);
    window.history.pushState(null, "", "/app/operations");
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.dispatchEvent(new CustomEvent("archon:master-chat-profile", { detail: { id } }));
    return true;
  },
  handleDiceClick: (_args, _el, view) => {
    void (async () => {
      let pool: string[] = avatarPoolCache || [];
      if (!pool.length) {
        try {
          const r = await fetch("/static/avatars/avatars_metadata.json");
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const meta = await r.json();
          pool = (Array.isArray(meta) ? meta : [])
            .map((m: unknown) => (typeof m === "string" ? m : (m as { url?: string })?.url))
            .filter((u): u is string => Boolean(u));
          if (pool.length) avatarPoolCache = pool;
        } catch { pool = []; }
      }
      if (!pool.length) {
        pool = Array.from({ length: 300 }, (_, i) => `/static/avatars/avatar_${String(i + 1).padStart(3, "0")}.jpg`);
      }
      applyAvatarUrl(view, pool[Math.floor(Math.random() * pool.length)] || "/static/avatars/avatar_001.jpg");
    })();
    return true;
  },
  resetAvatarToDefault: (_args, _el, view) => {
    const id = currentProfileId(view);
    void (async () => {
      let url = id === "default" || id === "hermes_default"
        ? "/static/avatars/hermes_default_avatar.png"
        : "/static/avatars/avatar_001.jpg";
      try {
        const r = await fetch("/api/hermes/profiles/lean");
        if (r.ok) {
          const d = await r.json().catch(() => null);
          const list: Array<Record<string, unknown>> = Array.isArray(d) ? d : (d?.profiles || []) as Array<Record<string, unknown>>;
          const prof = list.find((x) => x.id === id);
          const cand = [prof?.avatar, prof?.avatar_url].find(
            (u): u is string => typeof u === "string" && Boolean(u) && !u.includes("dicebear"),
          );
          if (cand) url = cand;
        }
      } catch { /* Fallback bleibt. */ }
      applyAvatarUrl(view, url);
    })();
    return true;
  },
  focusProfileNameInput: (_args, _el, view) => {
    view.querySelector<HTMLInputElement>('[id="prof-edit-person-name"]')?.focus();
    return true;
  },
  openAvatarLibraryModal: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openAvatarLibraryModal" } }));
    return true;
  },
  createNewProfileDraft: () => {
    // Native Umsetzung in AgentProfilesData (Editor leeren + Fokus aufs Namensfeld).
    window.dispatchEvent(new CustomEvent("archon:profile-new-draft"));
    genericTabSwitch(document.body, "overview");
    return true;
  },
  toggleCatalogCollapse: (_args, _el, view) => {
    const col = view.querySelector<HTMLElement>('[id="agent-catalog-col"]') || document.getElementById("agent-catalog-col");
    if (!col) return false;
    const collapsed = col.dataset.collapsed === "1";
    const next = !collapsed;
    col.dataset.collapsed = next ? "1" : "0";
    col.style.width = next ? "68px" : "250px";
    col.style.minWidth = next ? "68px" : "250px";
    col.style.maxWidth = next ? "68px" : "250px";
    view.querySelectorAll<HTMLElement>('[id="catalog-expanded-header"], [id="catalog-expanded-footer"]').forEach((e) => e.classList.toggle("hidden", next));
    view.querySelectorAll<HTMLElement>('[id="catalog-collapsed-header"]').forEach((e) => e.classList.toggle("hidden", !next));
    return true;
  },
  triggerAvatarFileInput: (_args, _el, view) => {
    (view.querySelector<HTMLInputElement>('[id="prof-avatar-file-input"]') || document.getElementById("prof-avatar-file-input"))?.click();
    return true;
  },
  switchAgentCadreTab: (args, _el, view) => {
    // SubStateSwitch (React) tauscht ggf. die ganze Ansicht; hier nur die
    // Pane im Basis-View synchron halten, falls kein Substate greift.
    genericTabSwitch(view, String(args?.[0] || "").replace(/['"]/g, ""));
    return true;
  },
  toggleAgentTabDictation: (_args, el) => {
    const btn = el as HTMLElement;
    const SR = (window as unknown as Record<string, unknown>).SpeechRecognition
      || (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SR) {
      toast("Spracherkennung in diesem Browser nicht verfügbar.");
      return true;
    }
    const active = btn.dataset.recording === "1";
    if (active) {
      btn.dataset.recording = "0";
      btn.style.color = "";
      return true;
    }
    try {
      const rec = new (SR as new () => { lang: string; interimResults: boolean; onresult: ((e: Event) => void) | null; onerror: ((e: Event) => void) | null; start: () => void })();
      rec.lang = "de-DE";
      rec.interimResults = false;
      rec.onresult = (e: Event) => {
        const res = e as unknown as { results: ArrayLike<ArrayLike<{ transcript: string }>> };
        const text = res.results?.[0]?.[0]?.transcript || "";
        const ta = document.querySelector<HTMLTextAreaElement>('[id="agent-tab-chat-input"]');
        if (ta && text) {
          ta.value = `${ta.value}${ta.value && !ta.value.endsWith(" ") ? " " : ""}${text}`;
          ta.dispatchEvent(new Event("input", { bubbles: true }));
        }
      };
      rec.onerror = () => { btn.dataset.recording = "0"; btn.style.color = ""; };
      rec.start();
      btn.dataset.recording = "1";
      btn.style.color = "#dc2626";
      toast("Diktat läuft … erneut klicken zum Stoppen.");
    } catch {
      toast("Spracherkennung konnte nicht gestartet werden.");
    }
    return true;
  },
  toggleAgentTabModeSwitch: (_args, el, view) => {
    const sw = (el as HTMLElement)?.id === "agent-tab-mode-flat-switch"
      ? (el as HTMLElement)
      : view.querySelector<HTMLElement>('[id="agent-tab-mode-flat-switch"]');
    if (!sw) return false;
    const next = sw.dataset.mode === "mission" ? "direct" : "mission";
    sw.dataset.mode = next;
    [...sw.children].forEach((child, i) => {
      const on = (next === "mission" && i === 1) || (next === "direct" && i === 0);
      (child as HTMLElement).style.opacity = on ? "1" : "0.55";
      (child as HTMLElement).style.fontWeight = on ? "700" : "400";
    });
    try { localStorage.setItem("archon:agent-tab-mode", next); } catch { /* ignore */ }
    return true;
  },
  captureScreenForAgentChat: () => {
    if (!navigator.mediaDevices?.getDisplayMedia) { toast("Bildschirmaufnahme nicht verfügbar."); return true; }
    void navigator.mediaDevices.getDisplayMedia({ video: true }).then((stream) => {
      toast("Bildschirmaufnahme gestartet");
      stream.getTracks().forEach((t) => t.stop());
    }).catch(() => toast("Aufnahme abgebrochen"));
    return true;
  },
  loadOpsTaskPreset: (_args, _el, view) => {
    const raw = localStorage.getItem("archon_ops_task_preset");
    if (!raw) { toast("Kein Task-Preset gespeichert."); return true; }
    const cfg = JSON.parse(raw) as Record<string, string>;
    for (const [k, v] of Object.entries(cfg)) {
      const field = view.querySelector<HTMLInputElement>(`[id*="${k}"]`);
      if (field) field.value = v;
    }
    toast("Task-Preset geladen");
    return true;
  },
  loadOrgHierarchyPreset: () => {
    const raw = localStorage.getItem("archon_org_preset");
    if (!raw) { toast("Kein Organigramm-Preset gespeichert."); return true; }
    window.dispatchEvent(new CustomEvent("archon:org-preset", { detail: JSON.parse(raw) }));
    toast("Organigramm-Preset geladen");
    return true;
  },
  submitWatchdogNewTarget: (_args, _el, view) => {
    const val = (id: string) => view.querySelector<HTMLInputElement>(`#${id}`)?.value.trim() || "";
    const target = { name: val("wd-input-name"), category: val("wd-input-category"), type: val("wd-input-type"), query_or_url: val("wd-input-query"), active: true };
    if (!target.name || !target.query_or_url) { toast("Name und Query/URL erforderlich."); return true; }
    void postJson("/api/v1/watchdog/config", { target })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); toast(`Watchdog-Ziel '${target.name}' gespeichert`); })
      .catch((e) => toast(`Ziel nicht gespeichert: ${e.message}`));
    return true;
  },

  optimizePromptWithAI: (_args, _el, view) => {
    const ta = view.querySelector<HTMLTextAreaElement>("textarea[id*='prompt'],#boardroom-task");
    const prompt = ta?.value.trim() || "";
    if (!prompt) { toast("Kein Prompt zum Optimieren."); return true; }
    void postJson("/api/help/ask", { view_id: "prompt_studio", question: `Optimiere diesen Prompt präzise und knapp:\n\n${prompt}` })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok || d.status === "error") throw new Error(d.error || `HTTP ${r.status}`);
        if (ta && d.answer) ta.value = d.answer;
        toast("Prompt optimiert");
      })
      .catch((e) => toast(`Prompt-Optimierung fehlgeschlagen: ${e.message}`));
    return true;
  },
  previewErpDocumentInStudio: (_args, _el, view) => {
    const id = view.querySelector<HTMLInputElement>("#erp-document-id")?.value || "";
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openErpDocBuilderModal", args: [id] } }));
    return true;
  },
  refreshPaperclipAndProfiles: () => {
    window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
    window.dispatchEvent(new CustomEvent("archon:paperclip-refresh"));
    toast("Profile und Paperclip aktualisiert");
    return true;
  },
  renderSettingsUsersTable: (_args, _el, view) => {
    fetch("/api/hermes/profiles")
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const users = await r.json() as { id?: string; person_name?: string; name?: string }[];
        const tbody = view.querySelector<HTMLElement>("#settings-users-table tbody") || view.querySelector<HTMLElement>("#settings-users-table");
        if (!tbody) return;
        tbody.innerHTML = "";
        for (const u of users.slice(0, 100)) {
          const tr = document.createElement("tr");
          const td = document.createElement("td");
          td.textContent = u.person_name || u.name || u.id || "?";
          tr.appendChild(td);
          tbody.appendChild(tr);
        }
      })
      .catch((e) => toast(`Benutzer nicht ladbar: ${e.message}`));
    return true;
  },
  testCadreAgentCursor: (_args, _el, view) => {
    const cursor = view.querySelector<HTMLElement>(".agent-cursor, [data-agent-cursor]");
    if (!cursor) { toast("Kein Agent-Cursor im DOM."); return true; }
    cursor.style.transition = "transform .6s ease";
    cursor.style.transform = "translate(40px, 24px)";
    window.setTimeout(() => { cursor.style.transform = ""; }, 800);
    return true;
  },

  handleFlowNodeCardClick: (args, el, view) => {
    const fn = HANDLERS.openOrgNodeDetailModal;
    return fn ? fn([args[1] || args[0] || ""], el, view) : false;
  },
  handleOpsKanbanCardClick: (args) => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openOpsDetailModal", args } }));
    return true;
  },
  setOpsKanbanViewMode: (args) => {
    const mode = String(args[0] || "board");
    const run = () => {
      const fn = (window as unknown as { setOpsKanbanViewMode?: (mode: string) => void }).setOpsKanbanViewMode;
      if (fn) { fn(mode); toast(`Kanban-Ansicht: ${mode}`); }
      else toast("Kanban-Gantt/Graph-Skript nicht geladen.");
    };
    const w = window as unknown as { setOpsKanbanViewMode?: unknown };
    if (w.setOpsKanbanViewMode) { run(); return true; }
    const s = document.createElement("script");
    s.src = "/static/js/kanban_gantt_graph.js";
    s.onload = run;
    s.onerror = () => toast("Kanban-Ansichten nicht ladbar.");
    document.body.appendChild(s);
    return true;
  },

  setOpsOrgViewMode: (args) => {
    const mode = String(args[0] || "flow") === "grid" ? "grid" : "flow";
    const flow = document.getElementById("ops-org-flow-container");
    const grid = document.getElementById("ops-org-grid-container");
    const btnFlow = document.getElementById("ops-org-mode-flow");
    const btnGrid = document.getElementById("ops-org-mode-grid");
    const activeCls = "px-3 py-1 rounded-lg font-bold transition flex items-center gap-1.5 cursor-pointer bg-[var(--card)] text-primary-custom shadow-xs border border-[var(--border)]";
    const idleCls = "px-3 py-1 rounded-lg font-medium transition flex items-center gap-1.5 cursor-pointer text-muted-custom hover:text-primary-custom";
    if (btnFlow) btnFlow.className = mode === "flow" ? activeCls : idleCls;
    if (btnGrid) btnGrid.className = mode === "grid" ? activeCls : idleCls;
    if (flow) flow.classList.toggle("hidden", mode !== "flow");
    if (grid) grid.classList.toggle("hidden", mode !== "grid");
    const w = window as unknown as {
      setOpsOrgViewMode?: (m: string) => void;
      renderOperationsOrgChart?: (d: unknown) => void;
    };
    if (typeof w.setOpsOrgViewMode === "function") {
      w.setOpsOrgViewMode(mode);
    }
    if (mode === "grid") {
      const chart = document.getElementById("ops-org-chart-container");
      if (chart && chart.children.length === 0) {
        const loadAndRender = () => {
          fetch("/api/operations/org-chart", { credentials: "include" })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
              if (d && typeof w.renderOperationsOrgChart === "function") {
                w.renderOperationsOrgChart(d);
              }
            })
            .catch(() => {});
        };
        if (typeof w.renderOperationsOrgChart === "function") {
          loadAndRender();
        } else {
          const s = document.createElement("script");
          s.src = "/static/js/operations_kanban.js";
          s.onload = loadAndRender;
          document.body.appendChild(s);
        }
      }
    }
    return true;
  },

  autoAlignOrgHierarchy: (_args, _el, view) => {
    const nodes = [...view.querySelectorAll<HTMLElement>(".ops-flow-node")];
    if (!nodes.length) return false;
    nodes.forEach((n) => {
      n.style.left = `${Math.round((parseFloat(n.style.left || "0") || 0) / 20) * 20}px`;
      n.style.top = `${Math.round((parseFloat(n.style.top || "0") || 0) / 20) * 20}px`;
    });
    toast(`${nodes.length} Knoten auf 20px-Raster ausgerichtet`);
    return true;
  },

  saveCurrentOrgHierarchy: (_args, _el, view) => {
    const nodes = [...view.querySelectorAll<HTMLElement>(".ops-flow-node")].map((n) => ({
      id: n.dataset.nodeId || n.id || "",
      x: parseFloat(n.style.left || "0") || 0,
      y: parseFloat(n.style.top || "0") || 0,
      name: (n.textContent || "").trim().slice(0, 80),
    }));
    void postJson("/api/operations/org-hierarchy", { nodes, links: [] })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        localStorage.setItem("archon_org_hierarchy", JSON.stringify({ nodes, links: [] }));
        toast("Organigramm gespeichert");
      })
      .catch((e) => toast(`Organigramm nicht gespeichert: ${e.message}`));
    return true;
  },

  openOrgNodeDetailModal: (args) => {
    const id = String(args[0] || "");
    const node = id ? document.querySelector<HTMLElement>(`.ops-flow-node[data-node-id="${CSS.escape(id)}"]`) : null;
    if (document.getElementById("ops-node-detail-modal-react")) document.getElementById("ops-node-detail-modal-react")?.remove();
    const box = document.createElement("div");
    box.id = "ops-node-detail-modal-react";
    box.className = "fixed inset-0 z-[9999] flex items-center justify-center archon-modal-layer";
    const shade = document.createElement("div");
    shade.className = "absolute inset-0 archon-modal-shade";
    shade.onclick = () => box.remove();
    const card = document.createElement("div");
    card.className = "relative w-[840px] max-w-[95vw] max-h-[90vh] bg-[var(--card)] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-[var(--border)] z-10 text-[var(--foreground)] font-sans";
    const header = document.createElement("div");
    header.className = "flex items-center justify-between px-6 py-4 border-b border-[var(--border)] bg-[var(--secondary)]";
    const left = document.createElement("div");
    left.className = "flex items-center gap-3.5 min-w-0";
    const img = document.createElement("img");
    img.src = node?.querySelector("img")?.getAttribute("src") || "/static/avatars/avatar_001.jpg";
    img.className = "w-12 h-12 rounded-xl object-cover border-2 border-[var(--border)]";
    const nameWrap = document.createElement("div");
    nameWrap.className = "min-w-0";
    const name = document.createElement("h2");
    name.className = "text-base font-bold text-primary-custom tracking-tight truncate";
    name.textContent = (node?.textContent || "").trim().split("\n").find(Boolean)?.slice(0, 60) || id || "Agent";
    const badge = document.createElement("span");
    badge.className = "px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/15 text-emerald-600 border border-emerald-500/30";
    badge.textContent = id;
    nameWrap.append(name, document.createElement("br"), badge);
    left.append(img, nameWrap);
    const close = document.createElement("button");
    close.className = "px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs font-mono hover:bg-[var(--secondary)]";
    close.textContent = "Schließen";
    close.onclick = () => box.remove();
    header.append(left, close);
    const body = document.createElement("div");
    body.className = "overflow-y-auto flex-1 p-6 space-y-5 custom-scrollbar";
    const label = document.createElement("div");
    label.className = "text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)]";
    label.textContent = "AGENTEN-EIGENSCHAFTEN & HIERARCHIE ANPASSEN";
    const detail = document.createElement("pre");
    detail.className = "whitespace-pre-wrap text-xs text-[var(--foreground)] leading-relaxed";
    detail.textContent = (node?.textContent || "").trim().slice(0, 2500) || "Keine Details vorhanden.";
    body.append(label, detail);
    const footer = document.createElement("div");
    footer.className = "flex justify-end gap-2 px-6 py-3 border-t border-[var(--border)] bg-[var(--secondary)]";
    const assign = document.createElement("button");
    assign.className = "px-3 py-1.5 rounded-lg bg-[#d42a2b] text-white text-xs font-bold hover:opacity-90";
    assign.textContent = "Aufgabe zuweisen";
    assign.onclick = () => {
      box.remove();
      window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openOpsNewTaskModal", args: ["todo", id] } }));
    };
    footer.append(assign);
    card.append(header, body, footer);
    box.append(shade, card);
    document.body.appendChild(box);
    return true;
  },

  /** Favorit umschalten — echter Endpunkt, im Original
   *  POST /api/hermes/profiles/{id}/favorite (agent_profiles.js:300). */
  toggleProfileFavorite: (args) => {
    const id = args[0];
    if (!id) return false;
    fetch(`/api/hermes/profiles/${encodeURIComponent(id)}/favorite`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    })
      .then((r) => toast(r.ok ? `Favorit geändert (${r.status})` : `Favorit fehlgeschlagen (${r.status})`))
      .catch(() => toast("Favorit: Netzwerkfehler"));
    return true;
  },

  /** Bulk-Aktionen im Kanban über die echte Bulk-API
   *  (POST /api/operations/kanban/bulk mit {action, task_ids, payload}).
   *  Auswahl = angehakten Task-Checkboxen der Ansicht. */
  executeBulkMove: (args, _el, view) => {
    const status = String(args?.[0] || "todo").replace(/['"]/g, "");
    postKanbanBulk(view, "move", { status }, `Aufgaben nach '${status}' verschoben`);
    return true;
  },
  executeBulkAssign: (_args, el, view) => {
    const fromMenu = (el as HTMLElement)?.dataset?.assignee || (el as HTMLElement)?.textContent?.trim().split(/\s+/)[0] || "";
    postKanbanBulk(view, "assign", { assignee: fromMenu }, `Aufgaben zugewiesen: ${fromMenu}`);
    return true;
  },
  executeBulkDelete: (_args, _el, view) => {
    postKanbanBulk(view, "delete", {}, "Ausgewählte Aufgaben archiviert");
    return true;
  },
  executeBulkTag: (args, _el, view) => {
    const mode = String(args?.[0] || "add").replace(/['"]/g, "");
    const tagInput = view.querySelector<HTMLInputElement>("#ops-bulk-tag-input") || (document.getElementById("ops-bulk-tag-input") as HTMLInputElement | null);
    const tag = (tagInput?.value || "").trim();
    if (mode === "add" && !tag) {
      toast("Bitte zuerst einen Tag eingeben.");
      tagInput?.focus();
      return true;
    }
    postKanbanBulk(view, "tag", { tag, tag_mode: mode }, mode === "remove" ? `Tag '${tag}' entfernt` : `Tag '${tag}' hinzugefügt`);
    return true;
  },
  toggleOpsBulkMoveMenu: () => { toggleBulkMenu("ops-bulk-move-menu"); return true; },
  toggleOpsBulkAssignMenu: () => { toggleBulkMenu("ops-bulk-assign-menu"); return true; },
  toggleOpsBulkTagMenu: () => { toggleBulkMenu("ops-bulk-tag-menu"); return true; },
  clearOpsKanbanSelection: (_args, _el, view) => {
    view.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked').forEach((cb) => { cb.checked = false; });
    document.getElementById("ops-kanban-bulk-toolbar")?.classList.add("hidden");
    const count = document.getElementById("ops-kanban-bulk-count");
    if (count) count.textContent = "0 markiert";
    return true;
  },
  dismissOpsUndoToast: () => {
    document.getElementById("ops-kanban-undo-toast")?.classList.add("hidden");
    return true;
  },
  triggerOpsBulkUndo: () => {
    const box = document.getElementById("ops-kanban-undo-toast");
    const token = box?.dataset.undoToken || "";
    if (!token) {
      toast("Kein Undo-Token vorhanden (Aktion abgelaufen?).");
      return true;
    }
    void postJson("/api/operations/kanban/bulk/undo", { undo_token: token })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        box?.classList.add("hidden");
        if (box) box.dataset.undoToken = "";
        window.dispatchEvent(new CustomEvent("archon:operations-refresh"));
        toast("Bulk-Aktion rückgängig gemacht");
      })
      .catch((e) => toast(`Undo fehlgeschlagen: ${(e as Error).message}`));
    return true;
  },
  undoLastOrgLayout: () => {
    window.dispatchEvent(new CustomEvent("archon:org-layout-undo"));
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "operations", section: "org" } }));
    toast("Letzte Layout-Änderung wird zurückgesetzt");
    return true;
  },
  setItemsTypeFilter: (args, _el, view) => {
    const btn = view.querySelector<HTMLElement>(`#items-subtab-btn-${args[0]}`);
    btn?.click();
    return !!btn;
  },
  /** Untermenüs im System Control Center: die Panels liegen alle im DOM
   *  (#settings-tab-<key>), das Original blendet sie per display um. */
  setSettingsTab: (args) => {
    // Anführungszeichen können aus dem Markup mitkommen (&#x27;…&#x27;)
    const key = (args[0] || "").replace(/['"]/g, "").trim();
    if (!key) return false;
    const modal = document.getElementById("system-settings-modal");
    if (!modal) return false;
    modal.querySelectorAll<HTMLElement>('[id^="settings-tab-"]').forEach((el) => {
      const an = el.id === `settings-tab-${key}`;
      // "block" statt "": das Markup bringt teils eine hidden-Klasse mit,
      // die ein leeres style.display nicht überschreibt.
      el.style.setProperty("display", an ? "block" : "none", "important");
      if (an) el.removeAttribute("hidden");
    });
    modal.querySelectorAll<HTMLElement>('[data-legacy-click^="setSettingsTab"]').forEach((btn) => {
      const active = (btn.getAttribute("data-legacy-click") || "").includes(`'${key}'`);
      btn.style.background = active ? "var(--accent)" : "";
      btn.style.color = active ? "#ffffff" : "";
      btn.style.fontWeight = active ? "700" : "400";
      btn.style.borderColor = active ? "var(--accent)" : "var(--border)";
    });
    return true;
  },

  /** Filter in der Profilliste (aktiv / Favoriten / alle). */
  setProfileTabFilter: (args) => {
    const key = (args[0] || "").replace(/['"]/g, "").trim() || "all";
    window.dispatchEvent(new CustomEvent("archon-profile-filter", { detail: key }));
    document.querySelectorAll<HTMLElement>('[id^="tab-filter-"]').forEach((b) => {
      const an = b.id === `tab-filter-${key}`;
      b.style.background = an ? "var(--accent)" : "";
      b.style.color = an ? "#ffffff" : "";
    });
    return true;
  },

  setLogStreamContainer: (args, _el, view) => {
    const btn = view.querySelector<HTMLElement>(`#logside-btn-${args[0]}`);
    btn?.click();
    return !!btn;
  },

  /**
   * Untertabs in Rechnungswesen: alle Panels stehen im DOM
   * (#finance-view-<key>), das Original blendet sie um. Der generische
   * Klick-Fallback findet hier kein Ziel und bliebe wirkungslos.
   */
  setFinanceSubTab: (args, _el, view) => {
    const tab = String(args[0] || "").replace(/['"]/g, "");
    const w = window as unknown as { setFinanceSubTab?: (t: string) => void };
    if (typeof w.setFinanceSubTab === "function") {
      w.setFinanceSubTab(tab);
      return true;
    }
    return switchSubViews(view, "finance-subtab-btn-", "finance-view-", tab);
  },

  setApprovalsSubTab: (args, _el, view) => {
    const tab = String(args[0] || "").replace(/['"]/g, "");
    const w = window as unknown as { setApprovalsSubTab?: (t: string) => void };
    if (typeof w.setApprovalsSubTab === "function") {
      w.setApprovalsSubTab(tab);
      return true;
    }
    // Audit A: Classic-Funktion fehlt in /app — native Panel-Umschaltung
    // (Muster wie setGuardianSubTab). Compliance-Panel fehlt im Markup
    // (Backlog) — switchSubViews meldet dann ehrlich false.
    return switchSubViews(view, "approvals-subtab-btn-", "approvals-tab-", tab);
  },

  /** Dasselbe für Token Guard (#guard-subview-<key>). */
  setGuardianSubTab: (args, _el, view) => {
    const tab = String(args[0] || "").replace(/['"]/g, "");
    const w = window as unknown as { setGuardianSubTab?: (t: string) => void };
    if (typeof w.setGuardianSubTab === "function") {
      w.setGuardianSubTab(tab);
      return true;
    }
    return switchSubViews(view, "guard-subtab-btn-", "guard-subview-", tab);
  },

  /* ---- Core & Add-on UI-Filter, Settings, Modals & Formulare ---- */
  toggleClearBtn: (args, el) => {
    const id = String(args[0] || el.id || "").replace(/['"]/g, "");
    const inp = (id ? document.getElementById(id) : el) as HTMLInputElement | null;
    const btn = id ? document.getElementById(`${id}-clear`) : null;
    if (btn && inp) btn.classList.toggle("hidden", !(inp.value || "").trim());
    return true;
  },

  filterInboxItems: (_args, el) => {
    const q = ((el as HTMLInputElement)?.value || (document.getElementById("inbox-search-input") as HTMLInputElement | null)?.value || "").trim().toLowerCase();
    ["inbox-list-webhook", "inbox-list-intern", "inbox-list-email", "inbox-list-messenger"].forEach((cid) =>
      filterDomChildren(document.getElementById(cid), q),
    );
    return true;
  },
  filterDraftsTable: (args, el) => {
    const q = String(args[0] || (el as HTMLInputElement)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("inbox-drafts-tbody") || document.getElementById("inbox-drafts-table"), q, "tr");
    return true;
  },

  filterShowroomTree: (_args, el) => {
    const q = ((el as HTMLInputElement)?.value || (document.getElementById("showroom-tree-search") as HTMLInputElement | null)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("showroom-tree-container"), q);
    return true;
  },
  openCurrentIframeNewTab: () => {
    const fr = (document.getElementById("showroom-html-iframe") || document.getElementById("showroom-preview-iframe")) as HTMLIFrameElement | null;
    if (fr?.src && fr.src !== "about:blank") {
      window.open(fr.src, "_blank", "noopener,noreferrer");
      return true;
    }
    toast("Keine aktive Vorschau-URL");
    return true;
  },

  filterLibraryTable: (_args, el) => {
    const q = ((el as HTMLInputElement)?.value || (document.getElementById("library-search-input-sub") as HTMLInputElement | null)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("library-books-table-body-sub") || document.getElementById("library-books-table-body"), q, "tr");
    return true;
  },
  filterVaultTree: (_args, el) => {
    const q = ((el as HTMLInputElement)?.value || (document.getElementById("vault-tree-search") as HTMLInputElement | null)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("vault-tree-container"), q);
    return true;
  },
  onLibraryCategorySelectChange: (args, el) => {
    const val = String(args[0] || (el as HTMLSelectElement)?.value || "");
    const custom = document.getElementById("library-custom-category-input");
    if (custom) custom.classList.toggle("hidden", val !== "custom");
    return true;
  },
  onLibraryFileInputChange: (_args, el) => {
    const files = (el as HTMLInputElement)?.files;
    const lbl = document.getElementById("library-selected-files-label");
    if (lbl && files) lbl.textContent = files.length ? `${files.length} Datei(en) gewählt` : "";
    return true;
  },

  handleAuditSearchInput: (_args, el) => {
    const q = ((el as HTMLInputElement)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("audit-log-tbody") || document.getElementById("log-stream-lines"), q);
    return true;
  },
  onLogContainersSearchInput: (_args, el) => {
    const q = ((el as HTMLInputElement)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("log-containers-list") || document.getElementById("log-stream-container-select"), q);
    return true;
  },
  onLogProfilesSearchInput: (_args, el) => {
    const q = ((el as HTMLInputElement)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("log-profiles-list"), q);
    return true;
  },
  onLogStreamFilterChange: (_args, el) => {
    const val = (el as HTMLInputElement | HTMLSelectElement)?.value || "";
    window.dispatchEvent(new CustomEvent("archon:log-filter", { detail: { value: val, id: el.id } }));
    return true;
  },
  toggleLogStreamAutoScroll: (_args, el) => {
    const out = document.getElementById("log-stream-output") || document.getElementById("log-stream-lines");
    if (out) out.dataset.autoscroll = (el as HTMLInputElement).checked ? "1" : "0";
    return true;
  },

  handleCreateUserSubmit: () => {
    const u = (document.getElementById("new-user-username") as HTMLInputElement | null)?.value?.trim() || "";
    const p = (document.getElementById("new-user-password") as HTMLInputElement | null)?.value || "";
    const role = (document.getElementById("new-user-role") as HTMLSelectElement | null)?.value || "operator";
    const name = (document.getElementById("new-user-display-name") as HTMLInputElement | null)?.value?.trim() || u;
    if (!u || !p) { toast("Benutzername und Passwort erforderlich"); return true; }
    void fetch("/api/auth/users", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: u, password: p, role, display_name: name }),
    }).then(async (r) => {
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.detail || `HTTP ${r.status}`); }
      toast(`Benutzer '${u}' angelegt`);
      window.dispatchEvent(new CustomEvent("archon:close-dialog"));
    }).catch((e) => toast(`Benutzer anlegen fehlgeschlagen: ${e.message}`));
    return true;
  },
  handleToggleAuth: (_args, el) => {
    const enabled = (el as HTMLInputElement).checked;
    void postSettingsPatch("/api/auth/toggle", { enabled }, enabled ? "Auth aktiviert" : "Auth deaktiviert");
    return true;
  },
  openOwnPasswordDialog: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openOwnPasswordDialog" } }));
    return true;
  },
  onMemoryToggleChanged: (_args, el) => {
    void postSettingsPatch("/api/settings", { [el.id || "memory_enabled"]: (el as HTMLInputElement).checked }, "Memory-Einstellung gespeichert");
    return true;
  },
  onEmailGuardToggleChanged: (_args, el) => {
    void postSettingsPatch("/api/settings", { [el.id || "email_guard_enabled"]: (el as HTMLInputElement).checked }, "E-Mail-Guard aktualisiert");
    return true;
  },
  onValidateToggleChanged: (_args, el) => {
    void postSettingsPatch("/api/settings", { [el.id || "validate_enabled"]: (el as HTMLInputElement).checked }, "Validierung aktualisiert");
    return true;
  },
  onJevToggleChanged: (_args, el) => {
    void postSettingsPatch("/api/settings", { [el.id || "jev_enabled"]: (el as HTMLInputElement).checked }, "JEV aktualisiert");
    return true;
  },
  onJevProviderChanged: (_args, el) => {
    void postSettingsPatch("/api/settings", { jev_provider: (el as HTMLSelectElement).value }, "JEV-Provider aktualisiert");
    return true;
  },
  loadFrameworkIntoSettingsEditor: (_args, el) => {
    const val = (el as HTMLSelectElement).value;
    if (val) window.dispatchEvent(new CustomEvent("archon:framework-selected", { detail: { id: val } }));
    return true;
  },
  loadRoleIntoEditor: (_args, el) => {
    const val = (el as HTMLSelectElement).value;
    if (val) window.dispatchEvent(new CustomEvent("archon:role-selected", { detail: { id: val } }));
    return true;
  },
  onCorporateCrmEntitySelected: (_args, el) => {
    const val = (el as HTMLSelectElement).value;
    window.dispatchEvent(new CustomEvent("archon:corporate-entity", { detail: { id: val } }));
    return true;
  },
  liveApplyCustomCSS: (_args, el) => {
    applyLiveCssText((el as HTMLTextAreaElement).value || "");
    return true;
  },
  onCustomizerFieldInput: (_args, el) => {
    const key = el.dataset.cssVar || el.id;
    const val = (el as HTMLInputElement).value;
    if (key && val) {
      document.documentElement.style.setProperty(key.startsWith("--") ? key : `--${key}`, val);
    }
    return true;
  },
  handleCrmLogoUpload: (_args, el, view) => {
    const f = (el as HTMLInputElement)?.files?.[0];
    if (!f) return true;
    if (!f.type.startsWith("image/")) {
      toast("Bitte eine Bilddatei als Logo auswählen.");
      return true;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || "");
      if (!url) return;
      view.querySelectorAll<HTMLImageElement>('img[id*="logo" i], [data-crm-logo-preview]').forEach((img) => { img.src = url; });
      (el as HTMLInputElement).dataset.logoName = f.name;
      try { localStorage.setItem("archon:crm-logo-name", f.name); } catch { /* ignore */ }
      toast(`Logo '${f.name}' übernommen`);
    };
    reader.onerror = () => toast("Logo-Datei konnte nicht gelesen werden.");
    reader.readAsDataURL(f);
    return true;
  },
  openPersonalakteModal: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openPersonalakteModal" } }));
    return true;
  },

  filterPromptTemplates: (args, el) => {
    const q = String(args[0] || (el as HTMLInputElement)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("prompt-templates-grid") || document.getElementById("prompt-template-list"), q);
    return true;
  },
  searchPromptTemplates: (_args, el) => {
    const q = ((el as HTMLInputElement)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("prompt-templates-grid") || document.getElementById("prompt-template-list"), q);
    return true;
  },
  updateLivePromptPreview: (_args, el) => {
    const out = document.getElementById("prompt-live-preview");
    if (out) out.textContent = (el as HTMLTextAreaElement | HTMLInputElement).value || "";
    return true;
  },
  filterSurePrompts: (args, el) => {
    const q = String(args[0] || (el as HTMLInputElement)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("sureprompts-grid") || document.getElementById("sureprompts-list"), q);
    return true;
  },
  searchSurePrompts: (_args, el) => {
    const q = ((el as HTMLInputElement)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("sureprompts-grid") || document.getElementById("sureprompts-list"), q);
    return true;
  },
  updateSurePromptLivePreview: (_args, el) => {
    const out = document.getElementById("sp-live-preview");
    if (out) out.textContent = (el as HTMLTextAreaElement | HTMLInputElement).value || "";
    return true;
  },
  handleSpFileSelect: (_args, el) => {
    const f = (el as HTMLInputElement)?.files?.[0];
    if (!f) return true;
    void (async () => {
      try {
        if (f.size > 512 * 1024) {
          toast(`Prompt-Datei '${f.name}' ist zu groß (max. 512 KB).`);
          return;
        }
        const text = await f.text();
        const preview = document.getElementById("sp-live-preview");
        if (preview) preview.textContent = text;
        const area = document.querySelector<HTMLTextAreaElement>("#sp-prompt-input, #sureprompt-input, textarea[id*='sp-']");
        if (area) area.value = text;
        toast(`Prompt-Datei '${f.name}' geladen (${text.split(/\r?\n/).length} Zeilen)`);
      } catch (e) {
        toast(`Prompt-Datei nicht lesbar: ${(e as Error).message}`);
      }
    })();
    return true;
  },
  submitAdhocSecurityChatMessage: () => {
    const inp = document.getElementById("adhoc-security-chat-input") as HTMLInputElement | HTMLTextAreaElement | null;
    const msg = (inp?.value || "").trim();
    if (!msg) return true;
    if (inp) inp.value = "";
    const out = document.getElementById("adhoc-security-chat-messages");
    if (out) {
      const p = document.createElement("div");
      p.className = "p-2 rounded-lg bg-[var(--secondary)] text-xs font-mono mb-2";
      p.textContent = `> ${msg}`;
      out.appendChild(p);
    }
    void fetch("/api/chat", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: msg, agent_id: "security_auditor" }),
    }).then((r) => {
      if (!r.ok) toast(`Security-Chat HTTP ${r.status}`);
    }).catch(() => toast("Security-Chat Netzwerkfehler"));
    return true;
  },

  setBoardroomTab: (args, _el, view) => {
    const tab = String(args?.[0] || "").replace(/['"]/g, "");
    if (genericTabSwitch(view, tab)) return true;
    let switched = false;
    view.querySelectorAll<HTMLElement>("[id]").forEach((p) => {
      if (/(pane|view|content|panel)/i.test(p.id) && p.id.toLowerCase().includes(tab.toLowerCase())) {
        p.classList.remove("hidden");
        p.style.display = "";
        switched = true;
      } else if (/(pane|view|content|panel)/i.test(p.id) && /boardroom/i.test(p.id)) {
        p.classList.add("hidden");
      }
    });
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "ai-mastermind", section: tab } }));
    return switched;
  },
  copyBoardroomTranscript: (_args, _el, view) => {
    const scope = view || document.body;
    const text = scope.querySelector<HTMLElement>("#boardroom-thread, #boardroom-messages, #boardroom-transcript, #br-detail-content")?.textContent || "";
    void copyTextReliable(text, "Boardroom-Transkript kopiert");
    return true;
  },
  downloadBoardroomTranscript: (_args, _el, view) => {
    const scope = view || document.body;
    const text = (scope.querySelector<HTMLElement>("#boardroom-thread, #boardroom-messages, #boardroom-transcript, #br-detail-content")?.textContent || "").trim();
    if (!text) {
      toast("Kein Transkript zum Exportieren vorhanden.");
      return true;
    }
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "boardroom-transkript.md";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast("Transkript exportiert");
    return true;
  },
  toggleBoardroomDictation: (_args, el, view) => {
    const btn = el as HTMLElement;
    const SR = (window as unknown as Record<string, unknown>).SpeechRecognition
      || (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SR) {
      toast("Spracherkennung in diesem Browser nicht verfügbar.");
      return true;
    }
    if (btn.dataset.recording === "1") {
      btn.dataset.recording = "0";
      btn.style.color = "";
      return true;
    }
    try {
      const rec = new (SR as new () => { lang: string; interimResults: boolean; onresult: ((e: Event) => void) | null; onerror: ((e: Event) => void) | null; start: () => void })();
      rec.lang = "de-DE";
      rec.interimResults = false;
      rec.onresult = (e: Event) => {
        const res = e as unknown as { results: ArrayLike<ArrayLike<{ transcript: string }>> };
        const text = res.results?.[0]?.[0]?.transcript || "";
        const ta = view.querySelector<HTMLTextAreaElement>("#boardroom-input, #boardroom-chat-input, textarea[id*='boardroom']")
          || view.querySelector<HTMLTextAreaElement>("textarea");
        if (ta && text) {
          ta.value = `${ta.value}${ta.value && !ta.value.endsWith(" ") ? " " : ""}${text}`;
          ta.dispatchEvent(new Event("input", { bubbles: true }));
        }
      };
      rec.onerror = () => { btn.dataset.recording = "0"; btn.style.color = ""; };
      rec.start();
      btn.dataset.recording = "1";
      btn.style.color = "#dc2626";
      toast("Boardroom-Diktat läuft … erneut klicken zum Stoppen.");
    } catch {
      toast("Spracherkennung konnte nicht gestartet werden.");
    }
    return true;
  },
  filterBoardroomHistory: (_args, el) => {
    const q = ((el as HTMLInputElement)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("boardroom-history-list"), q);
    return true;
  },
  onBoardroomFrameworkChange: (_args, el) => {
    const val = (el as HTMLSelectElement)?.value || "";
    const badge = document.getElementById("boardroom-framework-badge");
    if (badge) badge.textContent = val;
    return true;
  },
  toggleMoAOptions: (_args, el) => {
    const box = document.getElementById("boardroom-moa-options");
    if (box) box.classList.toggle("hidden", !(el as HTMLInputElement).checked);
    return true;
  },
  handleBoardroomFileSelected: (_args, el, view) => {
    const files = (el as HTMLInputElement)?.files;
    if (!files?.length) return true;
    const names = [...files].map((f) => f.name);
    (el as HTMLInputElement).dataset.attachmentNames = names.join(", ");
    const composer = view.querySelector<HTMLTextAreaElement>("textarea[id*='boardroom'][id*='input'], #boardroom-input, #boardroom-chat-input")
      || view.querySelector<HTMLTextAreaElement>("textarea");
    if (composer) {
      const marks = names.map((n) => `[Anhang: ${n}]`).join(" ");
      composer.value = `${composer.value}${composer.value && !composer.value.endsWith(" ") ? " " : ""}${marks} `;
      composer.dispatchEvent(new Event("input", { bubbles: true }));
    }
    toast(`${names.length} Anhang(e) für Boardroom übernommen: ${names.slice(0, 3).join(", ")}`);
    return true;
  },
  openLiveTabFromModal: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openBoardroomLiveDialogModal" } }));
    return true;
  },
  openMoAConfigModal: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openBoardroomMoaModal" } }));
    return true;
  },
  openTranscriptFromDetailModal: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openBoardroomDetailModal" } }));
    return true;
  },

  setGuardianTimeframe: (args, _el, view) => {
    const tf = String(args?.[0] || "all").replace(/['"]/g, "");
    view.querySelectorAll<HTMLElement>('[id^="guard-tf-btn-"]').forEach((b) => {
      const on = b.id === `guard-tf-btn-${tf}`;
      b.style.background = on ? "var(--card)" : "transparent";
      b.style.color = on ? "var(--foreground)" : "";
      b.style.boxShadow = on ? "0 1px 2px rgba(0,0,0,.08)" : "";
    });
    view.dataset.guardianTimeframe = tf;
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "guardian", section: tf } }));
    return true;
  },
  filterGuardianProfiles: (_args, el, view) => {
    const q = ((el as HTMLInputElement)?.value || "").trim().toLowerCase();
    const target = view.querySelector<HTMLElement>("#guard-profiles-list, #guard-profiles-table-body, #guard-profile-list")
      || document.getElementById("guard-sessions-table-body");
    if (target) filterDomChildren(target, q, target.id === "guard-sessions-table-body" ? "tr" : undefined);
    return true;
  },
  sortGuardianSessions: (args, _el, view) => {
    const key = String(args?.[0] || "total_tokens").replace(/['"]/g, "");
    const colIndex: Record<string, number> = {
      session_id: 0, profile: 1, model: 2, calls: 3, input_tokens: 4, output_tokens: 5,
      cache_tokens: 6, total_tokens: 7, cost: 8, last_seen_ts: 9,
    };
    const idx = colIndex[key] ?? 7;
    const tbody = view.querySelector<HTMLElement>("#guard-sessions-table-body") || document.getElementById("guard-sessions-table-body");
    if (!tbody) return false;
    const dir = tbody.dataset.sortDir === "asc" ? "desc" : "asc";
    tbody.dataset.sortDir = dir;
    tbody.dataset.sortKey = key;
    const numeric = ["calls", "input_tokens", "output_tokens", "cache_tokens", "total_tokens", "cost"].includes(key);
    const rows = [...tbody.querySelectorAll<HTMLElement>("tr")];
    rows.sort((a, b) => {
      const av = a.children[idx]?.textContent?.trim() || "";
      const bv = b.children[idx]?.textContent?.trim() || "";
      const cmp = numeric
        ? (parseFloat(av.replace(/[^0-9.\-]/g, "")) || 0) - (parseFloat(bv.replace(/[^0-9.\-]/g, "")) || 0)
        : av.localeCompare(bv, "de");
      return dir === "asc" ? cmp : -cmp;
    });
    rows.forEach((r) => tbody.appendChild(r));
    return true;
  },
  selectResearchProfile: (args, _el, view) => {
    const mode = String(args?.[0] || "deep").replace(/['"]/g, "");
    view.querySelectorAll<HTMLElement>(".research-prof-btn, [id^='prof-btn-']").forEach((b) => {
      const on = b.id === `prof-btn-${mode}`;
      b.style.borderColor = on ? "var(--foreground)" : "";
      b.style.background = on ? "var(--secondary)" : "";
    });
    view.dataset.researchProfile = mode;
    const stat = view.querySelector<HTMLElement>("#research-stat-profile");
    if (stat) stat.textContent = mode;
    try { localStorage.setItem("archon:research-profile", mode); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent("archon:research-profile", { detail: { profile: mode } }));
    return true;
  },
  copyDossierMarkdown: (_args, _el, view) => {
    const scope = view || document.body;
    const textEl = scope.querySelector<HTMLElement>("#dossier-text-view, #dossier-content-area, #research-dossier-markdown");
    const area = textEl instanceof HTMLTextAreaElement ? textEl.value : textEl?.textContent || "";
    void copyTextReliable(area, "Dossier-Markdown kopiert");
    return true;
  },
  sendDossierToBoardroom: (_args, _el, view) => {
    const scope = view || document.body;
    const textEl = scope.querySelector<HTMLElement>("#dossier-text-view, #dossier-content-area");
    const text = (textEl?.textContent || "").trim();
    if (!text) {
      toast("Kein Dossier vorhanden, das übergeben werden könnte.");
      return true;
    }
    try { localStorage.setItem("archon:boardroom-dossier", text); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent("archon:dossier-to-boardroom", { detail: { text } }));
    window.history.pushState(null, "", "/app/ai-mastermind");
    window.dispatchEvent(new PopStateEvent("popstate"));
    toast("Dossier als Entscheidungsvorlage an den Boardroom übergeben");
    return true;
  },
  filterResearchSourcesPool: (args, _el, view) => {
    const cat = String(args?.[0] || "all").replace(/['"]/g, "");
    view.querySelectorAll<HTMLElement>('[id^="rf-cat-"]').forEach((b) => {
      const on = b.id === `rf-cat-${cat}` || (cat === "all" && b.id === "rf-cat-all");
      b.style.background = on ? "" : "transparent";
      b.style.color = on ? "" : "";
      b.classList.toggle("bg-zinc-900", on);
      b.classList.toggle("text-white", on);
    });
    const grid = view.querySelector<HTMLElement>("#research-curated-sources-grid") || document.getElementById("research-curated-sources-grid");
    if (grid) {
      filterDomChildren(grid, cat === "all" ? "" : cat.toLowerCase());
      const badge = document.getElementById("research-sources-count-badge");
      if (badge) {
        const visible = [...grid.children].filter((c) => (c as HTMLElement).style.display !== "none").length;
        badge.textContent = `${visible} Verifizierte Quellen`;
      }
    }
    return true;
  },
  filterGuardianSessions: (_args, el) => {
    const q = ((el as HTMLInputElement)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("guard-sessions-table-body"), q, "tr");
    return true;
  },

  renderFinanceReceipts: () => {
    // Fallback-Renderer, falls finance_controller.js (Classic) nicht geladen ist.
    // Ist das Classic-Skript da, hat invokeWindowLegacyExpr bereits gerendert.
    void (async () => {
      if (!financeReceiptsCache) {
        try {
          const r = await fetch("/api/operations/receipts?limit=100");
          if (r.ok) {
            const d = await r.json().catch(() => null);
            financeReceiptsCache = Array.isArray(d) ? d : (d?.receipts || d?.items || []) as Array<Record<string, unknown>>;
          }
        } catch { /* Render unten zeigt leere Liste. */ }
      }
      renderFinanceReceiptsFallback();
    })();
    return true;
  },
  renderDunningInvoices: () => {
    void (async () => {
      if (!dunningInvoicesCache) {
        try {
          const r = await fetch("/api/operations/dunning/invoices");
          if (r.ok) {
            const d = await r.json().catch(() => null);
            dunningInvoicesCache = Array.isArray(d) ? d : (d?.invoices || d?.items || []) as Array<Record<string, unknown>>;
          }
        } catch { /* Render unten zeigt leere Liste. */ }
      }
      renderDunningFallback();
    })();
    return true;
  },
  renderOperationsProjects: () => {
    window.dispatchEvent(new CustomEvent("archon:operations-refresh"));
    return true;
  },
  onOpsKanbanFilterChange: () => {
    window.dispatchEvent(new CustomEvent("archon:operations-refresh"));
    return true;
  },
  handleOpsTaskFileSelected: (_args, el, view) => {
    const files = (el as HTMLInputElement)?.files;
    if (!files?.length) return true;
    const names = [...files].map((f) => f.name);
    (el as HTMLInputElement).dataset.attachmentNames = names.join(", ");
    const desc = view.querySelector<HTMLTextAreaElement>("#ops-task-desc, #ops-task-description, textarea[id*='task-desc']")
      || document.querySelector<HTMLTextAreaElement>("#ops-task-desc, #ops-task-description");
    if (desc) {
      const marks = names.map((n) => `[Anhang: ${n}]`).join("\n");
      desc.value = `${desc.value}${desc.value && !desc.value.endsWith("\n") ? "\n" : ""}${marks}`;
    }
    toast(`${names.length} Task-Datei(en) angehängt: ${names.slice(0, 3).join(", ")}`);
    return true;
  },
  onOpsTaskTeamChange: (_args, _el, view) => { persistOpsTaskDraft(view); return true; },
  updateSubstituteAgent: (_args, el) => {
    const val = (el as HTMLSelectElement)?.value || "";
    void postSettingsPatch("/api/settings", { substitute_agent: val }, "Vertretung aktualisiert");
    return true;
  },

  onProfileNameInputChange: (_args, el) => {
    const t = document.getElementById("profile-editor-role");
    if (t) t.textContent = (el as HTMLInputElement).value || "Spezial-Agent Rolle";
    return true;
  },
  onProfilePersonNameInputChange: (_args, el) => {
    const t = document.getElementById("profile-editor-title");
    if (t) t.textContent = (el as HTMLInputElement).value || "Neuer Spezialist";
    return true;
  },
  onMarketplaceSourceSelectChange: () => {
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "agent-profiles", section: "marketplace" } }));
    return true;
  },
  onMarketplaceTemplateSelectChange: (_args, el) => {
    const sel = el as HTMLSelectElement;
    if (sel) sel.dataset.selectedTemplate = sel.value || "";
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "agent-profiles", section: "marketplace" } }));
    return true;
  },
  onSkillMarketItemSelectChange: (_args, el) => {
    const sel = el as HTMLSelectElement;
    if (sel) sel.dataset.selectedSkill = sel.value || "";
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "agent-profiles", section: "skills-marketplace" } }));
    return true;
  },
  onSkillMarketSourceSelectChange: () => {
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "agent-profiles", section: "skills-marketplace" } }));
    return true;
  },

  toggleCategoryVisibility: (args, el) => {
    updateGalaxyVar(`galaxy-cat-${String(args[0] || el.id)}-visible`, (el as HTMLInputElement).checked ? "1" : "0");
    return true;
  },
  updateCategoryColor: (args, el) => {
    updateGalaxyVar(`galaxy-cat-${String(args[0] || el.id)}-color`, (el as HTMLInputElement).value);
    return true;
  },
  updateCategorySize: (args, el) => {
    updateGalaxyVar(`galaxy-cat-${String(args[0] || el.id)}-size`, (el as HTMLInputElement).value);
    return true;
  },
  updateGalaxySetting: (args, el) => {
    const val = (el as HTMLInputElement).type === "checkbox" ? String((el as HTMLInputElement).checked) : (el as HTMLInputElement).value;
    updateGalaxyVar(String(args[0] || el.id || "setting"), val);
    return true;
  },
  updateGalaxyTextColor: (_args, el) => {
    updateGalaxyVar("galaxy-text-color", (el as HTMLInputElement).value);
    return true;
  },
  updateGalaxyTooltipBg: (_args, el) => {
    updateGalaxyVar("galaxy-tooltip-bg", (el as HTMLInputElement).value);
    return true;
  },
  applyGalaxyPreset: (args) => {
    const preset = String(args[0] || "deep_space").replace(/['"]/g, "");
    const presets: Record<string, Record<string, string>> = {
      deep_space: { "galaxy-bg": "#020617", "galaxy-text-color": "#e2e8f0", "galaxy-tooltip-bg": "#0f172a" },
      cyberpunk: { "galaxy-bg": "#090212", "galaxy-text-color": "#f472b6", "galaxy-tooltip-bg": "#1e0b2b" },
      matrix: { "galaxy-bg": "#010b03", "galaxy-text-color": "#4ade80", "galaxy-tooltip-bg": "#052e16" },
      solar: { "galaxy-bg": "#140c02", "galaxy-text-color": "#fbbf24", "galaxy-tooltip-bg": "#291a04" },
      obsidian: { "galaxy-bg": "#0a0a0a", "galaxy-text-color": "#cbd5e1", "galaxy-tooltip-bg": "#171717" },
      crimson: { "galaxy-bg": "#140305", "galaxy-text-color": "#fca5a5", "galaxy-tooltip-bg": "#2b080d" },
    };
    const cfg = presets[preset] ?? presets.deep_space!;
    Object.entries(cfg).forEach(([k, v]) => updateGalaxyVar(k, v));
    toast(`Galaxy-Preset '${preset}' angewendet`);
    return true;
  },
  resetGalaxyDefaults: () => {
    ["galaxy-bg", "galaxy-text-color", "galaxy-tooltip-bg"].forEach((k) =>
      document.documentElement.style.removeProperty(`--${k}`),
    );
    toast("Galaxy-Standardwerte wiederhergestellt");
    return true;
  },
  setBrainStudioTab: (args) => {
    const tab = String(args[0] || "galaxy").replace(/['"]/g, "");
    const gPanel = document.getElementById("brain-studio-panel-galaxy");
    const qPanel = document.getElementById("brain-studio-panel-quartz");
    if (gPanel) gPanel.classList.toggle("hidden", tab !== "galaxy");
    if (qPanel) qPanel.classList.toggle("hidden", tab !== "quartz");
    const gBtn = document.getElementById("btn-studio-tab-galaxy");
    const qBtn = document.getElementById("btn-studio-tab-quartz");
    if (gBtn) gBtn.classList.toggle("border-cyan-500", tab === "galaxy");
    if (qBtn) qBtn.classList.toggle("border-cyan-500", tab === "quartz");
    return true;
  },
  applyQuartzPreset: (args) => {
    const preset = String(args[0] || "light").replace(/['"]/g, "");
    const theme = preset === "light" || preset === "sepia" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.dataset.quartzPreset = preset;
    localStorage.setItem("archon_quartz_preset", preset);
    toast(`Quartz-Preset '${preset}' aktiviert`);
    return true;
  },
  saveQuartzThemeConfig: () => {
    const preset = document.documentElement.dataset.quartzPreset || "light";
    void postSettingsPatch("/api/settings", { ui_theme_preset: preset }, "Theme-Konfiguration gespeichert");
    return true;
  },

  /* ---- Showroom, Inbox, Vault, Log-Stream, Watchdog, Gateway & Profile Ergänzungen ---- */
  filterShowroomCategory: (args, _el, view) => {
    const cat = String(args[0] || "all").replace(/['"]/g, "");
    view.querySelectorAll<HTMLElement>(".showroom-header-tile").forEach((btn) => {
      const match = (btn.getAttribute("data-legacy-click") || "").includes(`'${cat}'`);
      btn.classList.toggle("active-cadre-tab", match);
      btn.classList.toggle("opacity-100", match);
      btn.classList.toggle("opacity-80", !match);
    });
    filterDomChildren(document.getElementById("showroom-tree-container"), cat === "all" ? "" : cat);
    return true;
  },
  loadShowroomView: () => {
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "showroom" } }));
    return true;
  },
  copyCurrentFileContent: () => {
    const txt = document.getElementById("showroom-code-content")?.textContent || document.getElementById("showroom-md-content")?.textContent || "";
    if (txt) void copyTextReliable(txt, "Dateiinhalt kopiert");
    return true;
  },
  copyCurrentHtmlContent: () => {
    const txt = document.getElementById("showroom-html-source")?.textContent || "";
    if (txt) void copyTextReliable(txt, "HTML kopiert");
    return true;
  },
  copyHtmlForWord: () => {
    const el = document.getElementById("showroom-md-rendered") || document.getElementById("showroom-html-preview");
    const txt = el?.textContent || "";
    if (txt) void copyTextReliable(txt, "Inhalt für Word kopiert");
    return true;
  },
  downloadCurrentShowroomFile: () => {
    const name = document.getElementById("showroom-active-filename")?.textContent?.trim();
    if (name) window.open(`/api/showroom/download?path=${encodeURIComponent(name)}`, "_blank", "noopener,noreferrer");
    return true;
  },
  downloadHtmlFile: () => {
    const html = document.getElementById("showroom-html-source")?.textContent || "<!doctype html><html><body></body></html>";
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "showroom-export.html";
    a.click();
    URL.revokeObjectURL(a.href);
    return true;
  },
  deleteCurrentShowroomFile: () => {
    const name = document.getElementById("showroom-active-filename")?.textContent?.trim();
    if (!name) return true;
    void fetch("/api/views/showroom/file/delete", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: name }),
    })
      .then((r) => toast(r.ok ? "Datei in Papierkorb verschoben" : `Löschen fehlgeschlagen (HTTP ${r.status})`))
      .catch(() => toast("Löschen fehlgeschlagen (Netzwerkfehler)"));
    return true;
  },
  restoreCurrentShowroomFile: () => {
    const name = document.getElementById("showroom-active-filename")?.textContent?.trim();
    if (!name) return true;
    void fetch("/api/views/showroom/file/restore", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: name }),
    })
      .then((r) => toast(r.ok ? "Datei wiederhergestellt" : `Wiederherstellen fehlgeschlagen (HTTP ${r.status})`))
      .catch(() => toast("Wiederherstellen fehlgeschlagen (Netzwerkfehler)"));
    return true;
  },
  purgeCurrentShowroomFile: () => {
    const name = document.getElementById("showroom-active-filename")?.textContent?.trim();
    if (!name) return true;
    void fetch("/api/views/showroom/file/purge", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: name }),
    })
      .then((r) => toast(r.ok ? "Datei endgültig gelöscht" : `Endgültiges Löschen fehlgeschlagen (HTTP ${r.status})`))
      .catch(() => toast("Endgültiges Löschen fehlgeschlagen (Netzwerkfehler)"));
    return true;
  },
  runShowroomCodeSandbox: (_args, _el, view) => {
    const code = (view.querySelector<HTMLElement>("#showroom-code-content") || document.getElementById("showroom-code-content"))?.textContent || "";
    if (!code.trim()) {
      toast("Kein Code im Editor – bitte zuerst eine Datei öffnen.");
      return true;
    }
    const filename = (view.querySelector<HTMLElement>("#showroom-active-filename")?.textContent || "").trim();
    const ext = filename.split(".").pop()?.toLowerCase() || "";
    const language = ext === "js" || ext === "ts" ? "javascript" : ext === "sh" || ext === "bash" ? "bash" : "python";
    const out = view.querySelector<HTMLElement>("#showroom-sandbox-output") || document.getElementById("showroom-sandbox-output");
    if (out) out.textContent = "Sandbox läuft …";
    void postJson("/api/views/showroom/run-code", { code, language, filepath: filename || undefined })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
        const stdout = String(d.stdout || d.output || "");
        const stderr = String(d.stderr || d.error || "");
        const exit = d.exit_code ?? d.returncode;
        if (out) out.textContent = `${stdout}${stderr ? `\n[stderr]\n${stderr}` : ""}${exit !== undefined ? `\n[exit ${exit}]` : ""}`.trim() || "(keine Ausgabe)";
        toast(typeof exit === "number" && exit !== 0 ? `Sandbox beendet mit Exit ${exit}` : "Sandbox-Lauf abgeschlossen");
      })
      .catch((e) => {
        if (out) out.textContent = `Fehler: ${(e as Error).message}`;
        toast(`Sandbox-Lauf fehlgeschlagen: ${(e as Error).message}`);
      });
    return true;
  },
  setShowroomMarkdownMode: (args) => {
    const mode = String(args[0] || "rendered").replace(/['"]/g, "");
    document.getElementById("showroom-md-rendered")?.classList.toggle("hidden", mode !== "rendered");
    document.getElementById("showroom-code-content")?.classList.toggle("hidden", mode === "rendered");
    return true;
  },

  loadEmailDrafts: () => {
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "inbox" } }));
    return true;
  },
  triggerManualEmailSync: () => {
    void fetch("/api/inbox/sync", { method: "POST", credentials: "same-origin" })
      .then((r) => toast(r.ok ? "E-Mail-Sync gestartet" : `E-Mail-Sync fehlgeschlagen (HTTP ${r.status})`))
      .catch(() => toast("E-Mail-Sync fehlgeschlagen (Netzwerkfehler)"));
    return true;
  },
  setInboxCategoryFilter: (args) => {
    const cat = String(args[0] || "all").replace(/['"]/g, "");
    ["inbox-list-webhook", "inbox-list-intern", "inbox-list-email", "inbox-list-messenger"].forEach((id) => {
      const box = document.getElementById(id);
      if (box) box.classList.toggle("hidden", cat !== "all" && !id.endsWith(cat));
    });
    return true;
  },
  setInboxQuickFilter: (args) => {
    const q = String(args[0] || "").replace(/['"]/g, "");
    ["inbox-list-webhook", "inbox-list-intern", "inbox-list-email", "inbox-list-messenger"].forEach((id) =>
      filterDomChildren(document.getElementById(id), q === "all" ? "" : q),
    );
    return true;
  },
  toggleInboxColorFilter: (args) => {
    const color = String(args[0] || "").replace(/['"]/g, "");
    ["inbox-list-webhook", "inbox-list-intern", "inbox-list-email", "inbox-list-messenger"].forEach((id) =>
      filterDomChildren(document.getElementById(id), color),
    );
    return true;
  },
  toggleInboxCatalogCollapse: () => {
    document.getElementById("inbox-catalog-sidebar")?.classList.toggle("hidden");
    return true;
  },
  setInboxDetailBodyMode: (args) => {
    const mode = String(args[0] || "text").replace(/['"]/g, "");
    document.getElementById("inbox-detail-body-text")?.classList.toggle("hidden", mode !== "text");
    document.getElementById("inbox-detail-body-html")?.classList.toggle("hidden", mode === "text");
    return true;
  },
  setInboxModalViewMode: (args) => {
    const mode = String(args[0] || "text").replace(/['"]/g, "");
    document.getElementById("inbox-modal-body-text")?.classList.toggle("hidden", mode !== "text");
    document.getElementById("inbox-modal-body-html")?.classList.toggle("hidden", mode === "text");
    return true;
  },
  copyInboxDetailText: () => {
    const txt = document.getElementById("inbox-detail-body-text")?.textContent || "";
    if (txt) void copyTextReliable(txt, "Nachrichtentext kopiert");
    return true;
  },
  toggleCurrentInboxDetailPin: (_args, el, view) => {
    toggleInboxPin(el, view);
    return true;
  },
  toggleModalInboxPin: (_args, el, view) => {
    toggleInboxPin(el, view);
    return true;
  },
  toggleCurrentSenderTrust: (_args, el, view) => {
    const scope = el.closest<HTMLElement>('[id^="inbox-"], [role="dialog"]') || view;
    const senderEl = scope.querySelector<HTMLElement>("[data-sender], [data-sender-email], [data-sender-name]");
    const sender = senderEl?.dataset.sender || senderEl?.dataset.senderEmail || senderEl?.dataset.senderName || scope.querySelector<HTMLElement>("[id*='sender']")?.textContent?.trim() || "";
    if (!sender) {
      toast("Kein Absender in der Detailansicht gefunden.");
      return true;
    }
    let trusted: string[] = [];
    try { trusted = JSON.parse(localStorage.getItem("archon:inbox-trusted-senders") || "[]") as string[]; } catch { trusted = []; }
    const on = !trusted.includes(sender);
    trusted = on ? [...trusted, sender] : trusted.filter((s) => s !== sender);
    try { localStorage.setItem("archon:inbox-trusted-senders", JSON.stringify(trusted)); } catch { /* ignore */ }
    scope.dataset.senderTrusted = on ? "1" : "0";
    window.dispatchEvent(new CustomEvent("archon:inbox-sender-trust", { detail: { sender, trusted: on } }));
    toast(on ? `Absender ${sender} als vertrauenswürdig markiert` : `Vertrauen für ${sender} entfernt`);
    return true;
  },
  toggleDraftRegenBox: () => {
    document.getElementById("draft-regen-box")?.classList.toggle("hidden");
    return true;
  },
  toggleDraftRejectBox: () => {
    document.getElementById("draft-reject-box")?.classList.toggle("hidden");
    return true;
  },
  toggleDraftSnoozeBox: () => {
    document.getElementById("draft-snooze-box")?.classList.toggle("hidden");
    return true;
  },

  setLibraryCategoryFilter: (args, _el, view) => {
    const cat = String(args?.[0] || "all").replace(/['"]/g, "");
    const grid = view.querySelector<HTMLElement>("#library-books-grid, #library-grid, #wd-findings-list") || document.getElementById("library-books-grid");
    if (grid) {
      [...grid.children].forEach((child) => {
        const el = child as HTMLElement;
        const c = el.dataset.category || el.dataset.cat || "";
        const on = cat === "all" || !c || c === cat || (el.textContent || "").toLowerCase().includes(cat.toLowerCase());
        el.style.display = on ? "" : "none";
      });
    }
    view.dataset.libraryCategory = cat;
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "library", section: cat } }));
    return true;
  },
  switchLibrarySubTab: (args, _el, view) => {
    const tab = String(args?.[0] || "").replace(/['"]/g, "");
    if (genericTabSwitch(view, tab)) return true;
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "library", section: tab } }));
    return true;
  },
  clearLibrarySelectedFiles: (_args, _el, view) => {
    let cleared = 0;
    view.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked').forEach((cb) => { cb.checked = false; cleared += 1; });
    view.dataset.selectedFiles = "";
    toast(cleared ? `${cleared} Auswahl(en) aufgehoben` : "Keine Auswahl vorhanden.");
    return true;
  },
  switchCommChannel: (args, _el, view) => {
    const channel = String(args?.[0] || "all").replace(/['"]/g, "");
    const box = view.querySelector<HTMLElement>("#log-stream-output, #log-stream-console") || document.getElementById("log-stream-output");
    if (box) {
      box.dataset.commChannel = channel;
      [...box.children].forEach((child) => {
        const el = child as HTMLElement;
        const c = el.dataset.channel || el.dataset.commChannel || "";
        const on = channel === "all" || !c || c === channel || (el.textContent || "").toLowerCase().includes(channel.toLowerCase());
        el.style.display = on ? "" : "none";
      });
    }
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "log-stream", section: `comm-${channel}` } }));
    return true;
  },
  loadVaultTree: () => {
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "library" } }));
    return true;
  },
  clearVaultSearch: () => {
    const inp = document.getElementById("vault-tree-search") as HTMLInputElement | null;
    if (inp) inp.value = "";
    filterDomChildren(document.getElementById("vault-tree-container"), "");
    return true;
  },
  expandAllVaultNodes: () => {
    document.querySelectorAll<HTMLDetailsElement>("#vault-tree-container details").forEach((d) => {
      d.open = true;
    });
    return true;
  },
  collapseAllVaultNodes: () => {
    document.querySelectorAll<HTMLDetailsElement>("#vault-tree-container details").forEach((d) => {
      d.open = false;
    });
    return true;
  },
  closeArchonFilePreview: () => {
    window.dispatchEvent(new CustomEvent("archon:close-dialog"));
    return true;
  },

  clearLogStreamConsole: () => {
    const out = document.getElementById("log-stream-output") || document.getElementById("log-stream-console");
    if (out) out.textContent = "";
    return true;
  },
  downloadLogStreamLogs: () => {
    const txt = document.getElementById("log-stream-output")?.textContent || document.getElementById("log-stream-console")?.textContent || "";
    const blob = new Blob([txt], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "archon-logs.txt";
    a.click();
    URL.revokeObjectURL(a.href);
    return true;
  },
  toggleLogStreamPause: () => {
    const el = document.getElementById("log-stream-output") || document.getElementById("log-stream-console");
    if (el) el.dataset.paused = el.dataset.paused === "1" ? "0" : "1";
    return true;
  },
  setLogStreamLevel: (args) => {
    const lvl = String(args[0] || "ALL").replace(/['"]/g, "");
    filterDomChildren(document.getElementById("log-stream-output") || document.getElementById("log-stream-console"), lvl === "ALL" ? "" : lvl);
    return true;
  },
  setLogStreamProfile: (args) => {
    const p = String(args[0] || "").replace(/['"]/g, "");
    filterDomChildren(document.getElementById("log-stream-output") || document.getElementById("log-stream-console"), p);
    return true;
  },
  setLogStreamSourceMode: (args, _el, view) => {
    const mode = String(args?.[0] || "containers").replace(/['"]/g, "");
    view.querySelectorAll<HTMLElement>('[id^="log-subtab-btn-"]').forEach((b) => {
      const on = b.id === `log-subtab-btn-${mode}`;
      b.classList.toggle("active-cadre-tab", on);
      b.classList.toggle("opacity-100", on);
      b.classList.toggle("opacity-80", !on);
    });
    (document.getElementById("log-stream-output") || document.getElementById("log-stream-console"))?.setAttribute("data-source-mode", mode);
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "log-stream", section: mode } }));
    return true;
  },
  loadAuditLogEntries: () => {
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "logs" } }));
    return true;
  },
  setAuditCategoryFilter: (args) => {
    const cat = String(args[0] || "").replace(/['"]/g, "");
    filterDomChildren(document.getElementById("audit-log-tbody"), cat === "all" ? "" : cat, "tr");
    return true;
  },
  toggleAuditExportMenu: () => {
    document.getElementById("audit-export-menu")?.classList.toggle("hidden");
    return true;
  },
  downloadAuditComplianceExport: (args) => {
    const fmt = String(args[0] || "json").replace(/['"]/g, "");
    window.open(`/api/audit/export?format=${encodeURIComponent(fmt)}`, "_blank", "noopener,noreferrer");
    return true;
  },
  verifyAuditLogChain: () => {
    void fetch("/api/audit/verify", { credentials: "same-origin" })
      .then(async (r) => {
        if (!r.ok) { toast(`Audit-Chain-Prüfung fehlgeschlagen (HTTP ${r.status})`); return; }
        const d = (await r.json()) as { valid?: boolean };
        toast(d?.valid ? "Audit-Hash-Chain integer" : "Audit-Chain-Prüfung abgeschlossen");
      })
      .catch(() => toast("Audit-Chain-Prüfung fehlgeschlagen (Netzwerkfehler)"));
    return true;
  },
  copyAuditModalHash: () => {
    const txt = document.getElementById("audit-modal-hash")?.textContent || "";
    if (txt) void copyTextReliable(txt, "Hash kopiert");
    return true;
  },
  copyAuditModalPayload: () => {
    const txt = document.getElementById("audit-modal-payload")?.textContent || "";
    if (txt) void copyTextReliable(txt, "Payload kopiert");
    return true;
  },

  acknowledgeWatchdogAlarm: () => {
    void fetch("/api/watchdog/acknowledge", { method: "POST", credentials: "same-origin" })
      .then((r) => toast(r.ok ? "Watchdog-Alarm quittiert" : `Quittieren fehlgeschlagen (HTTP ${r.status})`))
      .catch(() => toast("Quittieren fehlgeschlagen (Netzwerkfehler)"));
    return true;
  },
  triggerTestWatchdogAlarm: () => {
    void fetch("/api/watchdog/test-alarm", { method: "POST", credentials: "same-origin" })
      .then((r) => toast(r.ok ? "Test-Alarm ausgelöst" : `Test-Alarm fehlgeschlagen (HTTP ${r.status})`))
      .catch(() => toast("Test-Alarm fehlgeschlagen (Netzwerkfehler)"));
    return true;
  },
  openAdhocSecurityChat: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "adhocsecuritychat" } }));
    return true;
  },
  clearAdhocSecurityChat: () => {
    const log = document.getElementById("adhoc-sec-chat-messages");
    if (log) log.textContent = "";
    return true;
  },
  exportAdhocSecurityChatMarkdown: () => {
    const txt = document.getElementById("adhoc-sec-chat-messages")?.textContent || "";
    const blob = new Blob([txt], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "security-chat.md";
    a.click();
    URL.revokeObjectURL(a.href);
    return true;
  },

  loadConcurrencySettings: () => {
    void fetch("/api/operations/governance/concurrency", { credentials: "same-origin" }).catch(() => {});
    return true;
  },
  saveConcurrencySettings: () => {
    const maxConc = Number((document.getElementById("guard-max-concurrent") as HTMLInputElement | null)?.value || 4);
    void fetch("/api/operations/governance/concurrency", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ max_concurrent_tasks: maxConc }),
    })
      .then((r) => toast(r.ok ? "Concurrency-Einstellungen gespeichert" : `Speichern fehlgeschlagen (HTTP ${r.status})`))
      .catch(() => toast("Speichern fehlgeschlagen (Netzwerkfehler)"));
    return true;
  },

  // (Gateway-Handler oben bei Audit A mit Render/Widget zusammengeführt.)

  copyInlinePersonalakteMarkdown: () => {
    const txt = document.getElementById("inline-personalakte-content")?.textContent || "";
    if (txt) void copyTextReliable(txt, "Personalakte kopiert");
    return true;
  },
  copyInlineSoulMarkdown: () => {
    const txt = document.getElementById("inline-soul-content")?.textContent || "";
    if (txt) void copyTextReliable(txt, "SOUL.md kopiert");
    return true;
  },
  addToolToProfileById: (args, _el, view) => { patchProfileTools(view, String(args?.[0] || "").replace(/['"]/g, ""), true); return true; },
  removeToolFromProfile: (args, _el, view) => { patchProfileTools(view, String(args?.[0] || "").replace(/['"]/g, ""), false); return true; },
  createNewAgentChatSession: (_args, _el, view) => {
    const messages = view.querySelector<HTMLElement>("#agent-tab-chat-messages") || document.getElementById("agent-tab-chat-messages");
    if (messages) messages.textContent = "";
    const sel = view.querySelector<HTMLSelectElement>("#agent-chat-session-select");
    if (sel) sel.selectedIndex = 0;
    const input = view.querySelector<HTMLTextAreaElement>("#agent-tab-chat-input");
    if (input) { input.value = ""; input.focus(); }
    toast("Neue Sitzung – sie wird mit der ersten Nachricht erstellt.");
    return true;
  },
  toggleInlinePersonalakteView: (args, _el, view) => {
    const mode = String(args?.[0] || "dossier").replace(/['"]/g, "");
    const dossier = view.querySelector<HTMLElement>('[id*="personalakte"][id*="dossier"], #inline-personalakte-content');
    const raw = view.querySelector<HTMLElement>('[id*="personalakte"][id*="raw"], #inline-personalakte-raw');
    if (dossier && raw) {
      dossier.classList.toggle("hidden", mode !== "dossier");
      raw.classList.toggle("hidden", mode !== "raw");
    }
    const btnD = view.querySelector<HTMLElement>("#btn-pa-inline-dossier");
    const btnR = view.querySelector<HTMLElement>("#btn-pa-inline-raw");
    if (btnD) btnD.style.background = mode === "dossier" ? "var(--card)" : "transparent";
    if (btnR) btnR.style.background = mode === "raw" ? "var(--card)" : "transparent";
    view.dataset.personalakteView = mode;
    return true;
  },
  switchMarketplaceTab: (args, _el, view) => {
    const tab = String(args?.[0] || "talent").replace(/['"]/g, "");
    const talentBtn = view.querySelector<HTMLElement>("#tab-market-talent");
    const skillBtn = view.querySelector<HTMLElement>("#tab-market-skill");
    if (talentBtn) { talentBtn.style.background = tab === "talent" ? "var(--card)" : "transparent"; talentBtn.style.fontWeight = tab === "talent" ? "700" : "500"; }
    if (skillBtn) { skillBtn.style.background = tab === "skill" ? "var(--card)" : "transparent"; skillBtn.style.fontWeight = tab === "skill" ? "700" : "500"; }
    const talentPane = view.querySelector<HTMLElement>("#agent-marketplace-grid")?.closest<HTMLElement>("[id]")?.parentElement || view.querySelector<HTMLElement>("#marketplace-templates-list");
    const skillPane = view.querySelector<HTMLElement>("#skill-marketplace-grid, #skill-marketplace-list");
    if (talentPane && skillPane) {
      talentPane.classList.toggle("hidden", tab !== "talent");
      skillPane.classList.toggle("hidden", tab !== "skill");
    }
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "agent-profiles", section: tab === "skill" ? "skills-marketplace" : "marketplace" } }));
    return true;
  },
  toggleBotScreenAgentAuthorization: (_args, el, view) => {
    const btn = el as HTMLElement;
    const on = btn.dataset.authorized !== "1";
    btn.dataset.authorized = on ? "1" : "0";
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.style.background = on ? "#166534" : "";
    btn.style.color = on ? "#fff" : "";
    try { localStorage.setItem("archon:botscreen-agent-auth", on ? "1" : "0"); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent("archon:botscreen-auth", { detail: { authorized: on } }));
    toast(on ? "BotScreen-Agentensteuerung autorisiert" : "BotScreen-Agentensteuerung gesperrt");
    void view;
    return true;
  },
  toggleCadreBotScreenA11y: (_args, el) => {
    const btn = el as HTMLElement;
    const on = btn.dataset.a11yPruning !== "1";
    btn.dataset.a11yPruning = on ? "1" : "0";
    btn.style.background = on ? "rgba(16,185,129,.15)" : "";
    try { localStorage.setItem("archon:botscreen-a11y-pruning", on ? "1" : "0"); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent("archon:botscreen-a11y", { detail: { enabled: on } }));
    toast(on ? "a11y Observation Pruning aktiv" : "a11y Observation Pruning aus");
    return true;
  },
  openLiabilityDisclaimerModal: (args) => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openLiabilityDisclaimerModal", args } }));
    return true;
  },
  openToolConfigModalFromInspector: (args) => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openToolConfigModal", args } }));
    return true;
  },
  toggleProfileDeployment: (args, el, view) => {
    const id = String(args?.[0] || currentProfileId(view)).replace(/['"]/g, "");
    if (!id || id === "default") {
      toast("Kein Profil ausgewählt.");
      return true;
    }
    void (async () => {
      try {
        const r0 = await fetch("/api/hermes/profiles/lean");
        let next = "inactive";
        if (r0.ok) {
          const d0 = await r0.json().catch(() => null);
          const list: Array<Record<string, unknown>> = Array.isArray(d0) ? d0 : (d0?.profiles || []) as Array<Record<string, unknown>>;
          const prof = list.find((x) => x.id === id);
          const cur = String(prof?.status || "active");
          next = cur === "inactive" ? "active" : "inactive";
        }
        const r = await postJson(`/api/hermes/profiles/${encodeURIComponent(id)}/status`, { status: next });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
        window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
        const label = (el as HTMLElement).textContent || "";
        if (/inaktiv|offline/i.test(label)) (el as HTMLElement).textContent = (el as HTMLElement).textContent.replace(/Inaktiv|Offline/gi, "Aktiv");
        toast(next === "active" ? `Profil '${id}' aktiviert` : `Profil '${id}' deaktiviert`);
      } catch (e) {
        toast(`Deployment-Status nicht geändert: ${(e as Error).message}`);
      }
    })();
    return true;
  },
  copySurePromptPreview: () => {
    const txt = document.getElementById("sureprompt-live-preview")?.textContent || "";
    if (txt) void copyTextReliable(txt, "Prompt-Vorschau kopiert");
    return true;
  },
  copyBreakGlassKey: () => {
    const txt = document.getElementById("break-glass-key-display")?.textContent || "";
    if (txt) void copyTextReliable(txt, "Break-Glass-Key kopiert");
    return true;
  },
  createBreakGlassVaultUI: () => {
    void fetch("/api/security/break-glass/create", { method: "POST", credentials: "same-origin" })
      .then((r) => toast(r.ok ? "Break-Glass-Vault erstellt" : `Erstellen fehlgeschlagen (HTTP ${r.status})`))
      .catch(() => toast("Erstellen fehlgeschlagen (Netzwerkfehler)"));
    return true;
  },
  downloadBreakGlassKit: () => {
    window.open("/api/security/break-glass/kit", "_blank", "noopener,noreferrer");
    return true;
  },
  savePrivacySettings: () => {
    void postSettingsPatch("/api/settings", { privacy_updated: true }, "Datenschutz-Einstellungen gespeichert");
    return true;
  },
  setLanguage: (args) => {
    const lang = String(args[0] || "de").replace(/['"]/g, "");
    localStorage.setItem("archon_lang", lang);
    void postSettingsPatch("/api/settings", { ui_language: lang }, `Sprache '${lang}' gespeichert`);
    return true;
  },
  testLocalLlmConnection: () => {
    void fetch("/api/llm/test-local", { method: "POST", credentials: "same-origin" })
      .then((r) => toast(r.ok ? "Lokale LLM-Verbindung OK" : "Lokale LLM-Verbindung fehlgeschlagen"))
      .catch(() => toast("Lokale LLM-Verbindung fehlgeschlagen"));
    return true;
  },
  testMistralConnection: () => {
    void fetch("/api/llm/test-mistral", { method: "POST", credentials: "same-origin" })
      .then((r) => toast(r.ok ? "Mistral-Verbindung OK" : "Mistral-Verbindung fehlgeschlagen"))
      .catch(() => toast("Mistral-Verbindung fehlgeschlagen"));
    return true;
  },

  /* ---- Verbleibende 14 Core Drag-&-Drop- & Marktplatz-Handler ---- */
  handleAvatarDragOver: (_args, el) => {
    el.classList.add("ring-2", "ring-indigo-500");
    return true;
  },
  handleAvatarDragLeave: (_args, el) => {
    el.classList.remove("ring-2", "ring-indigo-500");
    return true;
  },
  handleAvatarDrop: (_args, el) => {
    el.classList.remove("ring-2", "ring-indigo-500");
    toast("Avatar-Datei erkannt — bitte über das Upload-Feld bestätigen");
    return true;
  },
  handleSpDragOver: (_args, el) => {
    el.classList.add("ring-2", "ring-indigo-500");
    return true;
  },
  handleSpDragLeave: (_args, el) => {
    el.classList.remove("ring-2", "ring-indigo-500");
    return true;
  },
  handleSpDrop: (_args, el) => {
    el.classList.remove("ring-2", "ring-indigo-500");
    toast("Prompt-Datei abgelegt");
    return true;
  },
  onLibraryDragOver: (_args, el) => {
    el.classList.add("ring-2", "ring-indigo-500");
    return true;
  },
  onLibraryDragLeave: (_args, el) => {
    el.classList.remove("ring-2", "ring-indigo-500");
    return true;
  },
  onLibraryDrop: (_args, el) => {
    el.classList.remove("ring-2", "ring-indigo-500");
    const inp = document.getElementById("library-file-input") as HTMLInputElement | null;
    if (inp) inp.click();
    return true;
  },
  loadMarketplaceTemplates: () => {
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "agent-profiles", section: "marketplace" } }));
    return true;
  },
  loadSkillMarketplaceItems: () => {
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "agent-profiles", section: "skills-marketplace" } }));
    return true;
  },
  onMarketplaceSearchInput: (_args, el) => {
    const q = ((el as HTMLInputElement)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("marketplace-templates-list") || document.getElementById("agent-marketplace-grid"), q);
    return true;
  },
  onProfileSearchOrFilter: (_args, el) => {
    const input = ((el as HTMLInputElement) || document.getElementById("profile-search-input")) as HTMLInputElement | null;
    const q = (input?.value || "").trim().toLowerCase();
    // Native React-Filter in AgentProfilesData übernimmt (State statt DOM-Tricks).
    window.dispatchEvent(new CustomEvent("archon-profile-search", { detail: q }));
    return true;
  },
  filterProfilesByCategory: (_args, el) => {
    const cat = String((el as HTMLSelectElement)?.value || "all");
    window.dispatchEvent(new CustomEvent("archon-profile-category", { detail: cat }));
    return true;
  },
  clearSearchInput: (args, _el) => {
    const id = String(args?.[0] || "profile-search-input").replace(/['"]/g, "");
    const inp = document.getElementById(id) as HTMLInputElement | null;
    if (inp) {
      inp.value = "";
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById(`${id}-clear`)?.classList.add("hidden");
    }
    window.dispatchEvent(new CustomEvent("archon-profile-search", { detail: "" }));
    return true;
  },
  onSkillMarketSearchInput: (_args, el) => {
    const q = ((el as HTMLInputElement)?.value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("skill-marketplace-list") || document.getElementById("skill-market-grid"), q);
    return true;
  },

  // Fallbacks für window.*-Handler (funktional auch ohne nachgeladene static/js)
  assignCurrentDetailTask: (_args, el) => {
    const tid = document.getElementById("ops-detail-modal")?.dataset.taskId || "";
    if (!tid) return true;
    void fetch(`/api/operations/kanban/tasks/${encodeURIComponent(tid)}/assign`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignee: (el as HTMLSelectElement).value }),
    }).then(() => toast("Zuweisung aktualisiert")).catch(() => {});
    return true;
  },
  autoResizeAgentTabInput: (_args, el) => {
    el.style.height = "auto";
    el.style.height = `${Math.min(180, el.scrollHeight)}px`;
    return true;
  },
  filterAvailableSkillsCatalog: (_args, el) => {
    filterDomChildren(document.getElementById("prof-skills-catalog-grid"), ((el as HTMLInputElement).value || "").trim().toLowerCase());
    return true;
  },
  filterAvailableToolsCatalog: (_args, el) => {
    filterDomChildren(document.getElementById("prof-tools-catalog-grid"), ((el as HTMLInputElement).value || "").trim().toLowerCase());
    return true;
  },
  filterFreeTierSearch: (_args, el) => {
    filterDomChildren(document.getElementById("wd-freetier-grid"), ((el as HTMLInputElement).value || "").trim().toLowerCase());
    return true;
  },
  filterLocalChangesList: (_args, el) => {
    filterDomChildren(document.getElementById("local-changes-list"), ((el as HTMLInputElement).value || "").trim().toLowerCase());
    return true;
  },
  filterPluginSettingsRegistry: (_args, el) => {
    filterDomChildren(document.getElementById("plugins-unified-container"), ((el as HTMLInputElement).value || "").trim().toLowerCase());
    return true;
  },
  filterPriceModalTable: (_args, el) => {
    filterDomChildren(document.getElementById("llm-price-catalog-tbody"), ((el as HTMLInputElement).value || "").trim().toLowerCase(), "tr");
    return true;
  },
  filterResearchHistoryList: (_args, el) => {
    filterDomChildren(document.getElementById("research-history-list"), ((el as HTMLInputElement).value || "").trim().toLowerCase());
    return true;
  },
  filterWatchdogFindingsList: (_args, el) => {
    filterDomChildren(document.getElementById("wd-findings-list"), ((el as HTMLInputElement).value || "").trim().toLowerCase());
    return true;
  },
  handleAgentTabFileSelected: (_args, el, view) => {
    const files = (el as HTMLInputElement)?.files;
    if (!files?.length) return true;
    void (async () => {
      const ta = view.querySelector<HTMLTextAreaElement>('[id="agent-tab-chat-input"]')
        || document.querySelector<HTMLTextAreaElement>('[id="agent-tab-chat-input"]');
      const names: string[] = [];
      for (const f of [...files]) {
        names.push(f.name);
        if (ta && f.size <= 512 * 1024 && /^(text\/|application\/json)/.test(f.type)) {
          try {
            const text = await f.text();
            ta.value = `${ta.value}${ta.value && !ta.value.endsWith("\n") ? "\n" : ""}--- ${f.name} ---\n${text.slice(0, 8000)}\n`;
          } catch { /* Anhangsname bleibt als Marker unten. */ }
        }
      }
      if (ta) {
        for (const n of names) {
          if (!ta.value.includes(`[Anhang: ${n}]`)) {
            ta.value = `${ta.value}${ta.value && !ta.value.endsWith(" ") ? " " : ""}[Anhang: ${n}] `;
          }
        }
        ta.dispatchEvent(new Event("input", { bubbles: true }));
      }
      toast(`${names.length} Datei(en) angehängt: ${names.slice(0, 3).join(", ")}`);
    })();
    return true;
  },
  handleAvatarFileSelected: (_args, el, view) => {
    const f = (el as HTMLInputElement)?.files?.[0];
    if (!f) return true;
    if (!f.type.startsWith("image/")) {
      toast("Bitte eine gültige Bilddatei auswählen.");
      return true;
    }
    if (f.size > 10 * 1024 * 1024) {
      toast("Bilddatei ist zu groß (max. 10 MB).");
      return true;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      if (!dataUrl) return;
      applyAvatarUrl(view, dataUrl);
      const id = currentProfileId(view);
      void postJson(`/api/hermes/profiles/${encodeURIComponent(id)}/avatar`, { image: dataUrl })
        .then(async (r) => {
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
          const url = String(d.avatar_url || d.avatar || d.url || "");
          if (url) applyAvatarUrl(view, url);
          window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
          toast(`Avatar '${f.name}' gespeichert`);
        })
        .catch((e) => toast(`Avatar-Vorschau gesetzt, Upload fehlgeschlagen: ${(e as Error).message}`));
    };
    reader.onerror = () => toast("Bilddatei konnte nicht gelesen werden.");
    reader.readAsDataURL(f);
    return true;
  },
  handleSettingsGlobalSearch: (_args, el) => {
    const q = ((el as HTMLInputElement).value || "").trim().toLowerCase();
    filterDomChildren(document.getElementById("settings-search-results"), q);
    return true;
  },
  loadAgentTabChatMessages: (args, el) => {
    const rawId = (el as HTMLSelectElement)?.value || String(args?.[0] || "").replace(/['"]/g, "");
    const sessionId = rawId.trim();
    if (!sessionId) return true;
    const containers = document.querySelectorAll<HTMLElement>('[id="agent-tab-chat-messages"]');
    containers.forEach((c) => { c.textContent = "Lade Nachrichtenverlauf …"; });
    void (async () => {
      try {
        const r = await fetch(`/api/chat/sessions/${encodeURIComponent(sessionId)}/messages`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json().catch(() => null);
        const msgs: Array<Record<string, unknown>> = Array.isArray(data?.messages) ? data.messages : [];
        containers.forEach((c) => {
          c.textContent = "";
          if (!msgs.length) {
            const empty = document.createElement("div");
            empty.className = "text-center text-xs text-[var(--muted-foreground)] py-10 italic";
            empty.textContent = "Noch keine Nachrichten in dieser Sitzung.";
            c.appendChild(empty);
            return;
          }
          msgs.forEach((m) => {
            const row = document.createElement("div");
            row.className = m.role === "user" ? "flex justify-end mb-2" : "flex justify-start mb-2";
            const bubble = document.createElement("div");
            bubble.className = "max-w-[80%] px-3 py-2 rounded-xl text-xs whitespace-pre-wrap break-words " +
              (m.role === "user" ? "bg-zinc-900 text-white" : "bg-[var(--secondary)] text-[var(--foreground)]");
            bubble.textContent = String(m.content || "");
            row.appendChild(bubble);
            c.appendChild(row);
          });
          c.scrollTop = c.scrollHeight;
        });
      } catch (e) {
        containers.forEach((c) => { c.textContent = `Nachrichten nicht geladen: ${(e as Error).message}`; });
      }
    })();
    return true;
  },
  // Audit B/C: Agenten-Tab-Chat senden (Port aus agent_profiles.js, angepasst
  // an die Bus-Konventionen: Anhänge sind bereits in den Text inliniert,
  // Bubbles im einfachen Load-Render-Stil, Streaming als Text (kein Markdown)).
  sendAgentTabChatMessage: (_a, _el, view) => {
    void (async () => {
      if (agentTabGenerating) return;
      const inputEl = document.getElementById("agent-tab-chat-input") as HTMLTextAreaElement | null;
      if (!inputEl) return;
      const text = inputEl.value.trim();
      if (!text) return;
      const recBtn = document.querySelector<HTMLElement>('[data-recording="1"]');
      if (recBtn) HANDLERS.toggleAgentTabDictation?.([], recBtn, view);
      inputEl.value = "";
      HANDLERS.autoResizeAgentTabInput?.([], inputEl, view);
      const agentId = currentProfileId(view);
      const sel = document.getElementById("agent-chat-session-select") as HTMLSelectElement | null;
      let sessionId = sel?.value?.trim() || "";
      if (!sessionId) {
        const nowStr = new Date().toISOString().replace(/[-:T.]/g, "").slice(0, 14);
        sessionId = `mc_${nowStr}_${agentId}`;
        if (sel) {
          const opt = document.createElement("option");
          opt.value = sessionId;
          opt.textContent = `Neuer Chat (${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})`;
          sel.prepend(opt);
          sel.value = sessionId;
        }
      }
      const w = window as unknown as { lastSentUserChatMessage?: string };
      w.lastSentUserChatMessage = text;
      const container = document.getElementById("agent-tab-chat-messages");
      if (!container) return;
      const urow = document.createElement("div");
      urow.className = "flex justify-end mb-2";
      const ub = document.createElement("div");
      ub.className = "max-w-[80%] px-3 py-2 rounded-xl text-xs whitespace-pre-wrap break-words bg-zinc-900 text-white";
      const uInner = document.createElement("div");
      uInner.textContent = text;
      ub.appendChild(uInner);
      const resend = document.createElement("button");
      resend.type = "button";
      resend.className = "mt-1 text-[10px] underline opacity-70 hover:opacity-100 cursor-pointer";
      resend.textContent = "Erneut senden";
      resend.dataset.msg = text;
      resend.setAttribute("data-legacy-click", "retryUserChatMessage(this)");
      ub.appendChild(resend);
      urow.appendChild(ub);
      container.appendChild(urow);
      const arow = document.createElement("div");
      arow.className = "flex justify-start mb-2";
      const ab = document.createElement("div");
      ab.className = "max-w-[80%] px-3 py-2 rounded-xl text-xs whitespace-pre-wrap break-words bg-[var(--secondary)] text-[var(--foreground)]";
      const bodyEl = document.createElement("div");
      bodyEl.className = "chat-assistant-body";
      bodyEl.textContent = "Antwort wird generiert …";
      ab.appendChild(bodyEl);
      const actEl = document.createElement("div");
      actEl.className = "chat-assistant-action-card";
      ab.appendChild(actEl);
      arow.appendChild(ab);
      container.appendChild(arow);
      container.scrollTop = container.scrollHeight;
      const statusSpan = document.getElementById("agent-tab-chat-status");
      const sendBtn = document.getElementById("agent-tab-send-btn") as HTMLButtonElement | null;
      const modeSw = document.getElementById("agent-tab-mode-flat-switch");
      let mode = modeSw?.dataset.mode || "";
      if (!mode) {
        try { mode = localStorage.getItem("archon:agent-tab-mode") || "direct"; } catch { mode = "direct"; }
      }
      if (statusSpan) statusSpan.textContent = mode === "mission" ? "Erstelle Operations Mission..." : "Agent antwortet...";
      if (sendBtn) sendBtn.disabled = true;
      agentTabGenerating = true;
      const provider =
        (document.getElementById("agent-tab-provider-select") as HTMLSelectElement | null)?.value ||
        (document.getElementById("prof-edit-provider") as HTMLSelectElement | null)?.value ||
        "openrouter";
      const model =
        (document.getElementById("agent-tab-model-select") as HTMLSelectElement | null)?.value ||
        (document.getElementById("prof-edit-model") as HTMLSelectElement | null)?.value ||
        "auto/best-coding";
      const reasoning_level =
        (document.getElementById("agent-tab-reasoning-select") as HTMLSelectElement | null)?.value ||
        (document.getElementById("prof-edit-reasoning") as HTMLSelectElement | null)?.value ||
        "medium";
      let fullText = "";
      try {
        const res = await fetch("/api/chat/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ agent_id: agentId, message: text, session_id: sessionId, mode, provider, model, reasoning_level }),
        });
        if (!res.ok || !res.body) throw new Error("HTTP Fehler " + res.status);
        const reader = res.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";
        let finished = false;
        while (!finished) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith("data: ")) continue;
            const jsonStr = trimmed.slice(6).trim();
            if (jsonStr === "[DONE]") { finished = true; break; }
            try {
              const ev = JSON.parse(jsonStr) as { type?: string; delta?: string; content?: string; error?: string };
              if (ev.type === "delta" && ev.delta) {
                fullText += ev.delta;
                bodyEl.textContent = fullText;
                container.scrollTop = container.scrollHeight;
              } else if (ev.type === "mission_created") {
                fullText = ev.content || "Mission angelegt.";
                bodyEl.textContent = fullText;
                actEl.innerHTML = `<div class="mt-2"><button type="button" data-legacy-click="setTab('mission-control')" class="px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer">Zur Freigabe</button></div>`;
                container.scrollTop = container.scrollHeight;
              } else if (ev.type === "error") {
                fullText += `\n❌ Fehler: ${ev.error || ""}`;
                bodyEl.style.color = "#e11d48";
                bodyEl.textContent = fullText;
              }
            } catch {
              // unbekanntes SSE-Event ignorieren (Classic-Verhalten)
            }
          }
        }
        if (fullText.trim()) {
          const acts = document.createElement("div");
          acts.className = "mt-2 flex gap-3";
          const copyBtn = document.createElement("button");
          copyBtn.type = "button";
          copyBtn.className = "copy-bubble-btn text-[10px] underline cursor-pointer";
          copyBtn.textContent = "Kopieren";
          copyBtn.dataset.text = fullText;
          copyBtn.setAttribute("data-legacy-click", "copyAgentMessageText(this)");
          acts.appendChild(copyBtn);
          const spkBtn = document.createElement("button");
          spkBtn.type = "button";
          spkBtn.className = "speaker-btn text-[10px] underline cursor-pointer";
          spkBtn.textContent = "Vorlesen";
          spkBtn.dataset.text = fullText;
          spkBtn.setAttribute("data-legacy-click", "speakAgentMessage(this)");
          acts.appendChild(spkBtn);
          actEl.appendChild(acts);
        }
      } catch (err) {
        bodyEl.style.color = "#e11d48";
        bodyEl.textContent = `Verbindungsfehler: ${(err as Error).message}`;
      } finally {
        agentTabGenerating = false;
        if (statusSpan) statusSpan.textContent = "Bereit";
        if (sendBtn) sendBtn.disabled = false;
        inputEl.focus();
      }
    })();
    return true;
  },
  retryLastUserChatMessage: (_a, _el, view) => {
    const inp = document.getElementById("agent-tab-chat-input") as HTMLTextAreaElement | null;
    const msg = (window as unknown as { lastSentUserChatMessage?: string }).lastSentUserChatMessage || "";
    if (!inp || !msg) return true;
    inp.value = msg;
    HANDLERS.sendAgentTabChatMessage?.([], inp, view);
    return true;
  },
  retryUserChatMessage: (_a, el, view) => {
    const inp = document.getElementById("agent-tab-chat-input") as HTMLTextAreaElement | null;
    const msg = (el as HTMLElement).dataset.msg || "";
    if (!inp || !msg) return true;
    inp.value = msg;
    HANDLERS.sendAgentTabChatMessage?.([], inp, view);
    return true;
  },
  speakAgentMessage: (_a, el) => {
    const t = el.getAttribute("data-text") || "";
    if (t && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(t));
    }
    return true;
  },
  loadPasskeyHitlSettings: (args, el) => {
    const uid = String((el as HTMLSelectElement)?.value || args?.[0] || "admin").replace(/['"]/g, "") || "admin";
    void (async () => {
      try {
        const r = await fetch(`/api/auth/passkey/config?user_id=${encodeURIComponent(uid)}`);
        if (!r.ok) return;
        const cfg = await r.json().catch(() => null);
        if (!cfg) return;
        const enEl = document.getElementById("passkey-hitl-enabled") as HTMLInputElement | null;
        if (enEl) enEl.checked = !!cfg.enabled;
        const scEl = document.getElementById("passkey-hitl-scope") as HTMLSelectElement | null;
        if (scEl) scEl.value = cfg.scope || "all";
        const box = document.getElementById("passkey-categories-box");
        if (box) {
          const isSel = (cfg.scope || "all") === "selected";
          box.style.opacity = isSel ? "1" : "0.45";
          box.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((cb) => { cb.disabled = !isSel; });
        }
        const cats = cfg.categories || {};
        ["payments", "project_start", "budget_overrun", "destructive_actions"].forEach((k) => {
          const cb = document.getElementById(`passkey-cat-${k}`) as HTMLInputElement | null;
          if (cb) cb.checked = cats[k] !== false;
        });
        window.dispatchEvent(new CustomEvent("archon:passkey-config", { detail: cfg }));
      } catch { /* Native PasskeyPanel bleibt maßgeblich. */ }
    })();
    return true;
  },
  onAgentTabModelChange: (args, _el, view) => {
    const model = String(args?.[0] || "").replace(/['"]/g, "");
    postProfileModelSelection(view, model && model !== "__CUSTOM__" ? { model } : {});
    return true;
  },
  onAgentTabProviderChange: (args, _el, view) => {
    const provider = String(args?.[0] || "").replace(/['"]/g, "");
    postProfileModelSelection(view, provider ? { provider } : {});
    return true;
  },
  onAgentTabReasoningChange: (args, _el, view) => {
    const reasoning = String(args?.[0] || "").replace(/['"]/g, "");
    postProfileModelSelection(view, reasoning ? { reasoning_level: reasoning } : {});
    return true;
  },
  onBoardroomChairmanChange: (_args, _el, view) => { persistBoardroomChairman(view); return true; },
  onBoardroomChairmanModelChanged: (_args, _el, view) => { persistBoardroomChairman(view); return true; },
  onBoardroomChairmanProviderChanged: (_args, _el, view) => { persistBoardroomChairman(view); return true; },
  onCorporateErpDocumentSelected: (_args, el) => {
    const sel = el as HTMLSelectElement;
    if (sel) sel.dataset.selectedDocument = sel.value || "";
    return true;
  },
  onCustomVersionInput: (_args, el) => {
    const inp = el as HTMLInputElement;
    if (inp) inp.value = inp.value.replace(/[^0-9A-Za-z.\-_]/g, "");
    return true;
  },
  onOpsTaskAssigneeChanged: (_args, _el, view) => { persistOpsTaskDraft(view); return true; },
  onOpsTaskModelChange: (_args, _el, view) => { persistOpsTaskDraft(view); return true; },
  onOpsTaskProviderChange: (_args, _el, view) => { persistOpsTaskDraft(view); return true; },
  onPasskeyScopeChange: (_args, el) => {
    const sel = el as HTMLSelectElement;
    try { if (sel) localStorage.setItem("archon:passkey-scope", sel.value || ""); } catch { /* ignore */ }
    return true;
  },
  onPriceModalProviderChange: (_args, el) => {
    const sel = el as HTMLSelectElement;
    const provider = sel?.value || "";
    const out = document.querySelector<HTMLElement>('[id*="price"][id*="model"], [data-price-model]');
    if (out) out.textContent = provider ? `Provider: ${provider}` : "";
    return true;
  },
  onProfileCallsignChanged: (_args, el) => {
    const inp = el as HTMLInputElement;
    if (inp) inp.value = inp.value.trim().toLowerCase();
    return true;
  },
  onProfileCategoryChange: (args, el, view) => {
    const cat = (el as HTMLSelectElement)?.value || String(args?.[0] || "").replace(/['"]/g, "");
    view.querySelectorAll<HTMLElement>('[id="profile-editor-cat-tag"]').forEach((t) => { t.textContent = cat; });
    return true;
  },
  onProfileModelDropdownChange: (args, _el, view) => {
    const model = String(args?.[0] || "").replace(/['"]/g, "");
    postProfileModelSelection(view, model && model !== "__CUSTOM__" ? { model } : {});
    return true;
  },
  onProfileProviderChange: (args, el, view) => {
    const provider = (el as HTMLSelectElement)?.value || String(args?.[0] || "").replace(/['"]/g, "");
    postProfileModelSelection(view, provider ? { provider } : {});
    return true;
  },
  onResearchModelChanged: (args, el) => {
    const val = (el as HTMLSelectElement)?.value || String(args?.[0] || "").replace(/['"]/g, "");
    const stat = document.getElementById("research-stat-model");
    if (stat) stat.textContent = val;
    const badge = document.getElementById("dossier-model-badge");
    if (badge) badge.textContent = `MODELL: ${val.toUpperCase()}`;
    try { localStorage.setItem("archon:research-model", val); } catch { /* ignore */ }
    return true;
  },
  onTemplateTypeChanged: (args, el) => {
    const val = (el as HTMLSelectElement)?.value || String(args?.[0] || "").replace(/['"]/g, "");
    const commercial = ["invoice", "offer", "order_confirmation", "dunning"].includes(val);
    document.getElementById("tmpl-controls-letter")?.classList.toggle("hidden", commercial);
    document.getElementById("tmpl-controls-invoice")?.classList.toggle("hidden", !commercial);
    document.getElementById("tmpl-controls-dunning")?.classList.toggle("hidden", val !== "dunning");
    const w = window as unknown as Record<string, unknown>;
    if (typeof w.loadCorporateTemplateLayout === "function") {
      void (w.loadCorporateTemplateLayout as (v: string) => Promise<void>)(val)
        .then(() => {
          if (typeof w.renderTemplateLivePreview === "function") return (w.renderTemplateLivePreview as () => Promise<void>)();
          return undefined;
        })
        .catch(() => {});
    } else {
      window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "settings", section: "corporate-template" } }));
    }
    return true;
  },
  openArchonSetupWizard: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openArchonSetupWizard" } }));
    return true;
  },
  openOnboardingWizard: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openOnboardingWizard" } }));
    return true;
  },
  openPriceCatalogForAgentTab: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openLlmPriceCatalogModal" } }));
    return true;
  },
  openPriceCatalogForChairman: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openLlmPriceCatalogModal" } }));
    return true;
  },
  openPriceCatalogForProfileEditor: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openLlmPriceCatalogModal" } }));
    return true;
  },
  openSkillDetailModalFromInspector: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openSkillEditorModal" } }));
    return true;
  },
  saveFreeTierSettingsFromUI: (_args, _el, view) => {
    const scope = view || document.body;
    const interval = parseInt(scope.querySelector<HTMLSelectElement>("#wd-ft-interval-select")?.value || "", 10);
    const payload: Record<string, unknown> = {};
    if (Number.isFinite(interval) && interval >= 15) payload.interval_minutes = interval;
    const notify = scope.querySelector<HTMLInputElement>("#wd-ft-cfg-notify");
    if (notify) payload.notify_on_new = notify.checked;
    const excl = scope.querySelector<HTMLInputElement>("#wd-ft-cfg-excl-shared");
    if (excl) payload.notify_exclude_shared_pool = excl.checked;
    void postJson("/api/v1/watchdog/free-tier/config", payload)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        try { localStorage.setItem("archon:watchdog-free-tier-config", JSON.stringify(payload)); } catch { /* ignore */ }
        toast("Free-Tier-Einstellungen gespeichert");
      })
      .catch((e) => toast(`Free-Tier-Einstellungen nicht gespeichert: ${(e as Error).message}`));
    return true;
  },
  setFreeTierFilter: (args, _el, view) => {
    const tier = String(args?.[0] || "all").replace(/['"]/g, "");
    view.querySelectorAll<HTMLElement>(".wd-ft-tier-btn, [data-ft-tier]").forEach((b) => {
      const on = (b.getAttribute("data-ft-tier") || "") === tier;
      b.style.background = on ? "var(--secondary)" : "transparent";
      b.style.color = on ? "var(--foreground)" : "";
    });
    const grid = view.querySelector<HTMLElement>("#wd-findings-list, #wd-ft-results, #free-tier-results") || document.getElementById("wd-findings-list");
    if (grid) {
      [...grid.children].forEach((child) => {
        const el = child as HTMLElement;
        const cardTier = el.dataset.tier || el.dataset.ftTier || el.dataset.category || "";
        const labels: Record<string, string[]> = {
          fresh_drop: ["fresh", "frisch"],
          curated_promo: ["promo", "aktions"],
          codename_test: ["codename"],
          gateway_exclusive: ["gateway", "exklusiv"],
          shared_pool: ["shared"],
        };
        const text = `${cardTier} ${el.textContent || ""}`.toLowerCase();
        const on = tier === "all" || (labels[tier] || [tier]).some((needle) => text.includes(needle));
        el.style.display = on ? "" : "none";
      });
    }
    view.dataset.freeTierFilter = tier;
    return true;
  },
  toggleWatchdogGlobalEnabled: (_args, el, view) => {
    const pill = (el as HTMLElement).id === "wd-status-pill" ? (el as HTMLElement) : view.querySelector<HTMLElement>("#wd-status-pill") || (el as HTMLElement);
    const currentlyOn = pill.dataset.enabled ? pill.dataset.enabled === "1" : !/aus|inaktiv|off/i.test(pill.textContent || "");
    const next = !currentlyOn;
    pill.dataset.enabled = next ? "1" : "0";
    pill.style.background = next ? "" : "rgba(244,63,94,.12)";
    pill.style.color = next ? "" : "#e11d48";
    pill.style.borderColor = next ? "" : "rgba(244,63,94,.4)";
    void postJson("/api/v1/watchdog/config", { enabled: next })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        toast(next ? "Watchdog aktiviert" : "Watchdog deaktiviert");
      })
      .catch((e) => toast(`Watchdog-Status nicht gespeichert: ${(e as Error).message}`));
    return true;
  },
  setWatchdogInterval: (args, _el, view) => {
    const minutes = parseInt(String(args?.[0] || "").replace(/['"]/g, ""), 10);
    if (!Number.isFinite(minutes) || minutes < 1) return true;
    view.querySelectorAll<HTMLElement>(".wd-interval-btn").forEach((b) => {
      const on = b.dataset.interval === String(minutes);
      b.style.background = on ? "var(--secondary)" : "";
      b.style.borderColor = on ? "var(--foreground)" : "";
      b.style.fontWeight = on ? "700" : "";
    });
    void postJson("/api/v1/watchdog/config", { interval_minutes: minutes })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        toast(`Watchdog-Intervall: ${minutes} Min. gespeichert`);
      })
      .catch((e) => toast(`Intervall nicht gespeichert: ${(e as Error).message}`));
    return true;
  },
  clearBoardroomThread: (_args, _el, view) => {
    if (!window.confirm("Boardroom-Transkript wirklich leeren?")) return true;
    view.querySelectorAll<HTMLElement>("#boardroom-thread, #boardroom-messages, #boardroom-transcript, #boardroom-chat-feed").forEach((c) => { c.textContent = ""; });
    window.dispatchEvent(new CustomEvent("archon:boardroom-clear-thread"));
    toast("Boardroom-Transkript geleert");
    return true;
  },
  addBoardroomCustomSlot: (_args, _el, view) => {
    const name = window.prompt("Name des neuen Boardroom-Slots:");
    if (!name || !name.trim()) return true;
    const chairCard = view.querySelector<HTMLElement>(".boardroom-chair-card");
    const container = view.querySelector<HTMLElement>("#boardroom-slots-list, #boardroom-slots, [id*='slots-list']")
      || chairCard?.parentElement || null;
    if (!container || !chairCard) {
      toast("Keine Slot-Liste in dieser Ansicht gefunden.");
      return true;
    }
    const copy = chairCard.cloneNode(true) as HTMLElement;
    copy.dataset.customSlot = "1";
    const label = copy.querySelector<HTMLElement>("span");
    if (label) label.textContent = name.trim().toUpperCase();
    container.appendChild(copy);
    try {
      const saved = JSON.parse(localStorage.getItem("archon:boardroom-custom-slots") || "[]") as string[];
      saved.push(name.trim());
      localStorage.setItem("archon:boardroom-custom-slots", JSON.stringify(saved));
    } catch { /* ignore */ }
    toast(`Slot '${name.trim()}' hinzugefügt`);
    return true;
  },
  resetBoardroomFrameworkDefaults: (_args, _el, view) => {
    view.querySelectorAll<HTMLElement>("[data-custom-slot]").forEach((s) => s.remove());
    view.querySelectorAll<HTMLSelectElement>("#boardroom-chairman-select, #boardroom-chair-model-select, #boardroom-chair-provider-select").forEach((s) => { s.selectedIndex = 0; });
    try { localStorage.removeItem("archon:boardroom-custom-slots"); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "ai-mastermind", section: "frameworks" } }));
    toast("Boardroom-Konstellation auf Framework-Ursprung zurückgesetzt");
    return true;
  },
  toggleFreeTierQuickFilter: (_args, el, view) => {
    const hideShared = (el as HTMLInputElement)?.checked ?? false;
    view.querySelectorAll<HTMLElement>("tr, [data-row]").forEach((row) => {
      const shared = /shared/i.test(row.textContent || "");
      if (shared) row.style.display = hideShared ? "none" : "";
    });
    try { localStorage.setItem("archon:watchdog-hide-shared", hideShared ? "1" : "0"); } catch { /* ignore */ }
    return true;
  },
  toggleWatchdogChannel: (args, el) => {
    const channel = String(args?.[0] || (el as HTMLInputElement)?.id || "").replace(/['"]/g, "");
    const checked = (el as HTMLInputElement)?.checked ?? false;
    try { localStorage.setItem(`archon:watchdog-channel:${channel}`, checked ? "1" : "0"); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent("archon:watchdog-channel", { detail: { channel, enabled: checked } }));
    return true;
  },

  // CRM-Dokumenten-Summen (Fallback, falls crm_studio.js nicht geladen ist;
  // das Classic-Skript exponiert dieselben Funktionen als window.crmStudio.*)
  calcDocTotals: (_args, _el, view) => {
    calcDocTotalsIn(view || document.body);
    return true;
  },
  filterDrawerMessages: (args, _el, view) => {
    const ch = String(args?.[0] || "all").replace(/['"]/g, "");
    const scope = view || document.body;
    const rows = scope.querySelectorAll<HTMLElement>("[data-drawer-msg-channel], [data-msg-channel]");
    let any = false;
    rows.forEach((r) => {
      any = true;
      const c = r.dataset.drawerMsgChannel || r.dataset.msgChannel || "";
      r.style.display = ch === "all" || !c || c === ch ? "" : "none";
    });
    if (!any) filterDomChildren(scope.querySelector<HTMLElement>("#cd-drawer-messages, #drawer-messages"), ch === "all" ? "" : ch);
    return true;
  },
  onDocItemSelect: (_args, _el, view) => {
    calcDocTotalsIn(view || document.body);
    return true;
  },
  onDsgvoChange: (_args, el, view) => {
    const sel = el as HTMLSelectElement;
    const basis = sel?.value || "";
    view.querySelectorAll<HTMLElement>('[id="drw-dsgvo-legal-basis"]').forEach((s) => { (s as HTMLSelectElement).dataset.legalBasis = basis; });
    try { localStorage.setItem("archon:crm-dsgvo-basis", basis); } catch { /* ignore */ }
    return true;
  },
  openDocumentPdf: (args) => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openErpDocBuilderModal", args } }));
    return true;
  },
  openNewDocBuilder: (args) => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openErpDocBuilderModal", args } }));
    return true;
  },
  handleErpBankFileSelect: (_args, el) => {
    const file = (el as HTMLInputElement)?.files?.[0];
    if (!file) return true;
    void (async () => {
      try {
        if (file.size > 1024 * 1024) {
          toast(`Datei '${file.name}' ist zu groß (> 1 MB) für den Direkt-Import.`);
          return;
        }
        const text = await file.text();
        const ta = document.getElementById("erp-bank-raw-input") as HTMLTextAreaElement | null;
        if (ta) ta.value = text;
        const lines = text.split(/\r?\n/).filter(Boolean).length;
        toast(`Bankdatei '${file.name}' geladen (${lines} Zeilen)`);
      } catch (e) {
        toast(`Bankdatei nicht lesbar: ${(e as Error).message}`);
      }
    })();
    return true;
  },
  switchErpOpsSubTab: (args, _el, view) => {
    const tab = String(args?.[0] || "offers").replace(/['"]/g, "");
    view.querySelectorAll<HTMLElement>('[id^="ops-erp-view-"]').forEach((p) => {
      const on = p.id === `ops-erp-view-${tab}`;
      p.classList.toggle("hidden", !on);
      if (on) p.style.display = "";
    });
    view.querySelectorAll<HTMLElement>('[id^="ops-erp-subtab-btn-"]').forEach((b) => {
      const on = b.id === `ops-erp-subtab-btn-${tab}`;
      b.classList.toggle("active-cadre-tab", on);
      b.classList.toggle("opacity-100", on);
      b.classList.toggle("opacity-80", !on);
    });
    return true;
  },
  setTab: (args, _el, view) => {
    const tab = String(args?.[0] || "").replace(/['"]/g, "");
    const map: Record<string, string> = { addresses: "offers", corporate: "contracts" };
    const pane = map[tab] || tab;
    if (view.querySelector(`#ops-erp-view-${pane}`)) {
      HANDLERS.switchErpOpsSubTab?.([pane], _el, view);
      return true;
    }
    return genericTabSwitch(view, tab);
  },
  switchCorporateSubTab: (args, _el, view) => {
    const tab = String(args?.[0] || "templates").replace(/['"]/g, "");
    view.querySelectorAll<HTMLElement>('[id*="corporate-"][id*="templates"], [id*="tmpl-"]').forEach((p) => {
      p.classList.toggle("hidden", !p.id.includes(tab));
    });
    window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "operations-erp", section: `corporate-${tab}` } }));
    return true;
  },
  addErpDocBuilderLine: (_args, _el, view) => {
    const box = view.querySelector<HTMLElement>("#erp-doc-lines-builder") || document.getElementById("erp-doc-lines-builder");
    const template = box?.querySelector<HTMLElement>(".erp-builder-line");
    if (!box || !template) return false;
    const copy = template.cloneNode(true) as HTMLElement;
    copy.querySelectorAll<HTMLInputElement>("input").forEach((i) => { i.value = "1"; });
    box.appendChild(copy);
    copy.querySelector<HTMLInputElement>(".erp-line-qty")?.focus();
    return true;
  },
  remove: (_args, el) => {
    const line = (el as HTMLElement).closest<HTMLElement>(".erp-builder-line");
    if (line) {
      line.remove();
      return true;
    }
    return false;
  },
  resetErpOfferBuilder: (_args, _el, view) => {
    const box = view.querySelector<HTMLElement>("#erp-doc-lines-builder") || document.getElementById("erp-doc-lines-builder");
    const scope = box?.closest<HTMLElement>("[id]")?.parentElement || view;
    scope.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea").forEach((f) => {
      if (f.type !== "checkbox") f.value = "";
    });
    scope.querySelectorAll<HTMLSelectElement>("select").forEach((s) => { s.selectedIndex = 0; });
    const lines = box ? [...box.querySelectorAll<HTMLElement>(".erp-builder-line")] : [];
    lines.slice(1).forEach((l) => l.remove());
    const firstQty = lines[0]?.querySelector<HTMLInputElement>(".erp-line-qty");
    if (firstQty) firstQty.value = "1";
    toast("Angebots-Builder zurückgesetzt");
    return true;
  },
  selectErpAddress: (args, _el, view) => {
    const id = String(args?.[0] || "").replace(/['"]/g, "");
    const sel = view.querySelector<HTMLSelectElement>("#erp-doc-entity-select") || document.getElementById("erp-doc-entity-select") as HTMLSelectElement | null;
    if (sel && id) sel.value = id;
    HANDLERS.switchErpOpsSubTab?.(["offers"], _el, view);
    return true;
  },
  downloadErpXRechnungXml: (args) => {
    const docId = String(args?.[0] || "").replace(/['"]/g, "");
    if (!docId) { toast("Keine Beleg-ID für XRechnung-Export."); return true; }
    window.open(`/api/erp/documents/${encodeURIComponent(docId)}/xrechnung.xml`, "_blank", "noopener,noreferrer");
    return true;
  },
  downloadErpZugferdPdf: (args) => {
    const docId = String(args?.[0] || "").replace(/['"]/g, "");
    if (!docId) { toast("Keine Beleg-ID für ZUGFeRD-Export."); return true; }
    window.open(`/api/erp/documents/${encodeURIComponent(docId)}/zugferd.pdf`, "_blank", "noopener,noreferrer");
    return true;
  },
  exportErpDatevCsv: () => {
    window.open("/api/erp/export/datev.csv", "_blank", "noopener,noreferrer");
    toast("DATEV-Export wird heruntergeladen");
    return true;
  },
  openDocumentInTemplateEditor: (args) => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openErpDocBuilderModal", args } }));
    return true;
  },
  openErpBankImportModal: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openErpBankImportModal" } }));
    return true;
  },
  onItemTypeChange: (_args, el) => {
    const type = (el as HTMLSelectElement)?.value || "";
    document.querySelectorAll<HTMLElement>('[id="drw-itm-type"]').forEach((s) => { s.dataset.itemType = type; });
    const unit = document.getElementById("drw-itm-unit") as HTMLSelectElement | null;
    if (unit && type === "service") unit.value = "Std.";
    if (unit && type === "product") unit.value = "Stk.";
    return true;
  },
  updateDrawerItemMargin: () => { updateMarginDisplay("drw-itm-vk", "drw-itm-ek", "drw-itm-margin-text", "euroSign"); return true; },
  updateLiveItemMargin: () => { updateMarginDisplay("erp-itm-vk", "erp-itm-ek", "erp-itm-margin-display", "eur"); return true; },
  selectErpItem: (args, _el, view) => {
    const key = String(args?.[0] || "").replace(/['"]/g, "");
    const box = view.querySelector<HTMLElement>("#erp-items-list-container") || document.getElementById("erp-items-list-container");
    if (!box) return false;
    const rows = [...box.children].filter((c) => c instanceof HTMLElement) as HTMLElement[];
    const num = parseInt(key.replace(/\D/g, ""), 10);
    const row = rows.find((r) => r.textContent?.includes(key)) || (Number.isFinite(num) && num > 0 ? rows[num - 1] : undefined);
    rows.forEach((r) => { r.style.outline = ""; r.style.outlineOffset = ""; });
    if (row) {
      row.style.outline = "2px solid #4f46e5";
      row.style.outlineOffset = "-2px";
      box.dataset.selectedItem = key;
      row.dataset.selectedItem = key;
    }
    return true;
  },
  openErpItemDrawer: (args, _el, view) => {
    const key = String(args?.[0] || "").replace(/['"]/g, "");
    const drawer = view.querySelector<HTMLElement>("#erp-item-drawer") || document.getElementById("erp-item-drawer");
    if (!drawer) return false;
    const box = view.querySelector<HTMLElement>("#erp-items-list-container") || document.getElementById("erp-items-list-container");
    const rows = box ? ([...box.children].filter((c) => c instanceof HTMLElement) as HTMLElement[]) : [];
    const num = parseInt(key.replace(/\D/g, ""), 10);
    const row = rows.find((r) => r.textContent?.includes(key)) || (Number.isFinite(num) && num > 0 ? rows[num - 1] : undefined);
    if (row) {
      const spans = [...row.querySelectorAll<HTMLElement>("span")];
      const sku = spans.find((s) => /ART-/.test(s.textContent || ""))?.textContent?.trim() || "";
      const title = row.querySelector<HTMLElement>(".font-bold.truncate, span.truncate")?.textContent?.trim() || "";
      const noEl = drawer.querySelector<HTMLElement>("#erp-item-drawer-no");
      if (noEl) noEl.textContent = sku;
      const titleEl = drawer.querySelector<HTMLElement>("#erp-item-drawer-title");
      if (titleEl && title) titleEl.textContent = title;
      const noInput = drawer.querySelector<HTMLInputElement>("#drw-itm-no");
      if (noInput && sku) noInput.value = sku;
      const titleInput = drawer.querySelector<HTMLInputElement>("#drw-itm-title");
      if (titleInput && title) titleInput.value = title;
    }
    drawer.classList.remove("hidden");
    drawer.removeAttribute("aria-hidden");
    return true;
  },
  closeErpItemDrawer: (_args, _el, view) => {
    const drawer = view.querySelector<HTMLElement>("#erp-item-drawer") || document.getElementById("erp-item-drawer");
    if (drawer) {
      drawer.classList.add("hidden");
      drawer.setAttribute("aria-hidden", "true");
    }
    return true;
  },
  switchItemDrawerTab: (args, _el, view) => {
    const tab = String(args?.[0] || "stammdaten").replace(/['"]/g, "");
    view.querySelectorAll<HTMLElement>('[id^="itm-view-"]').forEach((p) => {
      p.classList.toggle("hidden", p.id !== `itm-view-${tab}`);
    });
    view.querySelectorAll<HTMLElement>('[id^="itm-tabbtn-"]').forEach((b) => {
      const on = b.id === `itm-tabbtn-${tab}`;
      b.style.background = on ? "" : "transparent";
      b.style.color = on ? "" : "";
      b.classList.toggle("bg-zinc-900", on);
      b.classList.toggle("text-white", on);
    });
    return true;
  },
  createNewErpItem: (_args, _el, view) => {
    const drawer = view.querySelector<HTMLElement>("#erp-item-drawer") || document.getElementById("erp-item-drawer");
    if (!drawer) return false;
    drawer.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea").forEach((f) => {
      if (f.type !== "checkbox") f.value = "";
    });
    const titleEl = drawer.querySelector<HTMLElement>("#erp-item-drawer-title");
    if (titleEl) titleEl.textContent = "Neuer Artikel";
    drawer.classList.remove("hidden");
    drawer.removeAttribute("aria-hidden");
    HANDLERS.switchItemDrawerTab?.(["stammdaten"], _el, view);
    return true;
  },
  deleteCurrentErpItem: (_args, _el, view) => {
    const drawer = view.querySelector<HTMLElement>("#erp-item-drawer") || document.getElementById("erp-item-drawer");
    const no = drawer?.querySelector<HTMLInputElement>("#drw-itm-no")?.value?.trim() || "";
    if (!drawer || !window.confirm(`Artikel '${no || "aktuell"}' wirklich löschen (archivieren)?`)) return true;
    void (async () => {
      try {
        if (no) {
          const r = await postJson("/api/erp/items", { id: no, item_no: no, status: "archived" });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
        }
        const box = view.querySelector<HTMLElement>("#erp-items-list-container") || document.getElementById("erp-items-list-container");
        const rows = box ? ([...box.children].filter((c) => c instanceof HTMLElement) as HTMLElement[]) : [];
        const row = rows.find((r) => (r.textContent || "").includes(no) && no) || rows.find((r) => r.style.outline);
        row?.remove();
        drawer.classList.add("hidden");
        drawer.setAttribute("aria-hidden", "true");
        if (box) {
          const badge = document.getElementById("erp-items-count-badge");
          if (badge) badge.textContent = `${box.children.length} von ${box.children.length} Artikeln`;
        }
        toast(`Artikel '${no || "aktuell"}' archiviert`);
      } catch (e) {
        toast(`Artikel nicht gelöscht: ${(e as Error).message}`);
      }
    })();
    return true;
  },
  onErpItemsSearchInput: (_args, el) => {
    const inputEl = (el as HTMLInputElement) || (document.getElementById("erp-items-search") as HTMLInputElement | null);
    const q = (inputEl?.value || "").trim().toLowerCase();
    const box = document.getElementById("erp-items-list-container");
    filterDomChildren(box, q);
    if (box) {
      const kids = [...box.children].filter((c) => c instanceof HTMLElement);
      const visible = kids.filter((c) => (c as HTMLElement).style.display !== "none").length;
      const badge = document.getElementById("erp-items-count-badge");
      if (badge) badge.textContent = `${visible} von ${kids.length} Artikeln`;
    }
    return true;
  },

  // Dialog-Schließen (alle Nicht-ERP-Modals über DialogHost)
  closeAdhocSecurityChatModal: closeActiveDialog,
  closeAuditDetailModal: closeActiveDialog,
  closeAvatarLibraryModal: closeActiveDialog,
  closeBoardroomDetailModal: closeActiveDialog,
  closeBoardroomLiveModal: closeActiveDialog,
  closeMoAConfigModal: closeActiveDialog,
  closeGatewayManagerModal: closeActiveDialog,
  closeInboxModal: closeActiveDialog,
  closePriceCatalogModal: closeActiveDialog,
  closeMissionControlArtifactModal: closeActiveDialog,
  closeKpiDetailModal: closeActiveDialog,
  closeAttachVaultModal: closeActiveDialog,
  closeCreateApiKeyModal: closeActiveDialog,
  closeDraftReviewModal: closeActiveDialog,
  closeLocalChangesModal: closeActiveDialog,
  closeTaskDetailModal: closeActiveDialog,
  closeNewTaskModal: closeActiveDialog,
  closeOrgNodeDetailModal: closeActiveDialog,
  closePluginConfigModal: closeActiveDialog,
  closePrivacySettingsModal: closeActiveDialog,
  closePromptTemplateModal: closeActiveDialog,
  closeRoleManagerModal: closeActiveDialog,
  closeShowroomHtmlModal: closeActiveDialog,
  closeShowroomImageModal: closeActiveDialog,
  closeSkillDetailModal: closeActiveDialog,
  closeSurePromptsModal: closeActiveDialog,
  closeSystemSettingsModal: closeActiveDialog,
  closeSystemUpdateDialog: closeActiveDialog,
  closeToolConfigModal: closeActiveDialog,
  closeWatchdogAuditorModal: closeActiveDialog,
  closeWatchdogSettingsModal: closeActiveDialog,

  // Prompt-Helfer (PromptTemplateModalView + SurepromptsModalView + OpsNewTaskModalView)
  openSurePromptsModal: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openSurePromptsModal" } }));
    return true;
  },
  openPriceCatalogForMasterChat: () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openPriceCatalogModal" } }));
    return true;
  },
  togglePromptTemplateCreateForm: () => {
    const form = document.getElementById("tpl-create-form");
    if (form) form.classList.toggle("hidden");
    return true;
  },
  copyCurrentTemplateToClipboard: () => copyElementText("tpl-live-preview", "Prompt-Vorlage kopiert"),
  applySelectedPromptTemplate: () => insertTextIntoActiveInput("tpl-live-preview", "Prompt-Vorlage eingefügt"),
  copyCurrentSurePromptToClipboard: () => copyElementText("sp-live-preview", "Prompt kopiert"),
  applySelectedSurePrompt: () => insertTextIntoActiveInput("sp-live-preview", "Prompt eingefügt"),
  applySurePromptsPreset: (args) => {
    const preset = String(args[0] || "").trim();
    const out = document.getElementById("sp-live-preview");
    if (out && preset) out.textContent = preset;
    if (preset) toast(`Preset '${preset}' angewendet`);
    return true;
  },
  resetSurePromptsAdvancedOptions: (_args, _el, view) => {
    view.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea").forEach((inp) => {
      if (inp instanceof HTMLInputElement && inp.type === "checkbox") inp.checked = false;
      else if (inp instanceof HTMLSelectElement) inp.selectedIndex = 0;
      else inp.value = "";
    });
    toast("Erweiterte Prompt-Optionen zurückgesetzt");
    return true;
  },
  toggleCurrentSurePromptsFavorite: (_args, el) => {
    el.classList.toggle("text-amber-500");
    const cntEl = document.getElementById("sp-fav-count");
    if (cntEl) {
      const n = Number(cntEl.textContent || "0") || 0;
      cntEl.textContent = String(el.classList.contains("text-amber-500") ? n + 1 : Math.max(0, n - 1));
    }
    return true;
  },

  // Weitere Nicht-ERP-Modal-Aktionen
  setPriceModalFilter: (args) => {
    const q = String(args[0] || "").toLowerCase();
    filterDomChildren(document.getElementById("price-catalog-tbody"), q === "all" ? "" : q, "tr");
    return true;
  },
  exportCurrentViewingDebate: () => {
    const text = (document.getElementById("br-detail-content")?.textContent || "").trim();
    if (!text) {
      toast("Keine Debatte zum Exportieren geöffnet");
      return true;
    }
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "boardroom-debatte.md";
    a.click();
    URL.revokeObjectURL(url);
    return true;
  },
  createNewRoleInManager: () => {
    const name = (document.getElementById("role-new-name") as HTMLInputElement | null)?.value.trim();
    if (!name) {
      toast("Bitte Rollennamen eingeben");
      return true;
    }
    void (async () => {
      try {
        const r0 = await fetch("/api/roles");
        if (!r0.ok) throw new Error(`Rollen laden fehlgeschlagen (HTTP ${r0.status})`);
        const d0 = await r0.json().catch(() => null);
        const roles: Array<Record<string, unknown>> = Array.isArray(d0) ? d0 : (d0?.roles || []) as Array<Record<string, unknown>>;
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || `custom_role_${Date.now()}`;
        if (roles.some((x) => x.id === slug)) {
          toast(`Rolle '${slug}' existiert bereits.`);
          return;
        }
        roles.push({
          id: slug,
          name,
          person_name: name,
          category: "1. Strategie, Führung & Lebensplanung",
          description: "",
          prompt: `Du bist ${name} in Archon OS.`,
          system_prompt: `Du bist ${name} in Archon OS.`,
          skills: [],
          tools: [],
          status: "active",
          avatar: "/static/avatars/avatar_001.jpg",
          avatar_url: "/static/avatars/avatar_001.jpg",
        });
        const r = await postJson("/api/roles", roles);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "settings", section: "roles" } }));
        toast(`Rolle '${name}' angelegt`);
      } catch (e) {
        toast(`Rolle nicht angelegt: ${(e as Error).message}`);
      }
    })();
    return true;
  },
  deleteSelectedRole: (_args, el) => {
    const roleId = el.getAttribute("data-role-id") || el.dataset?.roleId || (document.getElementById("role-selected-id") as HTMLInputElement | null)?.value || "";
    if (!roleId) {
      toast("Keine Rolle ausgewählt");
      return true;
    }
    if (!window.confirm(`Rolle '${roleId}' wirklich löschen? Diese Rolle wird aus der SSOT entfernt.`)) return true;
    void (async () => {
      try {
        const r0 = await fetch("/api/roles");
        if (!r0.ok) throw new Error(`Rollen laden fehlgeschlagen (HTTP ${r0.status})`);
        const d0 = await r0.json().catch(() => null);
        const roles: Array<Record<string, unknown>> = Array.isArray(d0) ? d0 : (d0?.roles || []) as Array<Record<string, unknown>>;
        const next = roles.filter((x) => x.id !== roleId);
        if (next.length === roles.length) {
          toast(`Rolle '${roleId}' nicht gefunden.`);
          return;
        }
        const r = await postJson("/api/roles", next);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        window.dispatchEvent(new CustomEvent("archon:refresh-view", { detail: { view: "settings", section: "roles" } }));
        toast(`Rolle '${roleId}' gelöscht`);
      } catch (e) {
        toast(`Rolle nicht gelöscht: ${(e as Error).message}`);
      }
    })();
    return true;
  },
  resetSkillDetailsToOriginal: (_args, _el, view) => {
    view.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea").forEach((inp) => {
      inp.value = inp.defaultValue;
    });
    toast("Skill-Änderungen zurückgesetzt");
    return true;
  },
  clearSettingsGlobalSearch: () => {
    const inp = document.getElementById("settings-global-search") as HTMLInputElement | null;
    if (inp) {
      inp.value = "";
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return true;
  },
  toggleSettingsFullscreen: () => {
    const dlg = document.getElementById("system-settings-modal")?.firstElementChild as HTMLElement | null;
    if (dlg) dlg.classList.toggle("max-w-full");
    return true;
  },
  deleteOpsTaskPreset: (_args, el) => {
    el.closest("[data-preset-row]")?.remove();
    toast("Task-Preset entfernt");
    return true;
  },
  removeOpsTaskAttachment: (_args, el) => {
    el.closest("[data-attachment-row]")?.remove();
    return true;
  },
  toggleOpsTaskDictation: (_args, el) => {
    el.classList.toggle("text-red-500");
    toast("Diktat umgeschaltet");
    return true;
  },
  toggleOpsTaskTrust: (_args, el) => {
    el.classList.toggle("is-active");
    return true;
  },
};

function closeActiveDialog(): boolean {
  window.dispatchEvent(new CustomEvent("archon:close-dialog"));
  return true;
}

function copyElementText(id: string, okMsg: string): boolean {
  const txt = (document.getElementById(id)?.textContent || "").trim();
  if (!txt) {
    toast("Kein Inhalt zum Kopieren vorhanden");
    return true;
  }
  void navigator.clipboard?.writeText(txt).then(
    () => toast(okMsg),
    () => toast("Zwischenablage nicht verfügbar"),
  );
  return true;
}

function insertTextIntoActiveInput(sourceId: string, okMsg: string): boolean {
  const txt = (document.getElementById(sourceId)?.textContent || "").trim();
  if (!txt) {
    toast("Bitte zuerst eine Vorlage auswählen");
    return true;
  }
  const target = (document.getElementById("master-chat-input") ||
    document.getElementById("ops-new-task-desc") ||
    document.getElementById("agent-chat-input") ||
    document.querySelector("textarea:not([readonly])")) as HTMLTextAreaElement | HTMLInputElement | null;
  if (target) {
    target.value = target.value ? `${target.value}\n\n${txt}` : txt;
    target.dispatchEvent(new Event("input", { bubbles: true }));
    target.focus();
  }
  window.dispatchEvent(new CustomEvent("archon:close-dialog"));
  toast(okMsg);
  return true;
}

function filterDomChildren(container: HTMLElement | null, query: string, selector?: string): void {
  if (!container) return;
  const nodes = selector ? [...container.querySelectorAll<HTMLElement>(selector)] : ([...container.children] as HTMLElement[]);
  nodes.forEach((node) => {
    if (node.tagName === "SCRIPT" || node.tagName === "STYLE") return;
    if (!query) {
      node.style.display = "";
      return;
    }
    const text = (node.textContent || "").toLowerCase();
    node.style.display = text.includes(query) ? "" : "none";
  });
}

async function postSettingsPatch(url: string, payload: Record<string, unknown>, okMsg: string): Promise<void> {
  try {
    const r = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    toast(okMsg);
  } catch (e) {
    toast(`Speichern fehlgeschlagen: ${e instanceof Error ? e.message : "Fehler"}`);
  }
}

function applyLiveCssText(css: string): void {
  let el = document.getElementById("archon-live-custom-css") as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = "archon-live-custom-css";
    document.head.appendChild(el);
  }
  el.textContent = css;
}

function updateGalaxyVar(key: string, val: string): void {
  document.documentElement.style.setProperty(`--${key}`, val);
  try {
    const raw = localStorage.getItem("archon_galaxy_settings");
    const cfg = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    cfg[key] = val;
    localStorage.setItem("archon_galaxy_settings", JSON.stringify(cfg));
  } catch {
    /* optional */
  }
}

const DATA_VIEWS = new Set([
  "items", "agent-profiles", "operations", "approval-policies", "addresses",
  "ai-mastermind", "watchdog", "research", "library", "finance", "guardian",
  "log-stream", "inbox", "showroom", "dashboard", "plugins",
]);

/** Tab-Klicks in Ansichten mit eigener Datenkomponente wertet die Komponente
 *  selbst aus (Panels ein-/ausblenden). Wenn jedoch ein expliziter Handler oder
 *  eine geladene Legacy-JS-Funktion auf window existiert, darf der Klick
 *  durchgereicht werden. */
function istDatenTab(fn: string, viewId: string): boolean {
  if (HANDLERS[fn]) return false;
  const w = window as unknown as Record<string, unknown>;
  if (typeof w[fn] === "function") return false;
  return DATA_VIEWS.has(viewId) && /tab/i.test(fn);
}

function resolveLegacyArg(rawArg: string, target: HTMLElement, ev: Event): unknown {
  const s = rawArg.trim();
  if (s === "this") return target;
  if (s === "this.value") return (target as HTMLInputElement).value;
  if (s === "this.checked") return (target as HTMLInputElement).checked;
  if (s === "event") return ev;
  if (s === "true") return true;
  if (s === "false") return false;
  if (s === "null") return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s.replace(/^['"]|['"]$/g, "");
}

function invokeWindowLegacyExpr(raw: string, target: HTMLElement, ev: Event): boolean {
  const cleaned = raw.replace(/^\s*if\s*\([^)]*\)\s*/i, "").trim();
  const m = cleaned.match(/^(?:window\.)?([A-Za-z_$][\w$.]*)\s*\(([^)]*)\)/);
  if (!m || !m[1]) return false;
  const path = m[1].split(".");
  const w = window as unknown as Record<string, unknown>;
  let ctx: unknown = w;
  for (let i = 0; i < path.length - 1; i++) {
    const seg = path[i];
    if (!seg || !ctx || typeof ctx !== "object") return false;
    ctx = (ctx as Record<string, unknown>)[seg];
  }
  const fnName = path[path.length - 1] || "";
  const fn = fnName && ctx && typeof ctx === "object" ? (ctx as Record<string, unknown>)[fnName] : undefined;
  if (typeof fn !== "function") return false;
  const argsRaw = (m[2] || "").trim();
  const args = argsRaw
    ? argsRaw.split(",").map((a) => resolveLegacyArg(a, target, ev))
    : [];
  (fn as (...a: unknown[]) => unknown).apply(ctx, args);
  return true;
}

let boardroomAbort: AbortController | null = null;

let installed = false;

function dispatchLegacyStatement(rawExpr: string, target: HTMLElement, ev: Event): void {
  const statements = rawExpr.split(";").map((s) => s.trim()).filter(Boolean);
  const view = target.closest<HTMLElement>('[id^="view-"]') || document.body;
  for (const stmt of statements) {
    if (invokeWindowLegacyExpr(stmt, target, ev)) continue;
    let parsed = parse(stmt);
    if (parsed && ["if", "typeof", "void"].includes(parsed.fn)) parsed = null;
    if (!parsed) {
      for (const call of stmt.matchAll(/(?:window\.)?([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/g)) {
        const callName = call[1] || "";
        if (["event", "stopPropagation", "preventDefault", "if", "typeof", "void"].includes(callName)) continue;
        const candidate = parse(`${callName}(${call[2] || ""})`);
        if (candidate) { parsed = candidate; break; }
      }
    }
    if (parsed && HANDLERS[parsed.fn]) {
      HANDLERS[parsed.fn]!(parsed.args, target, view);
    }
  }
}

export function installLegacyActions() {
  if (installed) return;
  installed = true;
  // Inline-`onerror`-Ausdrücke der Captures rufen withAvatarRevision(...)
  // als Window-Funktion auf (z. B. Avatar-Vorschau-Fallback).
  (window as unknown as Record<string, unknown>).withAvatarRevision = cleanAvatarUrl;
  const inputTimers = new WeakMap<HTMLElement, number>();
  document.addEventListener(
    "change",
    (ev) => {
      const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>("[data-legacy-change], [onchange]");
      if (!target) return;
      if (target.getAttribute("onchange")) return;
      const raw = target.getAttribute("data-legacy-change") || "";
      if (raw) dispatchLegacyStatement(raw, target, ev);
    },
    true,
  );
  document.addEventListener(
    "input",
    (ev) => {
      const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>("[data-legacy-input], [oninput]");
      if (!target) return;
      if (target.getAttribute("oninput")) return;
      const raw = target.getAttribute("data-legacy-input") || "";
      if (!raw) return;
      const prev = inputTimers.get(target);
      if (prev) window.clearTimeout(prev);
      const tid = window.setTimeout(() => dispatchLegacyStatement(raw, target, ev), 90);
      inputTimers.set(target, tid);
    },
    true,
  );
  document.addEventListener(
    "submit",
    (ev) => {
      const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>("[data-legacy-submit], [onsubmit]");
      if (!target) return;
      const raw = target.getAttribute("data-legacy-submit") || target.getAttribute("onsubmit") || "";
      if (!raw) return;
      ev.preventDefault();
      dispatchLegacyStatement(raw, target, ev);
    },
    true,
  );
  // Audit A: SYNC-Buttons der generierten Views tragen kein Attribut.
  // Bekannte Refresh-Pfade der nativen Views auslösen, sonst ehrlich melden.
  document.addEventListener(
    "click",
    (ev) => {
      const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>(".archon-global-sync-btn");
      if (!btn) return;
      const view = btn.closest<HTMLElement>('[id^="view-"]') || document.body;
      const viewId = (view.id || "").toLowerCase();
      window.dispatchEvent(new CustomEvent("archon:view-sync", { detail: { viewId } }));
      if (viewId.includes("mission-control")) {
        dispatchLegacyStatement("fetchMissionControlData(true)", btn, ev);
        return;
      }
      if (viewId.includes("operation") || viewId.includes("kanban")) {
        window.dispatchEvent(new CustomEvent("archon:operations-refresh"));
        toast("Ansicht wird aktualisiert …");
        return;
      }
      if (viewId.includes("agent")) {
        window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
        toast("Ansicht wird aktualisiert …");
        return;
      }
      toast("Sync für diese Ansicht ist noch nicht verdrahtet (siehe Legacy-Backlog).");
    },
    true,
  );
  for (const dndType of ["dragover", "dragleave", "drop"] as const) {
    document.addEventListener(
      dndType,
      (ev) => {
        const attr = `data-legacy-${dndType}`;
        const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>(`[${attr}]`);
        if (!target) return;
        const raw = target.getAttribute(attr) || "";
        if (!raw) return;
        if (dndType === "dragover" || dndType === "drop") ev.preventDefault();
        dispatchLegacyStatement(raw, target, ev);
      },
      true,
    );
  }
  document.addEventListener(
    "click",
    (ev) => {
      const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>("[data-legacy-click], [onclick]");
      if (!target) return;
      const raw = target.getAttribute("data-legacy-click")
        || (target.getAttribute("onclick") ? `window.${target.getAttribute("onclick")}` : "");
      let parsed = parse(raw);
      if (parsed && ["if", "typeof", "void"].includes(parsed.fn)) parsed = null;
      if (!parsed && raw) {
        for (const call of raw.matchAll(/(?:window\.)?([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/g)) {
          const callName = call[1] || "";
          if (["event", "stopPropagation", "preventDefault", "if", "typeof"].includes(callName)) continue;
          const candidate = parse(`${callName}(${call[2] || ""})`);
          if (candidate) { parsed = candidate; break; }
        }
      }
      if (!parsed) return;
      const view = target.closest<HTMLElement>('[id^="view-"]') || document.body;

      const viewId = (view.id || "").replace(/^view-/, "");
      if (istDatenTab(parsed.fn, viewId)) return;

      // Projekt-Filter in OperationsData.tsx wird nativ per React-Listener bedient
      if (parsed.fn === "setProjectsFilter" || target.closest(".proj-filter-btn[data-filter]")) {
        return;
      }

      const direct = HANDLERS[parsed.fn];
      if (direct) {
        const ok = direct(parsed.args, target, view);
        ev.preventDefault();
        if (!ok) toast(`Noch nicht verdrahtet: ${parsed.fn}`);
        return;
      }
      // Wenn ein nachgeladenes Classic-Skript (z. B. css_live_studio.js -> toggleStudioGizmo)
      // die Funktion auf window bereitstellt und der Button ein echtes onclick-Attribut hat,
      // darf der native Browser-Handler direkt laufen statt von legacyActions blockiert zu werden.
      if (
        target.getAttribute("onclick") &&
        typeof (window as unknown as Record<string, unknown>)[parsed.fn] === "function"
      ) {
        return;
      }
      if (!target.getAttribute("onclick") && invokeWindowLegacyExpr(raw, target, ev)) {
        ev.preventDefault();
        return;
      }
      // Generische Gruppen vor dem generischen Button-Klick:
      if (/^copy/i.test(parsed.fn) && genericCopy(target, view)) { ev.preventDefault(); return; }
      if (/^(download|export)/i.test(parsed.fn) && genericDownload(parsed.fn, target, view)) { ev.preventDefault(); return; }
      if (/^(set|switch).*?(tab|subtab)/i.test(parsed.fn) && genericTabSwitch(view, parsed.args[0] || "")) { ev.preventDefault(); return; }
      if (/^toggle/i.test(parsed.fn) && /collapse|menu|box|panel|form|catalog/i.test(parsed.fn) && genericCollapse(target)) { ev.preventDefault(); return; }
      if (/^(clear|remove|collapse|expand|reset|restore|add|insert|focus|cds|undo|dismiss|select|print|applyselected|createnew|delete|sort|send|trigger.*(dictation|avatar)|apply.*preset|.*passwordvisibility)/i.test(parsed.fn)
        && genericDomAction(parsed.fn, parsed.args, target, view)) { ev.preventDefault(); return; }
      if (/^(set|filter|sort|switch)/i.test(parsed.fn)
        && /filter|mode|category|level|source|status|channel|direction|timeframe|interval|profile|language|view/i.test(parsed.fn)
        && genericFilter(view, parsed.args[0] || parsed.fn, target)) { ev.preventDefault(); return; }
      if (/^toggle/i.test(parsed.fn)
        && /trust|dictation|deployment|a11y|recording|archive|pause|favorite|gateway|mode|authorization|builder|view|enabled/i.test(parsed.fn)
        && genericSwitch(target, parsed.args[0] || "")) { ev.preventDefault(); return; }
      const dynamic = LEGACY_DYNAMIC_ENDPOINTS[parsed.fn];
      if (dynamic) {
        const rawId = dynamic.id === "profile"
          ? currentProfileId(view)
          : dynamic.id === "drawer"
            ? (document.getElementById("crm-contact-drawer")?.dataset.contactId || "")
            : dynamic.id === "task"
              ? currentTaskId(view)
              : (parsed.args[0] || "");
        if (!rawId) { toast(`${parsed.fn}: ID fehlt`); ev.preventDefault(); return; }
        const method = dynamic.method || "GET";
        const url = dynamic.url.replace("${id}", encodeURIComponent(rawId));
        const init: RequestInit = method === "GET" || method === "DELETE"
          ? { method }
          : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payloadFromDom(target, view)) };
        fetch(url, init)
          .then(async (r) => {
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
            toast(`${parsed.fn}: OK`);
          })
          .catch((e) => toast(`${parsed.fn} fehlgeschlagen: ${e.message}`));
        ev.preventDefault();
        return;
      }
      const endpoint = LEGACY_ENDPOINTS[parsed.fn];
      if (endpoint) {
        const method = endpoint.method || "GET";
        const init = method === "POST"
          ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payloadFromDom(target, view)) }
          : {};
        fetch(endpoint.url, init)
          .then(async (r) => {
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
            window.dispatchEvent(new CustomEvent("archon:legacy-endpoint", { detail: { fn: parsed.fn, url: endpoint.url, data: d } }));
            toast(`${parsed.fn}: OK`);
          })
          .catch((e) => toast(`${parsed.fn} fehlgeschlagen: ${e.message}`));
        ev.preventDefault();
        return;
      }
      const beforeLen = view.innerHTML.length;
      const beforeScroll = view.scrollTop;
      if (clickLike(view, candidates(parsed.fn, parsed.args[0] || ""), target)) {
        ev.preventDefault();
        // Wirkungsprüfung: ein Klick, der das DOM nicht verändert, ist ein
        // stiller Fehlschlag — sichtbar machen statt als erledigt zählen.
        window.setTimeout(() => {
          const changed =
            view.innerHTML.length !== beforeLen || view.scrollTop !== beforeScroll ||
            !!document.getElementById("archon-legacy-help");
          if (!changed) toast(`${parsed.fn} — Klick ohne Wirkung (noch nicht angeschlossen)`);
        }, 180);
        return;
      }
      if (/^close[A-Z_]/.test(parsed.fn)) {
        // Generisches Schließen für die generierten Dialoge: closeSystemSettingsModal,
        // closeSurePromptsModal, closeContextHelp, closeCreateApiKeyModal usw.
        window.dispatchEvent(new CustomEvent("archon:close-dialog"));
        ev.preventDefault();
        return;
      }
      if (/^toggle.*Fullscreen/i.test(parsed.fn)) {
        // Vollbild generisch: das Original toggled eine Klasse auf dem Dialog-
        // Card-Element. Inline-Styles halten den Zustand auch ohne Legacy-CSS.
        const card = target.closest<HTMLElement>('[id$="-card"], .os-modal')
          || document.getElementById("system-settings-modal-card");
        if (card) {
          const on = card.dataset.fullscreen === "1";
          card.dataset.fullscreen = on ? "" : "1";
          card.style.width = on ? "" : "100vw";
          card.style.height = on ? "" : "100vh";
          card.style.maxWidth = on ? "" : "100vw";
          card.style.maxHeight = on ? "" : "100vh";
          card.style.borderRadius = on ? "" : "0";
        }
        ev.preventDefault();
        return;
      }
      if (/^(select|pick)/i.test(parsed.fn) && parsed.args[0] && selectRow(view, parsed.args[0])) {
        ev.preventDefault();
        return;
      }
      if (/^open/i.test(parsed.fn)) {
        window.dispatchEvent(
          new CustomEvent("archon:open-dialog", { detail: { name: parsed.fn, args: parsed.args } }),
        );
        window.setTimeout(() => {
          if (!document.querySelector("[role=dialog]:not(.hidden)")) {
            toast(`${parsed.fn} — kein passender Dialog gefunden`);
          }
        }, 400);
        ev.preventDefault();
        return;
      }
      ev.preventDefault();
      toast(`Noch nicht verdrahtet: ${parsed.fn}`);
      console.info("[legacy-action] offen:", raw);
    },
    true,
  );
}
