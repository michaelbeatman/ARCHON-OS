/* Corporate & Mandanten nativ (P1g, 13.12.2026) — ersetzt die generierte
 * Capture-Tab. Vertrag: static/js/corporate_controller.js.
 *
 * GET /api/corporate/companies → {companies:[...]}
 * GET /api/corporate/companies/{id} → Firmendetail (nested/flach)
 * POST /api/corporate/companies/{id}/set-active
 * POST /api/corporate/companies ← Stammdaten-Payload
 * GET|POST /api/corporate/template-layout ← {template_type, company_id, layout}
 * POST /api/corporate/render-template → {html, data_sufficient, status, compliance, placeholders}
 * POST /api/corporate/render-pdf → Blob (nur nach gültiger Vorschau)
 * GET /api/erp/documents?company_id=&limit=40 (Beleg-Verknüpfung)
 * GET /api/erp/entities?company_id= (Empfänger aus Adressstamm)
 *
 * Die Live-Vorschau wird in einer sandbox-iframe (srcDoc, keine Skripte)
 * gerendert statt per innerHTML wie das Classic-Original — Server-HTML
 * enthält Nutzdaten (Empfängername etc.), Skriptausführung ist damit
 * ausgeschlossen. Druck/PDF bleiben wie im Classic gesperrt, bis eine
 * datenhaltige Vorschau vorliegt (data_sufficient).
 *
 * ERP-Brücke: Der Beleg-Editor-Button in OperationsErpView setzt
 * sessionStorage-Intents (Tab + Dokument), das Modal startet dann direkt
 * auf dem Corporate-Tab und diese Komponente übernimmt das Dokument.
 */

import { useEffect, useRef, useState } from "react";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { HelpCircle } from "lucide-react";
import { Button } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { ERP_MODULE, useModuleEnabled } from "@/lib/modules";
import { useI18n } from "@/lib/i18n";
import { Banner, Busy, ErrorBanner, LoadingBlock } from "./SettingsKit";
import { toSettingsError, type SettingsError } from "./shared";

type Rec = Record<string, unknown>;

const asRec = (v: unknown): Rec => (v !== null && typeof v === "object" ? (v as Rec) : {});
const sStr = (r: Rec, k: string): string => (typeof r[k] === "string" ? (r[k] as string) : r[k] == null ? "" : String(r[k]));

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--ds-accent)]";
const labelCls = "mb-1 block text-xs font-medium text-[var(--ds-text-muted)]";

const TEMPLATE_TYPES = [
  { value: "letterhead", label: "DIN 5008 Geschäftsbrief (Briefkopf)" },
  { value: "offer", label: "Angebot (DIN 5008)" },
  { value: "order_confirmation", label: "Auftragsbestätigung (AB)" },
  { value: "invoice", label: "Ausgangsrechnung (§ 14 UStG)" },
  { value: "dunning", label: "Mahnung / Zahlungserinnerung" },
  { value: "nda", label: "Geheimhaltungsvereinbarung (NDA)" },
] as const;

const FONT_OPTIONS = [
  { value: "Inter, system-ui, sans-serif", label: "Inter (Modern & Klar)" },
  { value: "'Roboto', sans-serif", label: "Roboto" },
  { value: "'Segoe UI', system-ui, sans-serif", label: "Segoe UI" },
  { value: "'Times New Roman', serif", label: "Times New Roman (Klassisch)" },
  { value: "monospace", label: "Monospace (Code / Nerd)" },
];

const DOC_TYPE_MAP: Record<string, string> = {
  offer: "offer",
  ang: "offer",
  order: "order_confirmation",
  order_confirmation: "order_confirmation",
  ab: "order_confirmation",
  invoice: "invoice",
};

const DEFAULT_BODY =
  "Sehr geehrte Damen und Herren,\nwir freuen uns, Ihnen die aktuellen Fortschritte unseres autonomen Agentic Operating Systems vorstellen zu dürfen.\nGerne stehen wir für Rückfragen jederzeit zur Verfügung.\nMit besten Grüßen,";

interface ComplianceCheck {
  ok?: boolean;
  severity?: string;
  law?: string;
  label?: string;
  detail?: string;
}
interface Compliance {
  score_pct?: number;
  passed_count?: number;
  total_count?: number;
  valid?: boolean;
  checks?: ComplianceCheck[];
}

function hexForPicker(v: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v : "#ef233c";
}

export function SettingsCorporateTab() {
  const { t } = useI18n();
  const erpEnabled = useModuleEnabled(ERP_MODULE);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<SettingsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [subtab, setSubtab] = useState<"master" | "templates">("master");

  // Unternehmen
  const [companies, setCompanies] = useState<Rec[]>([]);
  const [companyId, setCompanyId] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [savingCompany, setSavingCompany] = useState(false);

  // Stammdaten-Formular
  const [name, setName] = useState("");
  const [legal, setLegal] = useState("");
  const [slogan, setSlogan] = useState("");
  const [street, setStreet] = useState("");
  const [zip, setZip] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("Deutschland");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [web, setWeb] = useState("");
  const [court, setCourt] = useState("");
  const [hrb, setHrb] = useState("");
  const [directors, setDirectors] = useState("");
  const [vatid, setVatid] = useState("");
  const [taxnum, setTaxnum] = useState("");
  const [smallbiz, setSmallbiz] = useState(false);
  const [bankname, setBankname] = useState("");
  const [iban, setIban] = useState("");
  const [bic, setBic] = useState("");
  const [primary, setPrimary] = useState("#ef233c");
  const [secondary, setSecondary] = useState("#06b6d4");
  const [logo, setLogo] = useState("/static/archon_os_logo.png");
  const [font, setFont] = useState(FONT_OPTIONS[0]?.value ?? "Inter, system-ui, sans-serif");

  // Vorlagen-Studio
  const [tplType, setTplType] = useState<string>("letterhead");
  const [erpDocs, setErpDocs] = useState<Rec[]>([]);
  const [erpDocId, setErpDocId] = useState("");
  const [crmEntities, setCrmEntities] = useState<Rec[]>([]);
  const [recName, setRecName] = useState("Musterempfänger GmbH");
  const [recContact, setRecContact] = useState("Herrn Max Mustermann");
  const [recStreet, setRecStreet] = useState("Musterweg 42");
  const [recCity, setRecCity] = useState("10115 Berlin");
  const [subject, setSubject] = useState("Projekt-Update Archon OS 2026");
  const [body, setBody] = useState(DEFAULT_BODY);
  const [invNum, setInvNum] = useState("RE-2026-001");
  const [invDue, setInvDue] = useState("14.11.2026");
  const [dunningLevel, setDunningLevel] = useState("1");
  const [dunningFee, setDunningFee] = useState("0.00");
  const [margin, setMargin] = useState("15");
  const [footerCols, setFooterCols] = useState("3");
  const [headerStyle, setHeaderStyle] = useState("bar");
  const [showLogo, setShowLogo] = useState(true);
  const [showGiro, setShowGiro] = useState(true);
  const [showFold, setShowFold] = useState(true);
  const [showBankFooter, setShowBankFooter] = useState(true);
  const [intro, setIntro] = useState("");
  const [outro, setOutro] = useState("");
  const [savingLayout, setSavingLayout] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [lastTplField, setLastTplField] = useState<"intro" | "outro" | "body">("intro");

  // Vorschau
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewAvailable, setPreviewAvailable] = useState(false);
  const [previewFailure, setPreviewFailure] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [compliance, setCompliance] = useState<Compliance | null>(null);
  const [placeholders, setPlaceholders] = useState<string[]>([
    "{{customer.name}}",
    "{{doc.due_date}}",
    "{{company.vat_id}}",
  ]);
  const [previewTick, setPreviewTick] = useState(0);
  const pendingDocRef = useRef<string>("");
  const companyIdRef = useRef("");

  useEffect(() => {
    companyIdRef.current = companyId;
  }, [companyId]);

  const populateCompany = (c: Rec) => {
    const addr = asRec(c.address);
    const cont = asRec(c.contact);
    const reg = asRec(c.registry);
    const tax = asRec(c.tax);
    const bank = asRec(c.bank);
    const des = asRec(c.design);
    setName(sStr(c, "name"));
    setLegal(sStr(c, "legal_form"));
    setSlogan(sStr(c, "slogan"));
    setStreet(sStr(addr, "street") || sStr(c, "street"));
    setZip(sStr(addr, "postal_code") || sStr(c, "zip_code"));
    setCity(sStr(addr, "city") || sStr(c, "city"));
    setCountry(sStr(addr, "country") || sStr(c, "country") || "Deutschland");
    setPhone(sStr(cont, "phone") || sStr(c, "phone"));
    setEmail(sStr(cont, "email") || sStr(c, "email"));
    setWeb(sStr(cont, "website") || sStr(c, "website"));
    setCourt(sStr(reg, "court") || sStr(c, "register_court"));
    setHrb(sStr(reg, "number") || sStr(c, "register_number"));
    setDirectors(sStr(reg, "managing_directors") || sStr(c, "managing_director"));
    setVatid(sStr(tax, "vat_id") || sStr(c, "vat_id"));
    setTaxnum(sStr(tax, "tax_number") || sStr(c, "tax_number"));
    setSmallbiz(tax.small_business === true || c.small_business_regulation === true);
    setBankname(sStr(bank, "bank_name") || sStr(c, "bank_name"));
    setIban(sStr(bank, "iban") || sStr(c, "iban"));
    setBic(sStr(bank, "bic") || sStr(c, "bic"));
    setPrimary(sStr(des, "primary_color") || sStr(c, "primary_color") || "#ef233c");
    setSecondary(sStr(des, "secondary_color") || sStr(c, "secondary_color") || "#06b6d4");
    setLogo(sStr(des, "logo_url") || sStr(c, "logo_url") || "/static/archon_os_logo.png");
    const f = sStr(des, "font_family") || sStr(c, "font_family");
    if (f) setFont(f);
  };

  const loadCompanyDetails = async (id: string, fallbackList?: Rec[]) => {
    try {
      const res = await fetch(`/api/corporate/companies/${encodeURIComponent(id)}`);
      if (res.ok) {
        populateCompany((await res.json()) as Rec);
        return;
      }
      const fb = (fallbackList ?? companies).find((c) => sStr(c, "id") === id);
      if (fb) populateCompany(fb);
    } catch {
      const fb = (fallbackList ?? companies).find((c) => sStr(c, "id") === id);
      if (fb) populateCompany(fb);
    }
  };

  const loadCompanies = async (): Promise<Rec[]> => {
    try {
      const data = await apiFetch<Rec>("/api/corporate/companies");
      const list = Array.isArray(data.companies) ? (data.companies as Rec[]) : [];
      setCompanies(list);
      const active = list.find((c) => c.is_active === true) ?? list[0];
      if (active) {
        const aid = sStr(active, "id");
        setCompanyId(aid);
        await loadCompanyDetails(aid, list);
      }
      return list;
    } catch (err) {
      setError(toSettingsError(err, t("view.corporate.load_failed", "Firmen konnten nicht geladen werden.")));
      return [];
    }
  };

  const loadErpDocs = async (cid: string) => {
    if (!erpEnabled) return;
    try {
      const tenant = (window as unknown as { activeTenantId?: string }).activeTenantId || "";
      const useCid = tenant || cid;
      const q = useCid ? `?company_id=${encodeURIComponent(useCid)}&limit=40` : "?limit=40";
      const data = await apiFetch<Rec>(`/api/erp/documents${q}`);
      const items = Array.isArray(data.items) ? data.items : Array.isArray(data.documents) ? data.documents : Array.isArray(data) ? (data as unknown as Rec[]) : [];
      setErpDocs(items as Rec[]);
    } catch {
      setErpDocs([]);
    }
  };

  const loadCrmEntities = async (cid: string) => {
    if (!erpEnabled) return;
    try {
      const data = await apiFetch<Rec>(`/api/erp/entities?company_id=${encodeURIComponent(cid || "archon-systems")}`);
      const list = Array.isArray(data.entities) ? data.entities : Array.isArray(data.items) ? data.items : [];
      setCrmEntities(list as Rec[]);
    } catch {
      setCrmEntities([]);
    }
  };

  const loadLayout = async (type: string, cid: string) => {
    try {
      const q = `?template_type=${encodeURIComponent(type || "letterhead")}${cid ? `&company_id=${encodeURIComponent(cid)}` : ""}`;
      const res = await fetch(`/api/corporate/template-layout${q}`);
      if (!res.ok) return;
      const data = (await res.json()) as Rec;
      const layout = asRec(data.layout);
      if (!Object.keys(layout).length) return;
      setMargin(String((layout.margin_mm as number) ?? 15));
      setFooterCols(String((layout.footer_columns as number) ?? 3));
      setHeaderStyle(sStr(layout, "header_style") || "bar");
      setShowLogo(layout.show_logo !== false);
      setShowGiro(layout.show_girocode !== false);
      setShowFold(layout.show_fold_marks !== false);
      setShowBankFooter(layout.show_bank_footer !== false);
      setIntro(sStr(layout, "intro_text"));
      setOutro(sStr(layout, "outro_text"));
      setDunningLevel(String((layout.dunning_level as number) || 1));
      setDunningFee(Number((layout.dunning_fee as number) || 0).toFixed(2));
    } catch {
      /* Layout-Defaults bleiben stehen (Classic-Parität) */
    }
  };

  // Initial: ERP-Brücken-Intent (sessionStorage) + Stammdaten laden
  useEffect(() => {
    let alive = true;
    try {
      const pending = sessionStorage.getItem("archon:pending-template-doc");
      if (pending) {
        sessionStorage.removeItem("archon:pending-template-doc");
        pendingDocRef.current = pending;
        setSubtab("templates");
      }
      const pendingSub = sessionStorage.getItem("archon:pending-template-subtab");
      if (pendingSub === "templates") {
        sessionStorage.removeItem("archon:pending-template-subtab");
        setSubtab("templates");
      }
    } catch {
      /* sessionStorage nicht verfügbar */
    }
    (async () => {
      const list = await loadCompanies();
      if (!alive) return;
      const cid = companyIdRef.current;
      await Promise.all([loadErpDocs(cid || sStr(list[0] ?? {}, "id")), loadCrmEntities(cid), loadLayout("letterhead", cid)]);
      if (alive) setIsLoading(false);
    })();
    return () => {
      alive = false;
    };
    // nur beim Mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pending-Dokument aus der ERP-Brücke übernehmen, sobald Belege da sind
  useEffect(() => {
    const pending = pendingDocRef.current;
    if (!pending || erpDocs.length === 0) return;
    applyDocSelection(pending);
    pendingDocRef.current = "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erpDocs]);

  // Layout bei Typ-/Firmenwechsel neu laden
  useEffect(() => {
    if (isLoading) return;
    void loadLayout(tplType, companyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tplType, companyId]);

  const collectLayout = () => ({
    margin_mm: parseInt(margin, 10) || 15,
    footer_columns: parseInt(footerCols, 10) || 3,
    header_style: headerStyle || "bar",
    show_logo: showLogo,
    show_girocode: showGiro,
    show_fold_marks: showFold,
    show_bank_footer: showBankFooter,
    intro_text: intro,
    outro_text: outro,
    dunning_level: parseInt(dunningLevel, 10) || 1,
    dunning_fee: parseFloat(dunningFee) || 0,
  });

  const buildPayload = () => {
    const custom: Rec = {
      recipient_name: recName,
      recipient_contact: recContact,
      recipient_street: recStreet,
      recipient_city: recCity,
      subject,
      body_text: body,
      invoice_num: invNum,
      offer_num: invNum,
      order_num: invNum,
      dunning_num: invNum,
      due_date: invDue,
      strict_live_data: true,
      layout: collectLayout(),
    };
    if (erpDocId) custom.document_id = erpDocId;
    return { template_type: tplType, company_id: companyId || undefined, custom };
  };

  // Live-Vorschau (debounced, Classic: bei jeder Eingabe)
  useEffect(() => {
    if (isLoading) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      setPreviewBusy(true);
      setPreviewAvailable(false);
      let failure = t("view.corporate.preview_unreachable", "API nicht erreichbar");
      try {
        const res = await fetch("/api/corporate/render-template", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildPayload()),
          signal: ctrl.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as Rec;
          if (Array.isArray(data.placeholders) && data.placeholders.length) {
            setPlaceholders((data.placeholders as unknown[]).map(String).slice(0, 6).map((x) => `{{${x}}}`));
          }
          if (data.compliance) setCompliance(data.compliance as Compliance);
          if (typeof data.html === "string" && data.html && data.data_sufficient !== false && data.status !== "error") {
            setPreviewHtml(data.html);
            setPreviewAvailable(true);
            setPreviewFailure(null);
            setPreviewBusy(false);
            return;
          }
          failure = typeof data.error_code === "string" ? data.error_code : t("view.corporate.preview_no_data", "Keine vollständigen Daten (data_sufficient=false)");
        } else {
          failure = `HTTP ${res.status}`;
        }
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          failure = err instanceof Error ? err.message : failure;
        } else {
          return;
        }
      }
      setPreviewHtml(null);
      setPreviewFailure(failure);
      setPreviewBusy(false);
    }, 450);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
    // buildPayload wird bewusst aus dem aktuellen State gebaut
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isLoading,
    previewTick,
    tplType,
    companyId,
    erpDocId,
    recName,
    recContact,
    recStreet,
    recCity,
    subject,
    body,
    invNum,
    invDue,
    dunningLevel,
    dunningFee,
    margin,
    footerCols,
    headerStyle,
    showLogo,
    showGiro,
    showFold,
    showBankFooter,
    intro,
    outro,
    t,
  ]);

  const selectCompany = async (id: string) => {
    setCompanyId(id);
    await loadCompanyDetails(id);
    try {
      await fetch(`/api/corporate/companies/${encodeURIComponent(id)}/set-active`, { method: "POST" });
    } catch {
      /* Classic setzt aktiv ohne Fehlerpfad — Anzeige bleibt konsistent */
    }
    void loadErpDocs(id);
    void loadCrmEntities(id);
  };

  const saveCompany = async () => {
    setSavingCompany(true);
    setError(null);
    setNotice(null);
    const payload = {
      id: companyId || undefined,
      name: name.trim(),
      legal_form: legal.trim(),
      slogan: slogan.trim(),
      address: {
        street: street.trim(),
        postal_code: zip.trim(),
        city: city.trim(),
        country: country.trim() || "Deutschland",
      },
      contact: { phone: phone.trim(), email: email.trim(), website: web.trim() },
      registry: { court: court.trim(), number: hrb.trim(), managing_directors: directors.trim() },
      tax: { vat_id: vatid.trim(), tax_number: taxnum.trim(), small_business: smallbiz },
      bank: { bank_name: bankname.trim(), iban: iban.trim(), bic: bic.trim() },
      design: {
        primary_color: primary.trim() || "#ef233c",
        secondary_color: secondary.trim() || "#06b6d4",
        logo_url: logo.trim(),
        font_family: font || "Inter",
      },
    };
    try {
      const r = await fetch("/api/corporate/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = (await r.json()) as Rec;
      const saved = asRec(data.company);
      if (sStr(saved, "id")) setCompanyId(sStr(saved, "id"));
      await loadCompanies();
      setNotice(t("view.corporate.saved", "✓ Gespeichert!"));
      setPreviewTick((n) => n + 1);
    } catch (err) {
      setError(toSettingsError(err, t("view.corporate.save_failed", "Firma konnte nicht gespeichert werden.")));
    } finally {
      setSavingCompany(false);
    }
  };

  const createCompany = async () => {
    const n = newName.trim();
    if (!n) return;
    setSavingCompany(true);
    try {
      const res = await fetch("/api/corporate/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: n,
          legal_form: "GmbH",
          slogan: "",
          address: { street: "", postal_code: "", city: "", country: "Deutschland" },
          contact: { phone: "", email: "", website: "" },
          registry: { court: "", number: "", managing_directors: "" },
          tax: { vat_id: "", tax_number: "", small_business: false },
          bank: { bank_name: "", iban: "", bic: "" },
          design: { primary_color: "#2563eb", secondary_color: "#38bdf8", logo_url: "" },
        }),
      });
      const data = (await res.json()) as Rec;
      const created = asRec(data.company);
      setNewOpen(false);
      setNewName("");
      await loadCompanies();
      const nid = sStr(created, "id");
      if (nid) await selectCompany(nid);
      setNotice(t("view.corporate.created", "Unternehmen angelegt."));
    } catch (err) {
      setError(toSettingsError(err, t("view.corporate.create_failed", "Unternehmen konnte nicht angelegt werden.")));
    } finally {
      setSavingCompany(false);
    }
  }

  const applyDocSelection = (docId: string) => {
    setErpDocId(docId);
    if (!docId) return;
    const doc = erpDocs.find((d) => sStr(d, "id") === docId);
    if (!doc) return;
    const mapped = DOC_TYPE_MAP[sStr(doc, "doc_type").toLowerCase()] || "invoice";
    setTplType(mapped);
    if (sStr(doc, "entity_name")) setRecName(sStr(doc, "entity_name"));
    setInvNum(sStr(doc, "doc_number") || sStr(doc, "id"));
    const due = sStr(doc, "due_date");
    if (due) setInvDue(due.slice(0, 10));
  };

  const applyCrmEntity = (entityId: string) => {
    if (!entityId) return;
    const ent = crmEntities.find((e) => sStr(e, "id") === entityId);
    if (!ent) return;
    setRecName(sStr(ent, "display_name") || sStr(ent, "name") || sStr(ent, "id"));
    const st = sStr(ent, "street");
    if (st) setRecStreet(st);
    const zipCity = [sStr(ent, "postal_code") || sStr(ent, "zip_code"), sStr(ent, "city")].filter(Boolean).join(" ");
    if (zipCity) setRecCity(zipCity);
  };

  const insertPlaceholder = (token: string) => {
    const targetId =
      lastTplField === "outro" ? "tmpl-input-outro" : lastTplField === "body" ? "tmpl-input-body" : "tmpl-input-intro";
    const el = document.getElementById(targetId) as HTMLTextAreaElement | null;
    const setter = lastTplField === "outro" ? setOutro : lastTplField === "body" ? setBody : setIntro;
    const current = lastTplField === "outro" ? outro : lastTplField === "body" ? body : intro;
    const start = el && typeof el.selectionStart === "number" ? el.selectionStart : current.length;
    const end = el && typeof el.selectionEnd === "number" ? el.selectionEnd : current.length;
    setter(current.slice(0, start) + token + current.slice(end));
    window.setTimeout(() => {
      const again = document.getElementById(targetId) as HTMLTextAreaElement | null;
      if (again) {
        again.focus();
        const pos = start + token.length;
        try {
          again.setSelectionRange(pos, pos);
        } catch {
          /* ignore */
        }
      }
    }, 30);
  };

  const saveLayout = async () => {
    setSavingLayout(true);
    setError(null);
    try {
      const r = await fetch("/api/corporate/template-layout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ template_type: tplType, company_id: companyId || undefined, layout: collectLayout() }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setNotice(t("view.corporate.layout_saved", "Formular-Vorlage gespeichert."));
    } catch (err) {
      setError(toSettingsError(err, t("view.corporate.layout_save_failed", "Vorlage konnte nicht gespeichert werden.")));
    } finally {
      setSavingLayout(false);
    }
  };

  const printPreview = () => {
    if (!previewAvailable || !previewHtml) {
      setError(toSettingsError(new Error(t("view.corporate.print_blocked", "Drucken gesperrt: keine gültige Vorschau mit echten Daten.")), t("view.corporate.print_blocked", "Drucken gesperrt: keine gültige Vorschau mit echten Daten.")));
      return;
    }
    const w = window.open("", "_blank");
    if (!w) return;
    w.opener = null;
    w.document.write(
      `<!DOCTYPE html><html><head><title>${t("view.corporate.print_title", "Ausdruck - Vorlage")}</title><style>@page { margin: 15mm; size: A4; } body { margin: 0; padding: 0; background: #fff; }</style></head><body>${previewHtml}</body></html>`,
    );
    w.document.close();
    w.onload = () => {
      w.focus();
      w.print();
    };
  };

  const downloadPdf = async () => {
    if (!previewAvailable) {
      setError(toSettingsError(new Error(t("view.corporate.pdf_blocked", "PDF-Export gesperrt: keine gültige Vorschau mit echten Daten.")), t("view.corporate.pdf_blocked", "PDF-Export gesperrt: keine gültige Vorschau mit echten Daten.")));
      return;
    }
    setPdfBusy(true);
    setError(null);
    try {
      const payload = buildPayload();
      const res = await fetch("/api/corporate/render-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(t("view.corporate.pdf_rejected", "PDF-Export abgelehnt (HTTP {status}).", { status: res.status }));
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `archon-${invNum || tplType}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      setError(toSettingsError(err, t("view.corporate.pdf_failed", "PDF konnte nicht erstellt werden.")));
    } finally {
      setPdfBusy(false);
    }
  };

  const isCommercial = ["invoice", "offer", "order_confirmation", "dunning"].includes(tplType);

  return (
    <div id="settings-tab-corporate" className="h-full space-y-3 overflow-y-auto pr-1 text-xs">
      {error && <ErrorBanner error={error} t={t} />}
      {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}

      <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h4 id="corporate-main-title" className="text-sm font-extrabold tracking-tight text-[var(--foreground)]">
                {t("view.corporate.title", "Corporate & Mandanten")}
              </h4>
              <button
                type="button"
                onClick={() => openContextHelp("corporate")}
                title={t("view.corporate.title_help", "Hilfe zu Corporate & Mandanten")}
                aria-label={t("view.corporate.title_help", "Hilfe zu Corporate & Mandanten")}
                className="flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--ds-text-muted)] transition hover:bg-[var(--secondary)] hover:text-[var(--ds-text-secondary)]"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-0.5 text-xs text-[var(--ds-text-muted)]">
              {t("view.corporate.subtitle", "Unternehmensdaten, Corporate Design & Rechtssichere Vorlagen")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2">
          <div className="flex items-center gap-1">
            <button
              id="tab-btn-corp-master"
              type="button"
              onClick={() => setSubtab("master")}
              className={`cursor-pointer border-b-2 px-3 py-1.5 text-xs font-semibold transition ${
                subtab === "master" ? "border-[var(--ds-accent)] text-[var(--ds-accent)] dark:text-[var(--ds-accent)]" : "border-transparent text-[var(--ds-text-muted)] hover:text-[var(--foreground)]"
              }`}
            >
              {t("view.corporate.tab_master", "Stammdaten & Design")}
            </button>
            <button
              id="tab-btn-corp-templates"
              type="button"
              onClick={() => {
                setSubtab("templates");
                setPreviewTick((n) => n + 1);
              }}
              className={`cursor-pointer border-b-2 px-3 py-1.5 text-xs font-medium transition ${
                subtab === "templates" ? "border-[var(--ds-accent)] text-[var(--ds-accent)] dark:text-[var(--ds-accent)]" : "border-transparent text-[var(--ds-text-muted)] hover:text-[var(--foreground)]"
              }`}
            >
              {t("view.corporate.tab_templates", "Formulare & Vorlagen-Studio")}
            </button>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="hidden font-mono font-sans! text-xs text-[var(--ds-text-muted)] sm:inline">
                {t("view.corporate.company_label", "Unternehmen:")}
              </span>
              <select
                id="corp-company-select"
                value={companyId}
                disabled={isLoading}
                onChange={(e) => void selectCompany(e.target.value)}
                className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-xs font-semibold focus:ring-1 focus:ring-[var(--ds-accent)] focus:outline-none"
              >
                {companies.length === 0 && <option value="archon-systems">Archon Systems GmbH (Standard)</option>}
                {companies.map((c) => (
                  <option key={sStr(c, "id")} value={sStr(c, "id")}>
                    {sStr(c, "name")}
                    {c.is_active === true ? t("view.corporate.company_active_suffix", " (Aktiv)") : ""}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => setNewOpen((v) => !v)}
              title={t("view.corporate.title_new_company", "Weiteres Unternehmen oder Tochtergesellschaft anlegen")}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-xs font-medium transition hover:bg-[var(--secondary)]"
            >
              + {t("view.corporate.btn_new", "Neu")}
            </button>
            <Button id="btn-save-corporate" size="sm" variant="primary" onClick={() => void saveCompany()} disabled={savingCompany || isLoading}>
              <Busy pending={savingCompany}>{t("view.corporate.btn_save", "Speichern")}</Busy>
            </Button>
          </div>
        </div>
        {newOpen && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-2">
            <input
              type="text"
              value={newName}
              placeholder={t("view.corporate.new_company_prompt", "Name des neuen Unternehmens / der Tochtergesellschaft")}
              className={`${inputCls} min-w-0 flex-1`}
              disabled={savingCompany}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void createCompany();
              }}
            />
            <Button size="sm" variant="primary" onClick={() => void createCompany()} disabled={savingCompany || !newName.trim()}>
              <Busy pending={savingCompany}>{t("view.corporate.create_company", "Anlegen")}</Busy>
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setNewOpen(false)}>
              {t("view.corporate.cancel", "Abbrechen")}
            </Button>
          </div>
        )}
      </div>

      {isLoading ? (
        <LoadingBlock t={t} />
      ) : subtab === "master" ? (
        <div id="corp-subview-master" className="space-y-4">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                <span className="text-xs font-bold tracking-wider uppercase">{t("view.corporate.card_master_title", "Unternehmens-Stammdaten")}</span>
                <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{t("view.corporate.card_master_sub", "Rechtsform & Sitz")}</span>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-2">
                  <label className={labelCls} htmlFor="corp-input-name">{t("view.corporate.field_name", "Firmenname (offiziell)")}</label>
                  <input id="corp-input-name" type="text" className={inputCls} placeholder="z. B. Archon Systems GmbH" value={name} disabled={savingCompany} onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="corp-input-legal">{t("view.corporate.field_legal", "Rechtsform")}</label>
                  <input id="corp-input-legal" type="text" className={inputCls} placeholder="GmbH, AG, UG..." value={legal} disabled={savingCompany} onChange={(e) => setLegal(e.target.value)} />
                </div>
              </div>
              <div>
                <label className={labelCls} htmlFor="corp-input-slogan">{t("view.corporate.field_slogan", "Unternehmens-Slogan / Claim")}</label>
                <input id="corp-input-slogan" type="text" className={inputCls} placeholder="Autonomous Agentic Operating System" value={slogan} disabled={savingCompany} onChange={(e) => setSlogan(e.target.value)} />
              </div>
              <div className="grid grid-cols-3 gap-2.5 pt-1">
                <div className="col-span-2">
                  <label className={labelCls} htmlFor="corp-input-street">{t("view.corporate.field_street", "Straße & Hausnummer")}</label>
                  <input id="corp-input-street" type="text" className={inputCls} placeholder="Friedrichstraße 123" value={street} disabled={savingCompany} onChange={(e) => setStreet(e.target.value)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="corp-input-zip">{t("view.corporate.field_zip", "PLZ")}</label>
                  <input id="corp-input-zip" type="text" className={inputCls} placeholder="10117" value={zip} disabled={savingCompany} onChange={(e) => setZip(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className={labelCls} htmlFor="corp-input-city">{t("view.corporate.field_city", "Stadt / Ort")}</label>
                  <input id="corp-input-city" type="text" className={inputCls} placeholder="Berlin" value={city} disabled={savingCompany} onChange={(e) => setCity(e.target.value)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="corp-input-country">{t("view.corporate.field_country", "Land")}</label>
                  <input id="corp-input-country" type="text" className={inputCls} placeholder="Deutschland" value={country} disabled={savingCompany} onChange={(e) => setCountry(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2.5 border-t border-[var(--border)]/60 pt-1">
                <div>
                  <label className={labelCls} htmlFor="corp-input-phone">{t("view.corporate.field_phone", "Telefon")}</label>
                  <input id="corp-input-phone" type="text" className={inputCls} placeholder="+49 30 123456" value={phone} disabled={savingCompany} onChange={(e) => setPhone(e.target.value)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="corp-input-email">{t("view.corporate.field_email", "E-Mail")}</label>
                  <input id="corp-input-email" type="text" className={inputCls} placeholder="kontakt@firma.de" value={email} disabled={savingCompany} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="corp-input-web">{t("view.corporate.field_web", "Website")}</label>
                  <input id="corp-input-web" type="text" className={inputCls} placeholder="https://firma.de" value={web} disabled={savingCompany} onChange={(e) => setWeb(e.target.value)} />
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                <span className="text-xs font-bold tracking-wider uppercase">{t("view.corporate.card_registry_title", "Handelsregister & Steuern")}</span>
                <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{t("view.corporate.card_registry_sub", "HGB & UStG konform")}</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className={labelCls} htmlFor="corp-input-court">{t("view.corporate.field_court", "Registergericht")}</label>
                  <input id="corp-input-court" type="text" className={inputCls} placeholder="Amtsgericht Charlottenburg" value={court} disabled={savingCompany} onChange={(e) => setCourt(e.target.value)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="corp-input-hrb">{t("view.corporate.field_hrb", "Handelsregisternummer")}</label>
                  <input id="corp-input-hrb" type="text" className={inputCls} placeholder="HRB 248910 B" value={hrb} disabled={savingCompany} onChange={(e) => setHrb(e.target.value)} />
                </div>
              </div>
              <div>
                <label className={labelCls} htmlFor="corp-input-directors">{t("view.corporate.field_directors", "Vertretungsberechtigte Geschäftsführer")}</label>
                <input id="corp-input-directors" type="text" className={inputCls} placeholder="Michael Mustermann, Dr. Anna Schmidt" value={directors} disabled={savingCompany} onChange={(e) => setDirectors(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className={labelCls} htmlFor="corp-input-vatid">{t("view.corporate.field_vatid", "Umsatzsteuer-ID (USt-IdNr.)")}</label>
                  <input id="corp-input-vatid" type="text" className={`${inputCls} font-mono font-sans!`} placeholder="DE345678901" value={vatid} disabled={savingCompany} onChange={(e) => setVatid(e.target.value)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="corp-input-taxnum">{t("view.corporate.field_taxnum", "Steuernummer")}</label>
                  <input id="corp-input-taxnum" type="text" className={`${inputCls} font-mono font-sans!`} placeholder="30/215/12345" value={taxnum} disabled={savingCompany} onChange={(e) => setTaxnum(e.target.value)} />
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2 pt-1">
                <input id="corp-check-smallbiz" type="checkbox" className="cursor-pointer rounded border-[var(--ds-border)] accent-[var(--ds-accent)]" checked={smallbiz} disabled={savingCompany} onChange={(e) => setSmallbiz(e.target.checked)} />
                <span className="cursor-pointer text-xs select-none">{t("view.corporate.field_smallbiz", "Kleinunternehmer nach § 19 UStG (keine Umsatzsteuer ausweisen)")}</span>
              </label>
              <div className="space-y-2 border-t border-[var(--border)]/60 pt-2">
                <div className="text-xs font-bold">{t("view.corporate.card_bank_title", "Geschäftskonto / Bankverbindung")}</div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className={labelCls} htmlFor="corp-input-bankname">{t("view.corporate.field_bankname", "Bankname")}</label>
                    <input id="corp-input-bankname" type="text" className={inputCls} placeholder="Deutsche Bank Berlin" value={bankname} disabled={savingCompany} onChange={(e) => setBankname(e.target.value)} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="corp-input-iban">{t("view.corporate.field_iban", "IBAN")}</label>
                    <input id="corp-input-iban" type="text" className={`${inputCls} font-mono font-sans!`} placeholder="DE89 1007 0000 0123 4567 89" value={iban} disabled={savingCompany} onChange={(e) => setIban(e.target.value)} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="corp-input-bic">{t("view.corporate.field_bic", "BIC / SWIFT")}</label>
                    <input id="corp-input-bic" type="text" className={`${inputCls} font-mono font-sans!`} placeholder="DEUTDEDDBER" value={bic} disabled={savingCompany} onChange={(e) => setBic(e.target.value)} />
                  </div>
                </div>
              </div>
            </div>

            <div className="col-span-1 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs md:col-span-2">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                <span className="text-xs font-bold tracking-wider uppercase">{t("view.corporate.card_design_title", "Corporate Design & Farbpalette")}</span>
                <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{t("view.corporate.card_design_sub", "Visuelle Identität")}</span>
              </div>
              <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-4">
                <div>
                  <label className={labelCls} htmlFor="corp-input-primary">{t("view.corporate.field_primary_color", "Primärfarbe (Markenfarbe)")}</label>
                  <div className="flex items-center gap-2">
                    <input id="corp-picker-primary" type="color" value={hexForPicker(primary)} disabled={savingCompany} onChange={(e) => setPrimary(e.target.value)} className="h-8 w-8 cursor-pointer rounded border border-[var(--border)]" />
                    <input id="corp-input-primary" type="text" className="w-24 rounded border border-[var(--border)] bg-[var(--secondary)] px-2 py-1 font-mono font-sans! text-xs" value={primary} disabled={savingCompany} onChange={(e) => setPrimary(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label className={labelCls} htmlFor="corp-input-secondary">{t("view.corporate.field_secondary_color", "Sekundärfarbe")}</label>
                  <div className="flex items-center gap-2">
                    <input id="corp-picker-secondary" type="color" value={hexForPicker(secondary)} disabled={savingCompany} onChange={(e) => setSecondary(e.target.value)} className="h-8 w-8 cursor-pointer rounded border border-[var(--border)]" />
                    <input id="corp-input-secondary" type="text" className="w-24 rounded border border-[var(--border)] bg-[var(--secondary)] px-2 py-1 font-mono font-sans! text-xs" value={secondary} disabled={savingCompany} onChange={(e) => setSecondary(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label className={labelCls} htmlFor="corp-input-logo">{t("view.corporate.field_logo", "Firmenlogo (URL / Pfad)")}</label>
                  <input id="corp-input-logo" type="text" className={inputCls} placeholder="/static/img/logo.png" value={logo} disabled={savingCompany} onChange={(e) => setLogo(e.target.value)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="corp-select-font">{t("view.corporate.field_font", "Schriftart (Typografie)")}</label>
                  <select id="corp-select-font" value={font} disabled={savingCompany} onChange={(e) => setFont(e.target.value)} className={`${inputCls} cursor-pointer`}>
                    {FONT_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                    {font && !FONT_OPTIONS.some((o) => o.value === font) && <option value={font}>{font}</option>}
                  </select>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div id="corp-subview-templates" className="flex h-full flex-col gap-4 md:flex-row">
          <div className="flex w-full shrink-0 flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 md:w-80 lg:w-96">
            <div>
              <label className={labelCls} htmlFor="tmpl-select-type">{t("view.corporate.field_template", "Vorlage auswählen")}</label>
              <select id="tmpl-select-type" value={tplType} onChange={(e) => setTplType(e.target.value)} className={`${inputCls} cursor-pointer font-semibold`}>
                {TEMPLATE_TYPES.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div hidden={!erpEnabled} className="space-y-1.5 rounded-lg border border-[color-mix(in_srgb,var(--ds-accent)_25%,transparent)] bg-[var(--ds-accent)]/5 p-2.5">
              <div className="flex items-center justify-between">
                <label htmlFor="tmpl-select-erp-doc" className="text-xs font-bold tracking-wider text-[var(--ds-accent)] uppercase">
                  {t("view.corporate.field_erp_doc", "ERP-Beleg verknüpfen")}
                </label>
                <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{t("view.corporate.badge_live_sync", "Live-Sync")}</span>
              </div>
              <select id="tmpl-select-erp-doc" value={erpDocId} onChange={(e) => applyDocSelection(e.target.value)} className={`${inputCls} cursor-pointer`}>
                <option value="">{t("view.corporate.opt_erp_doc_placeholder", "-- Optional: Live-Beleg aus ERP laden --")}</option>
                {erpDocs.map((d) => (
                  <option key={sStr(d, "id")} value={sStr(d, "id")}>
                    {sStr(d, "doc_number") || sStr(d, "id")} · {sStr(d, "entity_name") || "-"} ({Number(d.amount_gross || 0).toFixed(2)} €)
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">{t("view.corporate.recipient_title", "Empfänger / Vertragspartner")}</span>
                <span hidden={!erpEnabled} className="font-mono font-sans! text-xs text-[var(--ds-accent)]">{t("view.corporate.recipient_badge", "Live-CRM")}</span>
              </div>
              <div hidden={!erpEnabled}>
                <label className="block text-xs text-[var(--ds-text-muted)]" htmlFor="tmpl-select-crm-entity">
                  {t("view.corporate.field_crm_pick", "Aus Adressstamm (Mandanten-DB) übernehmen")}
                </label>
                <select id="tmpl-select-crm-entity" defaultValue="" onChange={(e) => applyCrmEntity(e.target.value)} className={`${inputCls} cursor-pointer font-semibold`}>
                  <option value="">{t("view.corporate.opt_crm_placeholder", "-- Adresse aus CRM wählen --")}</option>
                  {crmEntities.map((e2) => (
                    <option key={sStr(e2, "id")} value={sStr(e2, "id")}>
                      {sStr(e2, "display_name") || sStr(e2, "name") || sStr(e2, "id")}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--ds-text-muted)]" htmlFor="tmpl-input-rec-name">{t("view.corporate.field_rec_name", "Firma / Name")}</label>
                <input id="tmpl-input-rec-name" type="text" className={inputCls} value={recName} onChange={(e) => setRecName(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs text-[var(--ds-text-muted)]" htmlFor="tmpl-input-rec-contact">{t("view.corporate.field_rec_contact", "Zu Händen / Ansprechpartner")}</label>
                <input id="tmpl-input-rec-contact" type="text" className={inputCls} value={recContact} onChange={(e) => setRecContact(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-[var(--ds-text-muted)]" htmlFor="tmpl-input-rec-street">{t("view.corporate.field_rec_street", "Straße & Nr.")}</label>
                  <input id="tmpl-input-rec-street" type="text" className={inputCls} value={recStreet} onChange={(e) => setRecStreet(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs text-[var(--ds-text-muted)]" htmlFor="tmpl-input-rec-city">{t("view.corporate.field_rec_city", "PLZ & Ort")}</label>
                  <input id="tmpl-input-rec-city" type="text" className={inputCls} value={recCity} onChange={(e) => setRecCity(e.target.value)} />
                </div>
              </div>
            </div>

            {!isCommercial ? (
              <div id="tmpl-controls-letter" className="space-y-2">
                <div>
                  <label className="block text-xs font-medium text-[var(--ds-text-muted)]" htmlFor="tmpl-input-subject">{t("view.corporate.field_subject", "Betreffzeile")}</label>
                  <input id="tmpl-input-subject" type="text" className={inputCls} value={subject} onChange={(e) => setSubject(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ds-text-muted)]" htmlFor="tmpl-input-body">{t("view.corporate.field_body", "Nachrichtentext")}</label>
                  <textarea
                    id="tmpl-input-body"
                    rows={6}
                    placeholder={t("view.corporate.ph_body", "Sehr geehrte Damen und Herren...")}
                    className={`${inputCls} font-sans`}
                    value={body}
                    onFocus={() => setLastTplField("body")}
                    onChange={(e) => setBody(e.target.value)}
                  />
                </div>
              </div>
            ) : (
              <div id="tmpl-controls-invoice" className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-[var(--ds-text-muted)]" htmlFor="tmpl-input-inv-num">{t("view.corporate.field_inv_num", "Rechnungs-Nr.")}</label>
                    <input id="tmpl-input-inv-num" type="text" className={`${inputCls} font-mono font-sans!`} value={invNum} onChange={(e) => setInvNum(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--ds-text-muted)]" htmlFor="tmpl-input-inv-due">{t("view.corporate.field_inv_due", "Zahlungsziel")}</label>
                    <input id="tmpl-input-inv-due" type="text" className={inputCls} value={invDue} onChange={(e) => setInvDue(e.target.value)} />
                  </div>
                </div>
                {tplType === "dunning" && (
                  <div id="tmpl-controls-dunning" className="grid grid-cols-2 gap-2 rounded border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--ds-warning)] dark:text-[var(--ds-warning)]" htmlFor="tmpl-dunning-level">{t("view.corporate.field_dunning_level", "Mahnstufe")}</label>
                      <select id="tmpl-dunning-level" value={dunningLevel} onChange={(e) => setDunningLevel(e.target.value)} className={`${inputCls} cursor-pointer`}>
                        <option value="1">{t("view.corporate.opt_dun_1", "1 · Erinnerung (0 €)")}</option>
                        <option value="2">{t("view.corporate.opt_dun_2", "2 · 2. Mahnung (§ 288 BGB)")}</option>
                        <option value="3">{t("view.corporate.opt_dun_3", "3 · Letzte Mahnung")}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--ds-warning)] dark:text-[var(--ds-warning)]" htmlFor="tmpl-dunning-fee">{t("view.corporate.field_dunning_fee", "Mahngebühr (€)")}</label>
                      <input id="tmpl-dunning-fee" type="number" step="0.50" min="0" className={`${inputCls} font-mono font-sans!`} value={dunningFee} onChange={(e) => setDunningFee(e.target.value)} />
                    </div>
                  </div>
                )}
                <div className="text-xs text-[var(--ds-text-muted)]">
                  {t("view.corporate.hint_auto_items", "Standard-Leistungsposten werden automatisch aus dem Mandantenkatalog berechnet (19% MwSt. bzw. § 19 UStG).")}
                </div>
              </div>
            )}

            <div className="space-y-2.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/40 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">{t("view.corporate.layout_title", "Layout, Blöcke & Platzhalter")}</span>
                <Button size="sm" variant="primary" onClick={() => void saveLayout()} disabled={savingLayout} className="bg-emerald-600 hover:bg-emerald-500">
                  <Busy pending={savingLayout}>{t("view.corporate.btn_save_layout", "Vorlage speichern")}</Busy>
                </Button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs text-[var(--ds-text-muted)]" htmlFor="tmpl-layout-margin">{t("view.corporate.field_margin_mm", "Rand (mm)")}</label>
                  <input id="tmpl-layout-margin" type="number" min="8" max="30" className={`${inputCls} font-mono font-sans!`} value={margin} onChange={(e) => setMargin(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs text-[var(--ds-text-muted)]" htmlFor="tmpl-layout-footer-cols">{t("view.corporate.field_footer_cols", "Fußzeile")}</label>
                  <select id="tmpl-layout-footer-cols" value={footerCols} onChange={(e) => setFooterCols(e.target.value)} className={`${inputCls} cursor-pointer`}>
                    <option value="3">{t("view.corporate.opt_cols_3", "3 Spalten")}</option>
                    <option value="2">{t("view.corporate.opt_cols_2", "2 Spalten")}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[var(--ds-text-muted)]" htmlFor="tmpl-layout-header-style">{t("view.corporate.field_header_style", "Kopfzeile")}</label>
                  <select id="tmpl-layout-header-style" value={headerStyle} onChange={(e) => setHeaderStyle(e.target.value)} className={`${inputCls} cursor-pointer`}>
                    <option value="bar">{t("view.corporate.opt_hdr_bar", "CI-Balken")}</option>
                    <option value="minimal">{t("view.corporate.opt_hdr_min", "Minimal")}</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" id="tmpl-layout-show-logo" checked={showLogo} onChange={(e) => setShowLogo(e.target.checked)} />
                  <span>{t("view.corporate.opt_show_logo", "Firmenlogo")}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" id="tmpl-layout-show-girocode" checked={showGiro} onChange={(e) => setShowGiro(e.target.checked)} />
                  <span>{t("view.corporate.opt_show_girocode", "GiroCode EPC-QR")}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" id="tmpl-layout-show-foldmarks" checked={showFold} onChange={(e) => setShowFold(e.target.checked)} />
                  <span>{t("view.corporate.opt_show_foldmarks", "DIN-Falzmarken")}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" id="tmpl-layout-show-bankfooter" checked={showBankFooter} onChange={(e) => setShowBankFooter(e.target.checked)} />
                  <span>{t("view.corporate.opt_show_bankfooter", "Bank-Fußzeile")}</span>
                </label>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs text-[var(--ds-text-muted)]" htmlFor="tmpl-input-intro">{t("view.corporate.field_intro_block", "Einleitung / Zusatzblock")}</label>
                  <div id="tmpl-placeholder-chips" className="flex flex-wrap gap-1">
                    {placeholders.map((tok) => (
                      <button
                        key={tok}
                        type="button"
                        onClick={() => insertPlaceholder(tok)}
                        className="cursor-pointer rounded border border-[var(--border)] bg-[var(--card)] px-1.5 py-0.5 font-mono font-sans! text-xs hover:border-[var(--ds-accent)]"
                      >
                        {tok}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  id="tmpl-input-intro"
                  rows={2}
                  placeholder={t("view.corporate.ph_intro_block", "Optionaler Einleitungstext mit {{customer.name}}...")}
                  className={inputCls}
                  value={intro}
                  onFocus={() => setLastTplField("intro")}
                  onChange={(e) => setIntro(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--ds-text-muted)]" htmlFor="tmpl-input-outro">{t("view.corporate.field_outro_block", "Schlusssatz / Steuer-Hinweis")}</label>
                <textarea
                  id="tmpl-input-outro"
                  rows={2}
                  placeholder={t("view.corporate.ph_outro_block", "Optionaler Schlusstext z.B. Reverse-Charge / Skonto...")}
                  className={inputCls}
                  value={outro}
                  onFocus={() => setLastTplField("outro")}
                  onChange={(e) => setOutro(e.target.value)}
                />
              </div>
            </div>

            <div id="tmpl-ustg-compliance-panel" className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/30 p-2.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>{t("view.corporate.ustg_check_title", "§ 14 UStG Pflichtfeld-Prüfung")}</span>
                <span
                  id="tmpl-ustg-badge"
                  className={`rounded px-1.5 py-0.5 font-mono font-sans! text-xs ${compliance?.valid ? "bg-[var(--ds-bg-subtle)] text-[var(--ds-success)]" : "bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)]"}`}
                >
                  {compliance ? `${Number(compliance.score_pct ?? 0)}% (${compliance.passed_count || 0}/${compliance.total_count || 0})` : "--%"}
                </span>
              </div>
              <ul id="tmpl-ustg-check-list" className="space-y-1 text-xs text-[var(--ds-text-muted)]">
                {(compliance?.checks ?? []).map((chk, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <span className={chk.ok ? "shrink-0 font-bold text-[var(--ds-success)]" : chk.severity === "error" ? "shrink-0 font-bold text-[var(--ds-danger)]" : "shrink-0 font-bold text-[var(--ds-warning)]"}>
                      {chk.ok ? "✓" : chk.severity === "error" ? "✗" : "!"}
                    </span>
                    <span title={chk.detail || ""}>
                      {chk.law}: {chk.label}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-auto flex gap-2 border-t border-[var(--border)] pt-3">
              <Button size="sm" variant="primary" onClick={printPreview} disabled={!previewAvailable} className="flex-1">
                {t("view.corporate.btn_print", "Drucken / PDF")}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void downloadPdf()} disabled={!previewAvailable || pdfBusy}>
                <Busy pending={pdfBusy}>{t("view.corporate.btn_pdf_download", "A4-PDF")}</Busy>
              </Button>
            </div>
          </div>

          <div className={`flex flex-1 flex-col items-center gap-3 overflow-y-auto rounded-xl bg-[var(--ds-bg-subtle)] p-4 ${fullscreen ? "fixed inset-0 z-[70] overflow-y-auto" : ""}`}>
            <div className="flex w-full max-w-[850px] justify-end">
              <button
                type="button"
                id="btn-corp-template-fullscreen"
                onClick={() => setFullscreen((v) => !v)}
                className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 font-mono font-sans! text-xs font-bold shadow-2xs transition hover:bg-[var(--secondary)]"
              >
                <span id="btn-corp-template-fullscreen-label">{fullscreen ? t("view.corporate.btn_exit_fullscreen", "Vollbild schließen") : t("view.corporate.btn_fullscreen", "Vollbild")}</span>
              </button>
            </div>
            {previewBusy && <p className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{t("view.corporate.preview_loading", "Aktualisiere Vorschau …")}</p>}
            <div id="tmpl-preview-container" className="w-full max-w-[850px] transition-all">
              {previewHtml ? (
                <iframe title={t("view.corporate.preview_title", "Vorlagen-Vorschau")} sandbox="" srcDoc={previewHtml} className="min-h-[620px] w-full rounded-lg border border-[var(--border)] bg-[var(--ds-bg-surface)]" />
              ) : (
                <div data-preview-state="unavailable" style={{ background: "#fff1f2", borderLeft: "4px solid #e11d48", padding: "18px", color: "#9f1239" }}>
                  <strong>{t("view.corporate.preview_unavailable", "Vorschau nicht verfügbar")}</strong>
                  <br />
                  {previewFailure || t("view.corporate.preview_unreachable", "API nicht erreichbar")}
                  <br />
                  {t("view.corporate.preview_no_doc", "Kein Dokument erstellt — Empfänger- und Zahlungsdaten fehlen oder die API hat abgelehnt.")}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SettingsCorporateTab;
