/* Kontakt-Drawer nativ (P3, 14.12.2026) — ersetzt CrmContactDrawerView
 * (Capture-Dialog) + crm_studio.js-Drawer-Logik.
 *
 * Vertrag (crm_studio.js + backend/crm_service.py):
 * GET /api/crm/contacts/{id} → Detail inkl. messages/tags_list
 * PUT /api/crm/contacts/{id} ← voller Formular-Payload (+tags, rating, ansprechpartner_json)
 * DELETE /api/crm/contacts/{id}
 * POST /api/crm/contacts/{id}/messages ← {text, channel, direction:'outbound', sender:'Michael Keller'}
 * POST /api/voice/transcribe (FormData) → {text|transcript}; Browser-MediaRecorder, Stopp per Button
 * GET /api/crm/contacts/{id}/gdpr-export → JSON-Download (Art. 15/20)
 * POST /api/crm/contacts/{id}/gdpr-anonymize (Art. 17, Confirm)
 * POST /api/erp/documents {entity_id, company_id, doc_type, status:'draft', lines:[...]}
 * nur mit Server-Bestätigung (success + document.id) wird die Zeile
 * eingetragen und das DIN-PDF geöffnet (D-16 wie Classic).
 * GET /api/erp/documents/{id}/print?entity_name=&doc_type=&amount_net=
 *
 * Abweichungen zum Classic (bewusst): Ansprechpartner werden über die
 * Backend-Spalte ansprechpartner_json persistiert statt nur ins DOM
 * gehängt; der Nachrichten-Filter wirkt auch auf die Vollansicht;
 * Diktat ohne alert/confirm-Dialoge (Toggle-Button).
 */

import { LineIcon } from "@/components/ui/LineIcon";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { confirmAction, promptAction } from "@/components/ui/confirm";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Banner, Busy } from "../settings/SettingsKit";
import {
  asRec,
  DOC_ITEMS_FALLBACK,
  LEGAL_BASIS_DESCRIPTIONS,
  LEGAL_BASIS_OPTIONS,
  parsePersons,
  parseTags,
  PREISGRUPPE_OPTIONS,
  RETENTION_OPTIONS,
  ROLE_ASSIGN_OPTIONS,
  STATUS_OPTIONS,
  STEUERGEBIET_OPTIONS,
  ZAHLUNGSART_OPTIONS,
  initialsOf,
  sNum,
  sStr,
  type ContactPerson,
  type DocItemOption,
  type Rec,
} from "./shared";

export { STEUERGEBIET_OPTIONS };

type DrawerTab = "uebersicht" | "nachrichten" | "kaufmaennisch" | "vorgaenge" | "ansprechpartner" | "dsgvo";

const DRAWER_TABS: Array<{ id: DrawerTab; icon: string; label: string }> = [
  { id: "uebersicht", icon: "/static/img/cadre_icons/contact_uebersicht.png", label: "Übersicht" },
  { id: "nachrichten", icon: "/static/img/cadre_icons/contact_nachrichten.png", label: "Nachrichten" },
  { id: "kaufmaennisch", icon: "/static/img/cadre_icons/contact_kaufmaennisch.png", label: "Kaufmännisch" },
  { id: "vorgaenge", icon: "/static/img/cadre_icons/contact_vorgaenge.png", label: "Belege & Vorgänge" },
  { id: "ansprechpartner", icon: "/static/img/cadre_icons/contact_ansprechpartner.png", label: "Ansprechpartner" },
  { id: "dsgvo", icon: "/static/img/cadre_icons/contact_dsgvo.png", label: "DSGVO" },
];

const inputCls =
  "w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-page)] px-3 py-2 text-sm text-zinc-900 transition outline-none focus:border-[var(--ds-border)] ";
const inputClsSm =
  "w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 font-mono font-sans! text-xs text-zinc-900 ";
const labelCls = "mb-1.5 block text-xs font-bold tracking-wider text-[var(--ds-text-secondary)] uppercase ";
const labelClsSm = "mb-1 block text-xs font-bold text-[var(--ds-text-secondary)] ";

interface Fields {
  name: string;
  unternehmen: string;
  rolle: string;
  email: string;
  linkedin_url: string;
  telefon_1: string;
  region: string;
  telefon_2: string;
  Webseite: string;
  status: string;
  RollenVerteilungzuordnung: string;
  naechster_schritt: string;
  vernetzt_am: string;
  einladung_zurueckgezogen_am: string;
  naechster_termin: string;
  adresse: string;
  kommentar: string;
  LinkedInheader: string;
  Linkedin_info: string;
  debitor_nr: string;
  kreditor_nr: string;
  zahlungsart: string;
  zahlungsziel_tage: string;
  skonto_prozent: string;
  skonto_tage: string;
  kreditlimit: string;
  preisgruppe: string;
  bank_name: string;
  iban: string;
  bic: string;
  ust_id: string;
  steuernummer: string;
  steuergebiet: string;
  leitweg_id: string;
  dsgvo_legal_basis: string;
  dsgvo_opt_source: string;
  dsgvo_opt_in_datum: string;
  dsgvo_opt_out_date: string;
  dsgvo_retention_category: string;
}

const EMPTY_FIELDS: Fields = {
  name: "",
  unternehmen: "",
  rolle: "",
  email: "",
  linkedin_url: "",
  telefon_1: "",
  region: "",
  telefon_2: "",
  Webseite: "",
  status: "Vernetzt",
  RollenVerteilungzuordnung: "",
  naechster_schritt: "",
  vernetzt_am: "",
  einladung_zurueckgezogen_am: "",
  naechster_termin: "",
  adresse: "",
  kommentar: "",
  LinkedInheader: "",
  Linkedin_info: "",
  debitor_nr: "",
  kreditor_nr: "",
  zahlungsart: "Rechnung",
  zahlungsziel_tage: "14",
  skonto_prozent: "0",
  skonto_tage: "0",
  kreditlimit: "15000",
  preisgruppe: "Standard",
  bank_name: "",
  iban: "",
  bic: "",
  ust_id: "",
  steuernummer: "",
  steuergebiet: "Inland (19%)",
  leitweg_id: "",
  dsgvo_legal_basis: "art6_1_f",
  dsgvo_opt_source: "B2B Erstkontakt / LinkedIn",
  dsgvo_opt_in_datum: "",
  dsgvo_opt_out_date: "",
  dsgvo_retention_category: "commercial_10y",
};

interface DocRow {
  id: string;
  docNumber: string;
  docType: string;
  date: string;
  amountNet: number;
  amountGross: number;
  status: string;
}

function fmtEUR(n: number): string {
  return `${n.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

export function ContactDrawer({
  contactId,
  initialTab,
  onClose,
  onChanged,
}: {
  contactId: string;
  initialTab?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState<DrawerTab>(() => {
    if (initialTab === "messages" || initialTab === "nachrichten") return "nachrichten";
    if (initialTab && DRAWER_TABS.some((x) => x.id === initialTab)) return initialTab as DrawerTab;
    return "uebersicht";
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [contact, setContact] = useState<Rec | null>(null);
  const [fields, setFields] = useState<Fields>(EMPTY_FIELDS);
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [persons, setPersons] = useState<ContactPerson[]>([]);
  const [personFormOpen, setPersonFormOpen] = useState(false);
  const [personForm, setPersonForm] = useState<ContactPerson>({ name: "", role: "Einkauf", email: "", phone: "" });
  const [optEmail, setOptEmail] = useState(true);
  const [optPhone, setOptPhone] = useState(true);
  const [optPostal, setOptPostal] = useState(false);
  const [optOut, setOptOut] = useState(false);
  const [messages, setMessages] = useState<Rec[]>([]);
  const [msgFilter, setMsgFilter] = useState("all");
  const [composerText, setComposerText] = useState("");
  const [composerChannel, setComposerChannel] = useState("note");
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Dokumenten-Builder + Vorgänge
  const [docRows, setDocRows] = useState<DocRow[]>([]);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [docType, setDocType] = useState<"offer" | "order">("offer");
  const [docNumber, setDocNumber] = useState("");
  const [docItems, setDocItems] = useState<DocItemOption[]>(DOC_ITEMS_FALLBACK);
  const [docItemKey, setDocItemKey] = useState(DOC_ITEMS_FALLBACK[0]?.key ?? "");
  const [docQty, setDocQty] = useState("10");
  const [docBusy, setDocBusy] = useState(false);

  const setF = (key: keyof Fields, value: string) => setFields((prev) => ({ ...prev, [key]: value }));

  const populate = useCallback((c: Rec) => {
    const id = sStr(c, "id");
    const numOrStr = (v: unknown, dflt: string): string => (v === undefined || v === null ? dflt : String(v));
    setFields({
      ...EMPTY_FIELDS,
      name: sStr(c, "name"),
      unternehmen: sStr(c, "unternehmen"),
      rolle: sStr(c, "rolle"),
      email: sStr(c, "email"),
      linkedin_url: sStr(c, "linkedin_url"),
      telefon_1: sStr(c, "telefon_1"),
      region: sStr(c, "region"),
      telefon_2: sStr(c, "telefon_2"),
      Webseite: sStr(c, "Webseite") || sStr(c, "webseite"),
      status: sStr(c, "status") || "Vernetzt",
      RollenVerteilungzuordnung: sStr(c, "RollenVerteilungzuordnung"),
      naechster_schritt: sStr(c, "naechster_schritt"),
      vernetzt_am: sStr(c, "vernetzt_am").slice(0, 10),
      einladung_zurueckgezogen_am: sStr(c, "einladung_zurueckgezogen_am").slice(0, 10),
      naechster_termin: sStr(c, "naechster_termin"),
      adresse: sStr(c, "adresse"),
      kommentar: sStr(c, "kommentar"),
      LinkedInheader: sStr(c, "LinkedInheader"),
      Linkedin_info: sStr(c, "Linkedin_info"),
      debitor_nr: sStr(c, "debitor_nr") || `D-${id.slice(0, 6).toUpperCase()}`,
      kreditor_nr: sStr(c, "kreditor_nr"),
      zahlungsart: sStr(c, "zahlungsart") || "Rechnung",
      zahlungsziel_tage: numOrStr(c.zahlungsziel_tage, "14"),
      skonto_prozent: numOrStr(c.skonto_prozent, "0"),
      skonto_tage: numOrStr(c.skonto_tage, "0"),
      kreditlimit: numOrStr(c.kreditlimit, "15000"),
      preisgruppe: sStr(c, "preisgruppe") || "Standard",
      bank_name: sStr(c, "bank_name"),
      iban: sStr(c, "iban"),
      bic: sStr(c, "bic"),
      ust_id: sStr(c, "ust_id"),
      steuernummer: sStr(c, "steuernummer"),
      steuergebiet: sStr(c, "steuergebiet") || "Inland (19%)",
      leitweg_id: sStr(c, "leitweg_id"),
      dsgvo_legal_basis: sStr(c, "dsgvo_legal_basis") || "art6_1_f",
      dsgvo_opt_source: sStr(c, "dsgvo_opt_source") || "B2B Erstkontakt / LinkedIn",
      dsgvo_opt_in_datum: (sStr(c, "dsgvo_opt_in_datum") || sStr(c, "vernetzt_am")).slice(0, 10),
      dsgvo_opt_out_date: sStr(c, "dsgvo_opt_out_date").slice(0, 10),
      dsgvo_retention_category: sStr(c, "dsgvo_retention_category") || "commercial_10y",
    });
    const optOn = (v: unknown): boolean => v !== 0 && v !== false && v !== "0";
    setOptEmail(optOn(c.dsgvo_opt_email));
    setOptPhone(optOn(c.dsgvo_opt_phone));
    setOptPostal(c.dsgvo_opt_postal === true || c.dsgvo_opt_postal === 1);
    setOptOut(c.dsgvo_opt_out === true || c.dsgvo_opt_out === 1);
    setRating(parseInt(sStr(c, "rating"), 10) || 0);
    setTags(parseTags(c));
    setPersons(parsePersons(c));
    setMessages(Array.isArray(c.messages) ? (c.messages as Rec[]) : []);
    setAvatarBroken(false);
  }, []);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const c = await apiFetch<Rec>(`/api/crm/contacts/${encodeURIComponent(contactId)}`);
      setContact(c);
      populate(c);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [contactId, populate]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  // Vorgänge + Artikelstamm laden, sobald Kontakt/Entity bekannt ist
  useEffect(() => {
    if (!contact) return;
    const entityId = sStr(contact, "entity_id");
    const companyId = sStr(contact, "company_id") || "archon-systems";
    let alive = true;
    (async () => {
      if (entityId) {
        try {
          const data = await apiFetch<Rec>(`/api/erp/documents?company_id=${encodeURIComponent(companyId)}`);
          const items = Array.isArray(data.items) ? (data.items as Rec[]) : [];
          if (alive) {
            setDocRows(
              items
                .filter((d) => sStr(d, "entity_id") === entityId)
                .map((d) => ({
                  id: sStr(d, "id"),
                  docNumber: sStr(d, "doc_number") || sStr(d, "id"),
                  docType: sStr(d, "doc_type"),
                  date: (sStr(d, "created_at") || sStr(d, "date")).slice(0, 10),
                  amountNet: sNum(d, "amount_net"),
                  amountGross: sNum(d, "amount_gross"),
                  status: sStr(d, "status"),
                })),
            );
          }
        } catch {
          /* Vorgänge bleiben leer — Builder funktioniert trotzdem */
        }
      }
      try {
        const data = await apiFetch<Rec>(`/api/erp/items?company_id=${encodeURIComponent(companyId)}&item_type=all`);
        const items = Array.isArray(data.items) ? (data.items as Rec[]) : [];
        if (alive && items.length) {
          const opts: DocItemOption[] = items.map((it, i) => {
            const price = sNum(it, "sales_price_net") || 180;
            const title = sStr(it, "title") || "Dienstleistung";
            const unit = sStr(it, "unit") || "Std.";
            const no = sStr(it, "item_no");
            return {
              key: sStr(it, "id") || `item-${i}`,
              title,
              price,
              unit,
              label: `${no ? `${no} · ` : ""}${title} (${fmtEUR(price)} / ${unit})`,
            };
          });
          setDocItems(opts);
          setDocItemKey(opts[0]?.key ?? "");
        }
      } catch {
        /* Fallback-Positionen bleiben aktiv */
      }
    })();
    return () => {
      alive = false;
    };
  }, [contact]);

  // Escape schließt den Drawer (Classic-Verhalten)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Recorder beim Unmount stoppen
  useEffect(() => {
    return () => {
      try {
        recorderRef.current?.stop();
      } catch {
        /* bereits gestoppt */
      }
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const saveContact = async (overrides?: Partial<Fields>) => {
    if (!contact) return;
    const f = { ...fields, ...(overrides ?? {}) };
    setSaving(true);
    setActionError(null);
    const payload = {
      name: f.name.trim(),
      unternehmen: f.unternehmen.trim(),
      rolle: f.rolle.trim(),
      email: f.email.trim(),
      linkedin_url: f.linkedin_url.trim(),
      telefon_1: f.telefon_1.trim(),
      region: f.region.trim(),
      telefon_2: f.telefon_2.trim(),
      Webseite: f.Webseite.trim(),
      status: f.status,
      RollenVerteilungzuordnung: f.RollenVerteilungzuordnung,
      naechster_schritt: f.naechster_schritt.trim(),
      vernetzt_am: f.vernetzt_am,
      einladung_zurueckgezogen_am: f.einladung_zurueckgezogen_am,
      naechster_termin: f.naechster_termin,
      adresse: f.adresse,
      kommentar: f.kommentar,
      LinkedInheader: f.LinkedInheader,
      Linkedin_info: f.Linkedin_info,
      tags,
      rating,
      debitor_nr: f.debitor_nr.trim(),
      kreditor_nr: f.kreditor_nr.trim(),
      zahlungsart: f.zahlungsart,
      zahlungsziel_tage: parseInt(f.zahlungsziel_tage || "14", 10),
      skonto_prozent: parseFloat(f.skonto_prozent || "0"),
      skonto_tage: parseInt(f.skonto_tage || "0", 10),
      kreditlimit: parseFloat(f.kreditlimit || "0"),
      preisgruppe: f.preisgruppe,
      bank_name: f.bank_name.trim(),
      iban: f.iban.trim(),
      bic: f.bic.trim(),
      ust_id: f.ust_id.trim(),
      steuernummer: f.steuernummer.trim(),
      steuergebiet: f.steuergebiet,
      leitweg_id: f.leitweg_id.trim(),
      dsgvo_legal_basis: f.dsgvo_legal_basis || "art6_1_f",
      dsgvo_opt_email: optEmail ? 1 : 0,
      dsgvo_opt_phone: optPhone ? 1 : 0,
      dsgvo_opt_postal: optPostal ? 1 : 0,
      dsgvo_opt_source: f.dsgvo_opt_source,
      dsgvo_opt_in_datum: f.dsgvo_opt_in_datum,
      dsgvo_opt_out: optOut ? 1 : 0,
      dsgvo_opt_out_date: f.dsgvo_opt_out_date,
      dsgvo_retention_category: f.dsgvo_retention_category || "commercial_10y",
      ansprechpartner_json: JSON.stringify(persons),
    };
    try {
      const r = await fetch(`/api/crm/contacts/${encodeURIComponent(contactId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const updated = (await r.json()) as Rec;
      setContact(updated);
      if (overrides?.naechster_termin !== undefined) setF("naechster_termin", overrides.naechster_termin);
      setSavedFlash(true);
      window.setTimeout(() => setSavedFlash(false), 1500);
      onChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const addMessage = async (text: string, channel: string): Promise<boolean> => {
    try {
      const r = await fetch(`/api/crm/contacts/${encodeURIComponent(contactId)}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, channel, direction: "outbound", sender: "Michael Keller" }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const res = (await r.json()) as Rec;
      const msg = asRec(res.message);
      if (Object.keys(msg).length) setMessages((prev) => [msg, ...prev]);
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
      return false;
    }
  };

  const sendComposer = async () => {
    const text = composerText.trim();
    if (!text) {
      setActionError(t("view.crm.msg_empty", "Bitte geben Sie einen Nachrichtentext ein."));
      return;
    }
    if (await addMessage(text, composerChannel)) setComposerText("");
  };

  const toggleDictation = async () => {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setActionError(t("view.crm.dictation_unavailable", "Audio-Diktat nicht verfügbar: Dieser Browser unterstützt keine Audioaufnahme."));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        setRecording(false);
        stream.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
        recorderRef.current = null;
        const chunks = chunksRef.current;
        chunksRef.current = [];
        if (!chunks.length) {
          setActionError(t("view.crm.dictation_no_data", "Keine Audiodaten aufgenommen."));
          return;
        }
        try {
          const blob = new Blob(chunks, { type: chunks[0]?.type || "audio/webm" });
          const form = new FormData();
          form.append("file", blob, "diktat.webm");
          form.append("language", "de");
          const res = await fetch("/api/voice/transcribe", { method: "POST", body: form });
          if (!res.ok) throw new Error(`${t("view.crm.transcription_failed", "Transkription fehlgeschlagen")}: HTTP ${res.status}`);
          const data = (await res.json()) as Rec;
          const text = sStr(data, "text") || sStr(data, "transcript");
          if (!text.trim()) throw new Error(t("view.crm.transcription_empty", "Transkription war leer"));
          if (await addMessage(text.trim(), "note")) {
            setNotice(t("view.crm.dictation_saved", "Diktat transkribiert und als Notiz gespeichert."));
          }
        } catch (err) {
          setActionError(err instanceof Error ? err.message : String(err));
        }
      };
      recorder.start();
      setRecording(true);
      setNotice(t("view.crm.dictation_running", "Aufnahme läuft — erneut klicken zum Stoppen und Transkribieren."));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  };

  const scheduleFollowUp = async () => {
    const dateStr = await promptAction({
      title: t("view.crm.prompt_followup", "Follow-Up Termin planen (JJJJ-MM-TT):"),
      defaultValue: new Date().toISOString().slice(0, 10),
      inputType: "date",
      confirmLabel: t("common.save", "Speichern"),
    });
    if (dateStr) void saveContact({ naechster_termin: dateStr });
  };

  const scheduleGoogleCalendar = () => {
    const name = contact ? sStr(contact, "name") || t("view.crm.contact_fallback", "Kontakt") : t("view.crm.contact_fallback", "Kontakt");
    const title = encodeURIComponent(t("view.crm.meeting_with", "Meeting mit {name}", { name }));
    window.open(`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}`, "_blank", "noopener,noreferrer");
  };

  const deleteContact = async () => {
    const name = contact ? sStr(contact, "name") || t("view.crm.this_contact", "diesen Kontakt") : "";
    const ok = await confirmAction({
      title: t("view.crm.delete_title", "Kontakt löschen?"),
      description: t("view.crm.confirm_delete", "Möchten Sie {name} wirklich unwiderruflich aus dem CRM löschen?", { name }),
      confirmLabel: t("common.delete", "Löschen"),
      tone: "danger",
    });
    if (!ok) return;
    try {
      const r = await fetch(`/api/crm/contacts/${encodeURIComponent(contactId)}`, { method: "DELETE" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      onChanged();
      onClose();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  };

  const exportGdpr = async () => {
    try {
      const r = await fetch(`/api/crm/contacts/${encodeURIComponent(contactId)}/gdpr-export`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeName = (contact ? sStr(contact, "name") || "kontakt" : "kontakt").replace(/\s+/g, "_");
      a.download = `dsgvo_export_${contactId}_${safeName}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  };

  const anonymizeGdpr = async () => {
    const name = contact ? sStr(contact, "name") : "";
    const ok = await confirmAction({
      title: t("view.crm.anonymize_title", "Kontakt anonymisieren?"),
      description: t(
        "view.crm.confirm_anonymize",
        "Sind Sie sicher, dass Sie alle personenbezogenen Daten von \"{name}\" gemäß Art. 17 DSGVO unwiderruflich anonymisieren möchten?\n\nDiese Aktion kann nicht rückgängig gemacht werden.",
        { name },
      ),
      confirmLabel: t("view.crm.anonymize_action", "Anonymisieren"),
      tone: "danger",
    });
    if (!ok) return;
    try {
      const r = await fetch(`/api/crm/contacts/${encodeURIComponent(contactId)}/gdpr-anonymize`, { method: "POST" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setNotice(t("view.crm.anonymized", "Der Kontakt wurde erfolgreich gemäß Art. 17 DSGVO anonymisiert."));
      await loadDetail();
      onChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  };

  const addTag = () => {
    const tag = tagInput.replace(/#/g, "").replace(/,/g, "").trim();
    if (tag && !tags.includes(tag)) setTags((prev) => [...prev, tag]);
    setTagInput("");
  };

  const addPerson = () => {
    if (!personForm.name.trim()) return;
    setPersons((prev) => [...prev, { ...personForm, name: personForm.name.trim() }]);
    setPersonForm({ name: "", role: "Einkauf", email: "", phone: "" });
    setPersonFormOpen(false);
  };

  const openDocBuilder = (type: "offer" | "order") => {
    setDocType(type);
    const prefix = type === "offer" ? "ANG-2026" : "AB-2026";
    setDocNumber(`${prefix}-${Math.floor(1000 + Math.random() * 9000)}`);
    setBuilderOpen(true);
  };

  const selectedItem = useMemo(
    () => docItems.find((i) => i.key === docItemKey) ?? DOC_ITEMS_FALLBACK[0],
    [docItems, docItemKey],
  );
  const docPrice = selectedItem?.price ?? 180;
  const docQtyNum = parseFloat(docQty) || 1;
  const docNet = docPrice * docQtyNum;
  const docGross = docNet * 1.19;

  const openDocumentPdf = (docKey: string, type: string, amountNet: number, entityName: string) => {
    const name = entityName || (contact ? sStr(contact, "unternehmen") || sStr(contact, "name") : "") || t("view.crm.default_customer", "Kunde");
    let url = `/api/erp/documents/${encodeURIComponent(docKey)}/print?entity_name=${encodeURIComponent(name)}`;
    if (type) url += `&doc_type=${encodeURIComponent(type)}`;
    if (amountNet) url += `&amount_net=${encodeURIComponent(String(amountNet))}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const submitDocument = async () => {
    const entityId = contact ? sStr(contact, "entity_id") : "";
    if (!entityId) {
      setActionError(t("view.crm.doc_entity_missing", "Kein Geschäftspartner zugeordnet – Beleg kann nicht angelegt werden."));
      return;
    }
    const title = selectedItem?.title ?? "Dienstleistung / Projektleistungen";
    setDocBusy(true);
    setActionError(null);
    try {
      const r = await fetch("/api/erp/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity_id: entityId,
          company_id: (contact ? sStr(contact, "company_id") : "") || undefined,
          doc_type: docType === "offer" ? "offer" : "order",
          status: "draft",
          lines: [
            {
              title,
              description: title,
              unit: "Pauschal",
              quantity: docQtyNum,
              unit_price_net: docPrice,
              tax_rate_pct: 19,
            },
          ],
        }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const result = (await r.json()) as Rec;
      const saved = asRec(result.document);
      if (result.success !== true || !sStr(saved, "id")) {
        throw new Error(t("view.crm.doc_not_confirmed", "Beleg wurde nicht vom Server bestätigt"));
      }
      const docId = sStr(saved, "id");
      const todayDe = new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
      setDocRows((prev) => [
        {
          id: docId,
          docNumber: sStr(saved, "doc_number") || docId,
          docType: sStr(saved, "doc_type") || (docType === "offer" ? "offer" : "order"),
          date: todayDe,
          amountNet: docNet,
          amountGross: docGross,
          status: sStr(saved, "status") || "draft",
        },
        ...prev,
      ]);
      setBuilderOpen(false);
      openDocumentPdf(docId, docType === "offer" ? "offer" : "order_confirmation", docNet, contact ? sStr(contact, "unternehmen") || sStr(contact, "name") : "");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setDocBusy(false);
    }
  };

  const filteredMessages = useMemo(() => {
    if (msgFilter === "all") return messages;
    return messages.filter((m) => {
      const ch = (sStr(m, "channel") || sStr(m, "type") || "linkedin").toLowerCase();
      if (msgFilter === "meeting") return ch === "meeting" || ch === "audio";
      return ch === msgFilter.toLowerCase();
    });
  }, [messages, msgFilter]);

  const messageCard = (m: Rec, idx: number) => {
    const ch = (sStr(m, "channel") || sStr(m, "type") || "linkedin").toLowerCase();
    const senderRaw = sStr(m, "sender");
    const isOutbound =
      sStr(m, "direction") === "outbound" ||
      senderRaw.toLowerCase().includes("ich") ||
      senderRaw.toLowerCase() === "me" ||
      senderRaw.toLowerCase().includes("keller");
    let borderCol = "border-[var(--ds-border)]";
    let headerBg = "bg-[#E0F2FE] text-[#0369A1] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-text-secondary)]";
    let chIcon = "🗩";
    let chName = "LinkedIn";
    if (ch === "email") {
      borderCol = "border-[var(--ds-border)]";
      headerBg = "bg-[#FFEDD5] text-[#C2410C] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-warning)]";
      chIcon = "✉️";
      chName = t("view.crm.channel_email", "E-Mail");
    } else if (ch === "note") {
      borderCol = "border-[var(--ds-border)]";
      headerBg = "bg-[#D1FAE5] text-[#047857] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-success)]";
      chIcon = "📝";
      chName = t("view.crm.channel_note", "Notiz");
    } else if (ch === "meeting" || ch === "audio") {
      borderCol = "border-[var(--ds-border)]";
      headerBg = "bg-[#FFE4E6] text-[#BE123C] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-danger)]";
      chIcon = "🎙️";
      chName = t("view.crm.channel_audio", "Audio-Diktat");
    }
    const displaySender = isOutbound
      ? `${chName} · ${t("view.crm.sender_self", "Ich")}`
      : `${chName} · ${senderRaw || (contact ? sStr(contact, "name") : t("view.crm.contact_fallback", "Kontakt"))}`;
    return (
      <div key={idx} className={`mb-3 overflow-hidden rounded-xl border-2 bg-[var(--ds-bg-surface)] shadow-xs ${borderCol}`}>
        <div className={`flex items-center justify-between border-b border-[var(--ds-border)] px-4 py-2 text-xs font-semibold ${headerBg}`}>
          <div className="flex items-center gap-1.5">
            <span>{chIcon}</span>
            <span>{displaySender}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono font-sans! text-xs text-[var(--ds-text-secondary)] ">{sStr(m, "date") || sStr(m, "timestamp")}</span>
            <span className={m.isStarred === true ? "text-[var(--ds-warning)]" : "text-xs text-[var(--ds-text-muted)]"}>⭐</span>
          </div>
        </div>
        <div className="p-4 font-sans text-xs leading-relaxed whitespace-pre-line text-zinc-800 ">{sStr(m, "text")}</div>
      </div>
    );
  };

  const msgFilterPills = (prefix: string) =>
    ([
      ["all", t("view.crm.filter_all", "Alle")],
      ["linkedin", "LinkedIn"],
      ["email", t("view.crm.filter_email", "E-Mail")],
      ["meeting", t("view.crm.filter_meeting", "Treffen")],
      ["note", t("view.crm.filter_notes", "Notizen")],
    ] as Array<[string, string]>).map(([id, label]) => (
      <button
        key={`${prefix}-${id}`}
        type="button"
        onClick={() => setMsgFilter(id)}
        className={`shrink-0 cursor-pointer rounded-full px-3 py-1 font-mono font-sans! text-xs transition ${
          msgFilter === id
            ? "bg-accent-main font-bold text-white shadow-xs"
            : "border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] font-semibold text-[var(--ds-text-secondary)] hover:bg-[var(--ds-bg-subtle)] "
        }`}
      >
        {label}
      </button>
    ));

  const dictationButtons = (compact = false) => (
    <>
      <button
        type="button"
        onClick={() => void toggleDictation()}
        title={t("view.crm.dictation_title", "Echte Audioaufnahme via Browser-Mikrofon; Transkript wird als Kontaktnotiz gespeichert.")}
        className={`flex cursor-pointer items-center gap-1.5 rounded-xl font-bold text-white shadow-xs transition ${
          compact ? "border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2.5 py-1 text-xs text-[var(--ds-danger)] hover:bg-[var(--ds-bg-subtle)] dark:border-[var(--ds-border)] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-danger)]" : "bg-rose-600 px-3 py-1.5 text-xs hover:bg-rose-700"
        }`}
      >
        <span>🎙️</span>
        <span>{recording ? t("view.crm.dictation_stop", "⏹ Stopp & transkribieren") : t("view.crm.dictation_audio", "Audio-Diktat")}</span>
      </button>
      {!compact && (
        <button
          type="button"
          onClick={() => void toggleDictation()}
          title={t("view.crm.dictation_title", "Echte Audioaufnahme via Browser-Mikrofon; Transkript wird als Kontaktnotiz gespeichert.")}
          className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
        >
          <span>👥</span>
          <span>{recording ? t("view.crm.dictation_stop", "⏹ Stopp & transkribieren") : t("view.crm.dictation_meeting", "Meeting-Diktat")}</span>
        </button>
      )}
    </>
  );

  const avatarUrl = contact ? sStr(contact, "avatar_url") || sStr(contact, "profilbild") : "";
  const titleName = contact ? sStr(contact, "name") || t("view.crm.unknown_name", "Unbekannt") : "";
  const linkedinHref = fields.linkedin_url
    ? fields.linkedin_url.startsWith("http")
      ? fields.linkedin_url
      : `https://${fields.linkedin_url}`
    : "";
  const webHref = fields.Webseite ? (fields.Webseite.startsWith("http") ? fields.Webseite : `https://${fields.Webseite}`) : "";
  const legalDesc = LEGAL_BASIS_DESCRIPTIONS[fields.dsgvo_legal_basis] || fields.dsgvo_legal_basis;

  const F = (key: keyof Fields): string => fields[key] ?? "";
  const setFld =
    (key: keyof Fields) =>
    (e: { target: { value: string } }) =>
      setF(key, e.target.value);

  return (
    <div
      className="fixed inset-0 z-50 flex cursor-pointer items-stretch justify-center overflow-hidden px-4 py-0 font-sans archon-modal-shade md:px-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="crm-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="relative flex h-full max-h-screen w-full max-w-[1350px] cursor-default flex-col overflow-hidden border-x border-[var(--ds-border)] bg-[var(--ds-bg-surface)] text-zinc-900 shadow-2xl "
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex h-20 shrink-0 items-center justify-between gap-4 border-b border-[var(--ds-border)] bg-[var(--ds-bg-page)] px-6 ">
          <div className="flex min-w-0 max-w-[310px] shrink-0 items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] font-mono font-sans! text-base font-bold text-[var(--ds-success)] shadow-sm">
              {avatarUrl && !avatarBroken ? (
                <img
                  src={avatarUrl}
                  alt=""
                  className="h-full w-full object-cover"
                  onError={() => setAvatarBroken(true)}
                />
              ) : (
                <span id="crm-drawer-initials">{contact ? sStr(contact, "initials") || initialsOf(sStr(contact, "name")) : "??"}</span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 id="crm-drawer-title" className="truncate text-base font-black tracking-tight">
                  {titleName || t("view.crm.contact_name_placeholder", "Kontaktname")}
                </h2>
                <a
                  href={`https://www.google.com/search?q=${encodeURIComponent(titleName)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full p-1 text-[var(--ds-text-muted)] transition hover:text-[var(--ds-text-secondary)] dark:hover:text-zinc-200"
                  title={t("view.crm.google_search_title", "Auf Google suchen")}
                >
                  🔍
                </a>
              </div>
              <p className="truncate font-mono font-sans! text-xs text-[var(--ds-text-muted)] ">
                {t("view.crm.contact_id_label", "ID: {id}", { id: contactId })}
              </p>
            </div>
          </div>
          <div className="flex h-full shrink-0 items-center gap-1 overflow-x-auto overflow-y-hidden py-0.5 sm:gap-2">
            {DRAWER_TABS.map((dt) => (
              <button
                key={dt.id}
                type="button"
                id={`cd-tabbtn-${dt.id}`}
                onClick={() => setTab(dt.id)}
                title={dt.label}
                className={`flex h-[72px] min-w-[54px] cursor-pointer flex-col items-center justify-between rounded-none border-0 bg-transparent px-1 py-1 shadow-none transition-transform duration-150 select-none hover:scale-105 sm:min-w-[62px] ${
                  tab === dt.id ? "active-cadre-tab opacity-100" : "opacity-80 hover:opacity-100"
                }`}
              >
                <span className={`flex h-10 w-10 items-center justify-center sm:h-11 sm:w-11 ${tab === dt.id ? "active-tile" : ""}`}>
                  <LineIcon src={dt.icon} alt={dt.label} className="h-full w-full object-contain" />
                </span>
                <span className={`font-mono font-sans! text-xs leading-none font-bold tracking-tight whitespace-nowrap ${tab === dt.id ? "text-[var(--ds-danger)]" : "text-[var(--ds-text-muted)]"}`}>
                  {dt.label}
                </span>
              </button>
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label={t("view.crm.close", "Schließen")}
              title={t("view.crm.close_title", "Schließen (Esc oder Klick außerhalb)")}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--ds-border)] text-xl leading-none font-bold text-[var(--ds-text-muted)] shadow-xs transition hover:bg-[var(--ds-bg-subtle)] hover:text-zinc-900 dark:hover:text-white"
            >
              ✕
            </button>
          </div>
        </div>

        {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}
        {actionError && <Banner tone="danger" title={actionError} onDismiss={() => setActionError(null)} />}

        {loading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-12 font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
            <span className="animate-spin text-2xl">⏳</span>
            <span>{t("view.crm.drawer_loading", "Lade Kontaktdaten & Nachrichtenverlauf...")}</span>
          </div>
        ) : loadError || !contact ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-12 text-center">
            <p className="font-mono font-sans! text-xs text-[var(--ds-danger)]">
              {t("view.crm.drawer_load_error", "Fehler beim Laden des Kontakts: {message}", { message: loadError || "—" })}
            </p>
            <Button size="sm" variant="secondary" onClick={onClose}>
              {t("view.crm.close", "Schließen")}
            </Button>
          </div>
        ) : (
          <>
            {tab === "uebersicht" && (
              <div className="flex min-h-0 flex-1 flex-row gap-6 overflow-hidden p-6">
                <div className="h-full min-h-0 w-1/2 min-w-0 space-y-4 overflow-y-auto pr-3" style={{ flex: "0 0 50%", maxWidth: "50%" }}>
                  <div className="grid grid-cols-12 items-start gap-4 pb-1">
                    <div className="col-span-8 space-y-3">
                      <div>
                        <label className={labelCls} htmlFor="cd-name">{t("view.crm.field_name", "Name *")}</label>
                        <input id="cd-name" type="text" placeholder="Vorname Nachname" className={inputCls} value={F("name")} onChange={setFld("name")} />
                      </div>
                      <div>
                        <label className={labelCls} htmlFor="cd-unternehmen">{t("view.crm.field_company", "Unternehmen")}</label>
                        <input id="cd-unternehmen" type="text" placeholder="Firma GmbH" className={inputCls} value={F("unternehmen")} onChange={setFld("unternehmen")} />
                      </div>
                      <div>
                        <label className={labelCls} htmlFor="cd-rolle">{t("view.crm.field_role", "Rolle / Position")}</label>
                        <input id="cd-rolle" type="text" placeholder="Position / Rolle" className={inputCls} value={F("rolle")} onChange={setFld("rolle")} />
                      </div>
                    </div>
                    <div className="col-span-4 flex flex-col items-center justify-start space-y-2 pt-1">
                      <div className="flex h-[145px] w-[145px] flex-col items-center justify-center overflow-hidden rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-2 text-center shadow-xs ">
                        {avatarUrl && !avatarBroken ? (
                          <img src={avatarUrl} alt="" className="h-full w-full object-cover" onError={() => setAvatarBroken(true)} />
                        ) : (
                          <div className="flex flex-col items-center justify-center gap-1 text-[var(--ds-text-muted)] select-none">
                            <span className="text-2xl">🖼️</span>
                            <span className="font-mono font-sans! text-xs leading-tight">{t("view.crm.no_photo", "Kein Foto")}</span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 py-1" aria-label={t("view.crm.rating_label", "Bewertung")}>
                        {[1, 2, 3, 4, 5].map((i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => setRating(i)}
                            aria-label={t("view.crm.rating_stars", "{count} Sterne", { count: i })}
                            className={`cursor-pointer text-xl transition hover:scale-110 ${i <= rating ? "text-[var(--ds-warning)]" : "text-slate-300 dark:text-[var(--ds-text-secondary)]"}`}
                          >
                            ★
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelCls} htmlFor="cd-email">{t("view.crm.field_email", "E-Mail-Adresse")}</label>
                      <input id="cd-email" type="email" placeholder="name@firma.de" className={inputCls} value={F("email")} onChange={setFld("email")} />
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label className={labelCls} style={{ marginBottom: 0 }} htmlFor="cd-linkedin">{t("view.crm.field_linkedin", "LinkedIn Profil URL")}</label>
                        {linkedinHref && (
                          <a href={linkedinHref} target="_blank" rel="noopener noreferrer" className="flex cursor-pointer items-center gap-1 text-xs font-bold text-[var(--ds-success)] hover:underline dark:text-[var(--ds-success)]">
                            <span>🔗</span>
                            <span>{t("view.crm.open_link", "Öffnen")}</span>
                          </a>
                        )}
                      </div>
                      <input id="cd-linkedin" type="url" placeholder="https://www.linkedin.com/in/..." className={inputCls} value={F("linkedin_url")} onChange={setFld("linkedin_url")} />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="cd-tel1">{t("view.crm.field_phone1", "Telefon 1 (Hauptnummer)")}</label>
                      <input id="cd-tel1" type="tel" placeholder="+49 30 123456" className={inputCls} value={F("telefon_1")} onChange={setFld("telefon_1")} />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="cd-region">{t("view.crm.field_region", "Region")}</label>
                      <input id="cd-region" type="text" placeholder="DACH / Berlin" className={inputCls} value={F("region")} onChange={setFld("region")} />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="cd-tel2">{t("view.crm.field_phone2", "Telefon 2 (Zweitnummer)")}</label>
                      <input id="cd-tel2" type="tel" placeholder="+49 170 123456" className={inputCls} value={F("telefon_2")} onChange={setFld("telefon_2")} />
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label className={labelCls} style={{ marginBottom: 0 }} htmlFor="cd-webseite">{t("view.crm.field_website", "Webseite")}</label>
                        {webHref && (
                          <a href={webHref} target="_blank" rel="noopener noreferrer" className="flex cursor-pointer items-center gap-1 text-xs font-bold text-[var(--ds-success)] hover:underline dark:text-[var(--ds-success)]">
                            <span>🔗</span>
                            <span>{t("view.crm.open_link", "Öffnen")}</span>
                          </a>
                        )}
                      </div>
                      <input id="cd-webseite" type="url" placeholder="https://www.firma.de" className={inputCls} value={F("Webseite")} onChange={setFld("Webseite")} />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelCls} htmlFor="cd-status">{t("view.crm.field_status", "Status (Pipeline-Phase)")}</label>
                      <select id="cd-status" className={`${inputCls} font-semibold`} value={F("status")} onChange={setFld("status")}>
                        {STATUS_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                        {F("status") && !STATUS_OPTIONS.some((o) => o.value === F("status")) && <option value={F("status")}>{F("status")}</option>}
                      </select>
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="cd-rollen-zuordnung">{t("view.crm.field_role_assign", "Rollen-Zuordnung (Mission Control)")}</label>
                      <select id="cd-rollen-zuordnung" className={`${inputCls} font-semibold`} value={F("RollenVerteilungzuordnung")} onChange={setFld("RollenVerteilungzuordnung")}>
                        {ROLE_ASSIGN_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                        {F("RollenVerteilungzuordnung") && !ROLE_ASSIGN_OPTIONS.some((o) => o.value === F("RollenVerteilungzuordnung")) && (
                          <option value={F("RollenVerteilungzuordnung")}>{F("RollenVerteilungzuordnung")}</option>
                        )}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="cd-naechster-schritt">{t("view.crm.field_next_step", "Nächster Schritt")}</label>
                    <input id="cd-naechster-schritt" type="text" placeholder="zB Erstnachricht auf LinkedIn senden" className={inputCls} value={F("naechster_schritt")} onChange={setFld("naechster_schritt")} />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className={labelCls} htmlFor="cd-vernetzt-am">{t("view.crm.field_connected_since", "Vernetzt seit")}</label>
                      <input id="cd-vernetzt-am" type="date" className={`${inputCls} font-mono font-sans! text-xs`} value={F("vernetzt_am")} onChange={setFld("vernetzt_am")} />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="cd-zurueckgezogen">{t("view.crm.field_withdrawn", "Zurückgezogen")}</label>
                      <input id="cd-zurueckgezogen" type="date" className={`${inputCls} font-mono font-sans! text-xs`} value={F("einladung_zurueckgezogen_am")} onChange={setFld("einladung_zurueckgezogen_am")} />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="cd-naechster-termin">{t("view.crm.field_next_date", "Nächster Termin")}</label>
                      <input id="cd-naechster-termin" type="text" placeholder="tt.mm.jjjj --:--" className={`${inputCls} font-mono font-sans! text-xs`} value={F("naechster_termin")} onChange={setFld("naechster_termin")} />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelCls} htmlFor="cd-adresse">{t("view.crm.field_address", "Adresse (Mehrzeilig)")}</label>
                      <textarea id="cd-adresse" rows={3} placeholder="Musterstraße 123, 10115 Berlin, Deutschland" className={`${inputCls} font-mono font-sans! text-xs leading-relaxed`} value={F("adresse")} onChange={setFld("adresse")} />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="cd-kommentar">{t("view.crm.field_comment", "Notizen & Kommentar")}</label>
                      <textarea id="cd-kommentar" rows={3} placeholder="Wichtige Notizen oder Gesprächsprotokoll..." className={`${inputCls} font-mono font-sans! text-xs leading-relaxed`} value={F("kommentar")} onChange={setFld("kommentar")} />
                    </div>
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="cd-new-tag-input">{t("view.crm.field_tags", "Tags / Schlagwörter")}</label>
                    <div className="flex min-h-[42px] flex-wrap items-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-2 transition focus-within:border-[var(--ds-border)] ">
                      {tags.map((tag) => (
                        <span key={tag} className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2.5 py-1 font-mono font-sans! text-xs font-bold text-[var(--ds-danger)] dark:border-[var(--ds-border)] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-danger)]">
                          <span># {tag}</span>
                          <button type="button" onClick={() => setTags((prev) => prev.filter((x) => x !== tag))} aria-label={t("view.crm.remove_tag", "Tag {tag} entfernen", { tag })} className="ml-0.5 cursor-pointer p-0.5 transition hover:text-[var(--ds-danger)] dark:hover:text-[var(--ds-danger)]">
                            ✕
                          </button>
                        </span>
                      ))}
                      <input
                        id="cd-new-tag-input"
                        type="text"
                        placeholder="+ Tag..."
                        className="min-w-[120px] flex-1 border-none bg-transparent px-1 py-1 font-mono font-sans! text-xs outline-none"
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === ",") {
                            e.preventDefault();
                            addTag();
                          }
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="cd-linkedin-header">{t("view.crm.field_linkedin_headline", "LinkedIn-Überschrift")}</label>
                    <input id="cd-linkedin-header" type="text" placeholder="Consultant & Co-Lead Private Equity..." className={inputCls} value={F("LinkedInheader")} onChange={setFld("LinkedInheader")} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="cd-linkedin-info">{t("view.crm.field_linkedin_info", "LinkedIn Info (Mehrzeilig)")}</label>
                    <textarea id="cd-linkedin-info" rows={4} placeholder="Aus LinkedIn kopierter Profiltext..." className={`${inputCls} font-mono font-sans! text-xs leading-relaxed`} value={F("Linkedin_info")} onChange={setFld("Linkedin_info")} />
                  </div>
                </div>

                <div className="flex h-full min-h-0 w-1/2 min-w-0 flex-col overflow-hidden border-l border-[var(--ds-border)] pl-6 " style={{ flex: "0 0 50%", maxWidth: "50%" }}>
                  <div className="mb-3 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--ds-border)] pb-3 ">
                    <h3 className="font-sans text-sm font-bold">{t("view.crm.message_history", "Nachrichtenverlauf")}</h3>
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">{msgFilterPills("ov")}</div>
                  </div>
                  <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-2 font-sans text-xs">
                    {filteredMessages.length === 0 ? (
                      <div className="p-8 text-center font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                        {messages.length === 0
                          ? t("view.crm.no_messages_yet", "Noch kein Nachrichtenverlauf für diesen Kontakt erfasst.")
                          : t("view.crm.no_messages_filter", "Keine Nachrichten im Filter '{filter}'.", { filter: msgFilter })}
                      </div>
                    ) : (
                      filteredMessages.map((m, i) => messageCard(m, i))
                    )}
                  </div>
                  <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--ds-border)] pt-3 ">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setTab("nachrichten");
                          window.setTimeout(() => {
                            document.getElementById("cd-new-msg-text")?.focus();
                          }, 60);
                        }}
                        className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
                      >
                        <span>+</span>
                        <span>{t("view.crm.note", "Notiz")}</span>
                      </button>
                      {dictationButtons()}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === "nachrichten" && (
              <div className="flex min-h-0 flex-1 flex-col space-y-4 overflow-hidden p-6">
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--ds-border)] pb-3 ">
                  <div className="flex items-center gap-2">
                    <h3 className="font-sans text-sm font-bold">{t("view.crm.full_history", "Vollständiger Kommunikationsverlauf")}</h3>
                    <span className="rounded-full bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-text-secondary)] ">
                      {t("view.crm.messages_count", "{count} Nachrichten", { count: messages.length })}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">{msgFilterPills("full")}</div>
                </div>
                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-2 font-sans text-xs">
                  {filteredMessages.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-8 text-center font-mono font-sans! text-xs text-[var(--ds-text-muted)] ">
                      {t("view.crm.full_history_empty", "Noch keine Kommunikationshistorie hinterlegt.")}
                    </div>
                  ) : (
                    filteredMessages.map((m, i) => messageCard(m, i))
                  )}
                </div>
                <div className="shrink-0 space-y-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-3 ">
                  <div className="flex items-center justify-between">
                    <span className="font-sans text-xs font-bold">{t("view.crm.composer_title", "Neuen Eintrag / Gesprächsprotokoll erfassen:")}</span>
                    <select
                      id="cd-new-msg-channel"
                      aria-label={t("view.crm.composer_channel", "Kanal")}
                      className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2 py-1 font-mono font-sans! text-xs font-semibold "
                      value={composerChannel}
                      onChange={(e) => setComposerChannel(e.target.value)}
                    >
                      <option value="note">📝 {t("view.crm.channel_note_internal", "Interne Notiz")}</option>
                      <option value="linkedin">🔗 {t("view.crm.channel_linkedin_msg", "LinkedIn Nachricht")}</option>
                      <option value="email">✉️ {t("view.crm.channel_email", "E-Mail")}</option>
                      <option value="meeting">👥 {t("view.crm.channel_meeting_proto", "Meeting-Protokoll")}</option>
                      <option value="call">📞 {t("view.crm.channel_call", "Telefonat")}</option>
                    </select>
                  </div>
                  <textarea
                    id="cd-new-msg-text"
                    rows={2}
                    placeholder={t("view.crm.composer_placeholder", "Gesprächsinhalt, Notiz oder Nachrichtentext eingeben...")}
                    className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-2.5 font-mono font-sans! text-xs outline-none focus:border-[var(--ds-border)] "
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                  />
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">{dictationButtons(true)}</div>
                    <button
                      type="button"
                      onClick={() => void sendComposer()}
                      className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
                    >
                      <span>{t("view.crm.send_save", "Senden / Speichern")}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {tab === "kaufmaennisch" && (
              <div id="cd-view-kaufmaennisch" className="min-h-0 flex-1 space-y-6 overflow-y-auto p-6">
                <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                  <div className="space-y-3 rounded-2xl border border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-4 ">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[var(--ds-success)] uppercase dark:text-[var(--ds-success)]">
                      <span>💳</span>
                      <span>{t("view.crm.commercial_payment", "Zahlung & Konditionen (VARIO)")}</span>
                    </h4>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className={labelClsSm} htmlFor="cd-debitor-nr">{t("view.crm.field_debtor_no", "Debitor-Nr.")}</label>
                        <input id="cd-debitor-nr" type="text" placeholder="D-10042" className={inputClsSm} value={F("debitor_nr")} onChange={setFld("debitor_nr")} />
                      </div>
                      <div>
                        <label className={labelClsSm} htmlFor="cd-kreditor-nr">{t("view.crm.field_creditor_no", "Kreditor-Nr.")}</label>
                        <input id="cd-kreditor-nr" type="text" placeholder="K-70018" className={inputClsSm} value={F("kreditor_nr")} onChange={setFld("kreditor_nr")} />
                      </div>
                    </div>
                    <div>
                      <label className={labelClsSm} htmlFor="cd-zahlungsart">{t("view.crm.field_payment_method", "Zahlungsart")}</label>
                      <select id="cd-zahlungsart" className={`${inputClsSm} font-semibold`} value={F("zahlungsart")} onChange={setFld("zahlungsart")}>
                        {ZAHLUNGSART_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className={labelClsSm} htmlFor="cd-zahlungsziel-tage">{t("view.crm.field_payment_term", "Zahlungsziel")}</label>
                        <input id="cd-zahlungsziel-tage" type="number" placeholder="14" className={inputClsSm} value={F("zahlungsziel_tage")} onChange={setFld("zahlungsziel_tage")} />
                      </div>
                      <div>
                        <label className={labelClsSm} htmlFor="cd-skonto-prozent">{t("view.crm.field_discount_pct", "Skonto %")}</label>
                        <input id="cd-skonto-prozent" type="number" step="0.1" placeholder="2.0" className={inputClsSm} value={F("skonto_prozent")} onChange={setFld("skonto_prozent")} />
                      </div>
                      <div>
                        <label className={labelClsSm} htmlFor="cd-skonto-tage">{t("view.crm.field_discount_days", "Skonto Tage")}</label>
                        <input id="cd-skonto-tage" type="number" placeholder="7" className={inputClsSm} value={F("skonto_tage")} onChange={setFld("skonto_tage")} />
                      </div>
                    </div>
                    <div>
                      <label className={labelClsSm} htmlFor="cd-kreditlimit">{t("view.crm.field_credit_limit", "Kreditlimit (€)")}</label>
                      <input id="cd-kreditlimit" type="number" placeholder="15000" className={inputClsSm} value={F("kreditlimit")} onChange={setFld("kreditlimit")} />
                    </div>
                    <div>
                      <label className={labelClsSm} htmlFor="cd-preisgruppe">{t("view.crm.field_price_group", "Preis- & Rabattgruppe")}</label>
                      <select id="cd-preisgruppe" className={`${inputClsSm} font-semibold`} value={F("preisgruppe")} onChange={setFld("preisgruppe")}>
                        {PREISGRUPPE_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                        {F("preisgruppe") && !PREISGRUPPE_OPTIONS.some((o) => o.value === F("preisgruppe")) && <option value={F("preisgruppe")}>{F("preisgruppe")}</option>}
                      </select>
                    </div>
                  </div>
                  <div className="space-y-3 rounded-2xl border border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-4 ">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[var(--ds-accent)] uppercase dark:text-[var(--ds-accent)]">
                      <span>🏦</span>
                      <span>{t("view.crm.commercial_bank", "Bankverbindung & SEPA")}</span>
                    </h4>
                    <div>
                      <label className={labelClsSm} htmlFor="cd-bank-name">{t("view.crm.field_bank_name", "Kreditinstitut / Bankname")}</label>
                      <input id="cd-bank-name" type="text" placeholder="Commerzbank Frankfurt" className={inputClsSm} value={F("bank_name")} onChange={setFld("bank_name")} />
                    </div>
                    <div>
                      <label className={labelClsSm} htmlFor="cd-iban">{t("view.crm.field_iban", "IBAN")}</label>
                      <input id="cd-iban" type="text" placeholder="DE89 3704 0044 0532 0130 00" className={inputClsSm} value={F("iban")} onChange={setFld("iban")} />
                    </div>
                    <div>
                      <label className={labelClsSm} htmlFor="cd-bic">{t("view.crm.field_bic", "BIC")}</label>
                      <input id="cd-bic" type="text" placeholder="COBADEFFXXX" className={inputClsSm} value={F("bic")} onChange={setFld("bic")} />
                    </div>
                    <div className="space-y-1.5 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-2.5 text-xs ">
                      <span className="text-xs font-bold text-[var(--ds-text-secondary)] ">{t("view.crm.sepa_mandate", "SEPA-Lastschriftmandat:")}</span>
                      <p className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                        {t("view.crm.mandate_ref", "Mandatsreferenz:")} <span className="font-bold text-zinc-800 ">{`SEPA-${contactId.toUpperCase()}`}</span>
                      </p>
                      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-success)]">
                        {t("view.crm.active_badge", "Aktiv")}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-3 rounded-2xl border border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-4 ">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[var(--ds-warning)] uppercase dark:text-[var(--ds-warning)]">
                      <span>⚖️</span>
                      <span>{t("view.crm.commercial_tax", "Steuern & E-Rechnung")}</span>
                    </h4>
                    <div>
                      <label className={labelClsSm} htmlFor="cd-ust-id">{t("view.crm.field_vat_id", "Umsatzsteuer-ID (USt-IdNr.)")}</label>
                      <input id="cd-ust-id" type="text" placeholder="DE 123456789" className={inputClsSm} value={F("ust_id")} onChange={setFld("ust_id")} />
                    </div>
                    <div>
                      <label className={labelClsSm} htmlFor="cd-steuernummer">{t("view.crm.field_tax_no", "Steuernummer")}</label>
                      <input id="cd-steuernummer" type="text" placeholder="13/815/08152" className={inputClsSm} value={F("steuernummer")} onChange={setFld("steuernummer")} />
                    </div>
                    <div>
                      <label className={labelClsSm} htmlFor="cd-steuergebiet">{t("view.crm.field_tax_region", "Steuergebiet")}</label>
                      <select id="cd-steuergebiet" className={`${inputClsSm} font-semibold`} value={F("steuergebiet")} onChange={setFld("steuergebiet")}>
                        {STEUERGEBIET_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelClsSm} htmlFor="cd-leitweg-id">{t("view.crm.field_routing_id", "Leitweg-ID (XRechnung / ZUGFeRD)")}</label>
                      <input id="cd-leitweg-id" type="text" placeholder="04011000-12345-67" className={inputClsSm} value={F("leitweg_id")} onChange={setFld("leitweg_id")} />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === "vorgaenge" && (
              <div id="cd-view-vorgaenge" className="flex min-h-0 flex-1 flex-col space-y-4 overflow-hidden p-6">
                <div className="flex shrink-0 items-center justify-between border-b border-[var(--ds-border)] pb-3 ">
                  <div className="flex items-center gap-2">
                    <h3 className="font-sans text-sm font-bold">{t("view.crm.docs_title", "Kaufmännische Vorgänge & Belege")}</h3>
                    <span className="rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-accent)] dark:border-[var(--ds-border)] dark:bg-[var(--ds-bg-subtle)]">
                      {t("view.crm.docs_flow_badge", "VARIO Belegfluss")}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openDocBuilder("offer")}
                      className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--ds-text-primary)] px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-black dark:hover:bg-[var(--ds-bg-subtle)]"
                    >
                      <span>+</span>
                      <span>{t("view.crm.new_offer", "Neues Angebot")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openDocBuilder("order")}
                      className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
                    >
                      <span>+</span>
                      <span>{t("view.crm.new_order", "Neuer Auftrag")}</span>
                    </button>
                  </div>
                </div>
                {builderOpen && (
                  <div id="cd-new-doc-panel" className="shrink-0 space-y-3 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-4 shadow-2xs dark:border-[var(--ds-border)] dark:bg-[var(--ds-bg-subtle)]">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold tracking-wider text-[var(--ds-accent)] uppercase dark:text-[var(--ds-accent)]">
                        {docType === "offer" ? t("view.crm.new_offer_title", "Neues Angebot (ANG) kalkulieren") : t("view.crm.new_order_title", "Neuen Auftrag (AB) bestätigen")}
                      </h4>
                      <button type="button" onClick={() => setBuilderOpen(false)} aria-label={t("view.crm.cancel", "Abbrechen")} className="cursor-pointer text-sm text-[var(--ds-text-muted)] hover:text-[var(--ds-text-secondary)] dark:hover:text-zinc-200">
                        ✕
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-xs font-bold text-[var(--ds-text-muted)]" htmlFor="cd-doc-number">{t("view.crm.doc_number", "Belegnummer")}</label>
                        <input id="cd-doc-number" type="text" className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 font-mono font-sans! font-bold " value={docNumber} onChange={(e) => setDocNumber(e.target.value)} />
                      </div>
                      <div className="md:col-span-2">
                        <label className="mb-1 block text-xs font-bold text-[var(--ds-text-muted)]" htmlFor="cd-doc-item-select">{t("view.crm.doc_item", "Artikel / Leistung auswählen")}</label>
                        <select
                          id="cd-doc-item-select"
                          className="w-full cursor-pointer rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 "
                          value={docItemKey}
                          onChange={(e) => setDocItemKey(e.target.value)}
                        >
                          {docItems.map((it) => (
                            <option key={it.key} value={it.key}>
                              {it.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-[var(--ds-text-muted)]" htmlFor="cd-doc-qty">{t("view.crm.doc_qty", "Menge / Einheit")}</label>
                        <div className="flex items-center gap-1.5">
                          <input id="cd-doc-qty" type="number" step="0.5" min="0" className="w-20 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2 py-1.5 text-center font-mono font-sans! font-bold " value={docQty} onChange={(e) => setDocQty(e.target.value)} />
                          <span id="cd-doc-unit" className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{selectedItem?.unit ?? "Std."}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-[var(--ds-border)]/60 pt-2 dark:border-[var(--ds-border)]/60">
                      <div className="font-mono font-sans! text-xs">
                        <span>{t("view.crm.doc_net", "Netto:")}</span> <strong>{fmtEUR(docNet)}</strong>{" "}
                        <span>· {t("view.crm.doc_gross", "Brutto:")}</span> <strong className="text-[var(--ds-accent)] dark:text-[var(--ds-accent)]">{fmtEUR(docGross)}</strong>{" "}
                        <span>({t("view.crm.doc_incl_vat", "inkl. 19% USt")})</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => setBuilderOpen(false)} className="cursor-pointer rounded-lg border border-[var(--ds-border)] px-3 py-1.5 text-xs ">
                          {t("view.crm.cancel", "Abbrechen")}
                        </button>
                        <button
                          type="button"
                          onClick={() => void submitDocument()}
                          disabled={docBusy}
                          className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--ds-text-primary)] px-4 py-1.5 text-xs font-bold text-[var(--ds-bg-page)] shadow-xs transition hover:bg-[var(--ds-accent)] disabled:opacity-60"
                        >
                          <Busy pending={docBusy}>
                            <span>📄</span>
                            <span>{t("view.crm.doc_create_pdf", "Beleg anlegen & DIN-PDF öffnen")}</span>
                          </Busy>
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-[var(--ds-text-muted)]">
                      {t("view.crm.doc_number_hint", "Die Belegnummer wird beim Anlegen serverseitig vergeben (GoBD).")}
                    </p>
                  </div>
                )}
                <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] ">
                  <table className="w-full text-left font-sans text-xs">
                    <thead className="sticky top-0 border-b border-[var(--ds-border)] bg-[var(--ds-bg-page)] font-mono font-sans! text-xs text-[var(--ds-text-muted)] uppercase ">
                      <tr>
                        <th className="px-3 py-2.5">{t("view.crm.doc_col_type", "Belegart")}</th>
                        <th className="px-3 py-2.5">{t("view.crm.doc_col_number", "Beleg-Nr.")}</th>
                        <th className="px-3 py-2.5">{t("view.crm.doc_col_date", "Datum")}</th>
                        <th className="px-3 py-2.5">{t("view.crm.doc_col_net", "Netto")}</th>
                        <th className="px-3 py-2.5">{t("view.crm.doc_col_gross", "Brutto")}</th>
                        <th className="px-3 py-2.5">{t("view.crm.doc_col_status", "Status")}</th>
                        <th className="px-3 py-2.5 text-right">{t("view.crm.doc_col_action", "Aktion")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 font-mono font-sans! dark:divide-zinc-800">
                      {docRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-3 py-6 text-center text-xs text-[var(--ds-text-muted)]">
                            {t("view.crm.docs_empty", "Keine zugeordneten Belege vorhanden.")}
                          </td>
                        </tr>
                      ) : (
                        docRows.map((row) => {
                          const isOffer = row.docType === "offer";
                          const statusLabel = row.status === "draft" ? t("view.crm.doc_draft", "Entwurf") : row.status === "booked" ? t("view.crm.doc_confirmed", "Bestätigt") : row.status;
                          return (
                            <tr key={row.id || row.docNumber}>
                              <td className="px-3 py-3">
                                <span className={`rounded px-2 py-0.5 text-xs font-bold ${isOffer ? "border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)]" : "border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-success)]"}`}>
                                  {isOffer ? t("view.crm.doc_offer", "Angebot") : t("view.crm.doc_order", "Auftrag")}
                                </span>
                              </td>
                              <td className="px-3 py-3 font-bold text-zinc-900 ">{row.docNumber}</td>
                              <td className="px-3 py-3 text-[var(--ds-text-muted)]">{row.date}</td>
                              <td className="px-3 py-3">{fmtEUR(row.amountNet)}</td>
                              <td className="px-3 py-3 font-bold">{fmtEUR(row.amountGross)}</td>
                              <td className="px-3 py-3">
                                <span className="rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 text-xs font-bold text-[var(--ds-text-secondary)]">{statusLabel}</span>
                              </td>
                              <td className="px-3 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    openDocumentPdf(
                                      row.id || row.docNumber,
                                      isOffer ? "offer" : "order_confirmation",
                                      row.amountNet,
                                      sStr(contact, "unternehmen") || sStr(contact, "name"),
                                    )
                                  }
                                  className="cursor-pointer rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2.5 py-1 text-xs font-bold text-[var(--ds-success)] shadow-2xs transition hover:bg-[var(--ds-bg-subtle)] dark:border-[var(--ds-border)] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-success)] dark:hover:bg-[var(--ds-bg-subtle)]"
                                >
                                  📄 DIN-PDF
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === "ansprechpartner" && (
              <div id="cd-view-ansprechpartner" className="min-h-0 flex-1 space-y-6 overflow-y-auto p-6">
                <div className="flex items-center justify-between border-b border-[var(--ds-border)] pb-3 ">
                  <div>
                    <h3 className="font-sans text-sm font-bold">{t("view.crm.persons_title", "Zusätzliche Ansprechpartner & Standorte")}</h3>
                    <p className="text-xs text-[var(--ds-text-muted)]">{t("view.crm.persons_sub", "Mehrere Personen und abweichende Lieferanschriften dieser Adresse erfassen")}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPersonFormOpen((v) => !v)}
                    className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--ds-text-primary)] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-black dark:hover:bg-[var(--ds-bg-subtle)]"
                  >
                    <span>+</span>
                    <span>{t("view.crm.person_add", "Ansprechpartner hinzufügen")}</span>
                  </button>
                </div>
                {personFormOpen && (
                  <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-4 dark:border-[var(--ds-border)] dark:bg-[var(--ds-bg-subtle)] md:grid-cols-4">
                    <div>
                      <label className={labelClsSm} htmlFor="cd-person-name">{t("view.crm.field_person_name", "Name")}</label>
                      <input id="cd-person-name" type="text" className={inputClsSm} value={personForm.name} onChange={(e) => setPersonForm((p) => ({ ...p, name: e.target.value }))} />
                    </div>
                    <div>
                      <label className={labelClsSm} htmlFor="cd-person-role">{t("view.crm.field_person_role", "Funktion / Position")}</label>
                      <input id="cd-person-role" type="text" placeholder="z.B. Einkauf, Leitung" className={inputClsSm} value={personForm.role} onChange={(e) => setPersonForm((p) => ({ ...p, role: e.target.value }))} />
                    </div>
                    <div>
                      <label className={labelClsSm} htmlFor="cd-person-email">{t("view.crm.field_person_email", "E-Mail-Adresse")}</label>
                      <input id="cd-person-email" type="text" className={inputClsSm} value={personForm.email} onChange={(e) => setPersonForm((p) => ({ ...p, email: e.target.value }))} />
                    </div>
                    <div>
                      <label className={labelClsSm} htmlFor="cd-person-phone">{t("view.crm.field_person_phone", "Telefon / Durchwahl")}</label>
                      <input id="cd-person-phone" type="text" className={inputClsSm} value={personForm.phone} onChange={(e) => setPersonForm((p) => ({ ...p, phone: e.target.value }))} />
                    </div>
                    <div className="flex items-end gap-2 md:col-span-4">
                      <Button size="sm" variant="primary" onClick={addPerson} disabled={!personForm.name.trim()}>
                        {t("view.crm.person_add_btn", "Hinzufügen")}
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setPersonFormOpen(false)}>
                        {t("view.crm.cancel", "Abbrechen")}
                      </Button>
                      <span className="text-xs text-[var(--ds-text-muted)]">
                        {t("view.crm.persons_hint", "Wird mit „Speichern“ im Kontakt persistiert.")}
                      </span>
                    </div>
                  </div>
                )}
                <div id="cd-ansprechpartner-list" className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {persons.length === 0 ? (
                    <p className="text-xs text-[var(--ds-text-muted)] italic">{t("view.crm.persons_empty", "Keine zusätzlichen Ansprechpartner erfasst.")}</p>
                  ) : (
                    persons.map((p, i) => (
                      <div key={`${p.name}-${i}`} className="space-y-2 rounded-2xl border border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-4 ">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-zinc-900 ">{p.name}</span>
                          <span className="flex items-center gap-1.5">
                            <span className="rounded bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-accent)]">{p.role || t("view.crm.default_role", "Ansprechpartner")}</span>
                            <button
                              type="button"
                              aria-label={t("view.crm.person_remove", "Ansprechpartner entfernen")}
                              onClick={() => setPersons((prev) => prev.filter((_, j) => j !== i))}
                              className="cursor-pointer rounded px-1 text-[var(--ds-danger)] hover:bg-[var(--ds-bg-subtle)]"
                            >
                              ✕
                            </button>
                          </span>
                        </div>
                        {p.email && <p className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{p.email}</p>}
                        {p.phone && <p className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{p.phone}</p>}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {tab === "dsgvo" && (
              <div id="cd-view-dsgvo" className="min-h-0 flex-1 space-y-6 overflow-y-auto p-6">
                <div
                  className={`flex items-start gap-4 rounded-2xl border p-5 ${
                    optOut
                      ? "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] dark:border-[var(--ds-border)] dark:bg-[var(--ds-bg-subtle)]"
                      : "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] dark:border-[var(--ds-border)] dark:bg-[var(--ds-bg-subtle)]"
                  }`}
                >
                  <span className="text-3xl">{optOut ? "🛑" : "🛡️"}</span>
                  <div className="flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className={`text-sm font-bold ${optOut ? "text-[var(--ds-danger)] dark:text-[var(--ds-danger)]" : "text-[var(--ds-success)] dark:text-[var(--ds-success)]"}`}>
                        {optOut
                          ? t("view.crm.dsgvo_banner_optout_title", "Werbesperre gem. Art. 21 DSGVO aktiv")
                          : t("view.crm.dsgvo_banner_ok_title", "Datenschutz-Status: DSGVO-Konform verarbeitet")}
                      </h4>
                      <span className={`rounded-full px-2.5 py-0.5 font-mono font-sans! text-xs font-bold text-white ${optOut ? "bg-rose-600" : "bg-emerald-600"}`}>
                        {optOut ? t("view.crm.dsgvo_badge_optout", "Werbewiderspruch aktiv") : t("view.crm.dsgvo_badge_ok", "Rechtsgrundlage validiert")}
                      </span>
                    </div>
                    <p className={`text-xs leading-relaxed ${optOut ? "text-[var(--ds-danger)] dark:text-[var(--ds-danger)]" : "text-[var(--ds-success)] dark:text-[var(--ds-success)]"}`}>
                      {optOut
                        ? t("view.crm.dsgvo_banner_optout_desc", "Die betroffene Person hat Widerspruch gegen Direktwerbung eingelegt. Sämtliche proaktiven Marketing- und Vertriebsaktivitäten sind zu unterlassen.")
                        : t("view.crm.dsgvo_banner_ok_desc", "Aktive Rechtsgrundlage: {basis}. Datenverarbeitung erfolgt zweckgebunden und unter Wahrung des Grundsatzes der Datenminimierung.", { basis: legalDesc })}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div className="space-y-4 rounded-2xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-5 shadow-2xs ">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[var(--ds-accent)] uppercase dark:text-[var(--ds-accent)]">
                      <span>⚖️</span>
                      <span>{t("view.crm.dsgvo_basis_title", "Rechtsgrundlage gem. Art. 6 DSGVO")}</span>
                    </h4>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-[var(--ds-text-secondary)] " htmlFor="drw-dsgvo-legal-basis">
                        {t("view.crm.field_legal_basis", "Maßgebliche Rechtsgrundlage")}
                      </label>
                      <select id="drw-dsgvo-legal-basis" className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-page)] px-3 py-2 text-xs font-semibold " value={F("dsgvo_legal_basis")} onChange={setFld("dsgvo_legal_basis")}>
                        {LEGAL_BASIS_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-3 border-t border-[var(--ds-border)] pt-2 ">
                      <span className="block text-xs font-bold text-[var(--ds-text-secondary)] ">
                        {t("view.crm.dsgvo_channels", "Zulässige Kontaktkanäle (Art. 7 DSGVO / § 7 UWG)")}
                      </span>
                      <div className="space-y-2">
                        <label className="flex cursor-pointer items-center gap-2.5 text-xs text-zinc-800 ">
                          <input type="checkbox" id="drw-dsgvo-opt-email" className="h-4 w-4 rounded text-[var(--ds-accent)]" checked={optEmail} onChange={(e) => setOptEmail(e.target.checked)} />
                          <span>{t("view.crm.opt_email", "E-Mail-Kommunikation & geschäftliche Korrespondenz gestattet")}</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2.5 text-xs text-zinc-800 ">
                          <input type="checkbox" id="drw-dsgvo-opt-phone" className="h-4 w-4 rounded text-[var(--ds-accent)]" checked={optPhone} onChange={(e) => setOptPhone(e.target.checked)} />
                          <span>{t("view.crm.opt_phone", "Telefonische Kontaktaufnahme gestattet")}</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2.5 text-xs text-zinc-800 ">
                          <input type="checkbox" id="drw-dsgvo-opt-postal" className="h-4 w-4 rounded text-[var(--ds-accent)]" checked={optPostal} onChange={(e) => setOptPostal(e.target.checked)} />
                          <span>{t("view.crm.opt_postal", "Postalisches Direktmarketing gestattet")}</span>
                        </label>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <div>
                        <label className="mb-1 block text-xs font-bold text-[var(--ds-text-secondary)] " htmlFor="drw-dsgvo-opt-date">
                          {t("view.crm.field_opt_in_date", "Opt-In Datum")}
                        </label>
                        <input id="drw-dsgvo-opt-date" type="date" className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-page)] px-2.5 py-1.5 font-mono font-sans! text-xs " value={F("dsgvo_opt_in_datum")} onChange={setFld("dsgvo_opt_in_datum")} />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-[var(--ds-text-secondary)] " htmlFor="drw-dsgvo-opt-source">
                          {t("view.crm.field_opt_source", "Nachweis-Quelle")}
                        </label>
                        <input id="drw-dsgvo-opt-source" type="text" placeholder="z. B. LinkedIn Kontaktaufnahme" className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-page)] px-2.5 py-1.5 text-xs " value={F("dsgvo_opt_source")} onChange={setFld("dsgvo_opt_source")} />
                      </div>
                    </div>
                  </div>
                  <div className="space-y-4 rounded-2xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-5 shadow-2xs ">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[var(--ds-warning)] uppercase dark:text-[var(--ds-warning)]">
                      <span>⏱️</span>
                      <span>{t("view.crm.dsgvo_retention_title", "Aufbewahrungs- & Löschfristen (GoBD / HGB)")}</span>
                    </h4>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-[var(--ds-text-secondary)] " htmlFor="drw-dsgvo-retention-category">
                        {t("view.crm.field_retention", "Aufbewahrungskategorie")}
                      </label>
                      <select id="drw-dsgvo-retention-category" className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-page)] px-3 py-2 text-xs font-semibold " value={F("dsgvo_retention_category")} onChange={setFld("dsgvo_retention_category")}>
                        {RETENTION_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-3 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-4 dark:border-[var(--ds-border)] dark:bg-[var(--ds-bg-subtle)]">
                      <div className="flex items-center justify-between">
                        <h5 className="flex items-center gap-1.5 text-xs font-bold text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
                          <span>🛑</span>
                          <span>{t("view.crm.dsgvo_optout_title", "Werbewiderspruch (Art. 21 DSGVO)")}</span>
                        </h5>
                        {optOut && (
                          <span className="rounded bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">{t("view.crm.blocked_badge", "Gesperrt")}</span>
                        )}
                      </div>
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-800 ">
                        <input id="drw-dsgvo-opt-out" type="checkbox" className="h-4 w-4 rounded text-[var(--ds-danger)]" checked={optOut} onChange={(e) => setOptOut(e.target.checked)} />
                        <span className="font-bold text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">{t("view.crm.opt_out_label", "Kontakt hat Werbewiderspruch eingelegt (Werbesperre)")}</span>
                      </label>
                      <div>
                        <label className="mb-1 block font-mono font-sans! text-xs text-[var(--ds-text-muted)]" htmlFor="drw-dsgvo-opt-out-date">
                          {t("view.crm.field_opt_out_date", "Widerspruchsdatum")}
                        </label>
                        <input id="drw-dsgvo-opt-out-date" type="date" className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 font-mono font-sans! text-xs " value={F("dsgvo_opt_out_date")} onChange={setFld("dsgvo_opt_out_date")} />
                      </div>
                    </div>
                    <div className="flex justify-end pt-2">
                      <Button size="sm" variant="primary" onClick={() => void saveContact()} disabled={saving}>
                        <Busy pending={saving}>
                          <span>💾</span>
                          <span>{t("view.crm.dsgvo_save", "DSGVO-Status speichern")}</span>
                        </Busy>
                      </Button>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-6 border-t border-[var(--ds-border)] pt-2 md:grid-cols-2 ">
                  <div className="space-y-4 rounded-2xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-5 shadow-2xs ">
                    <div className="flex items-center gap-2">
                      <span className="text-xl">📥</span>
                      <div>
                        <h4 className="text-xs font-bold tracking-wider uppercase">{t("view.crm.gdpr_export_title", "Art. 15 & 20 DSGVO: Datenexport")}</h4>
                        <p className="text-xs text-[var(--ds-text-muted)]">{t("view.crm.gdpr_export_sub", "Auskunftsrecht & Recht auf Datenübertragbarkeit")}</p>
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--ds-text-secondary)] ">
                      {t("view.crm.gdpr_export_desc", "Generieren Sie auf Anfrage der betroffenen Person einen vollständigen, maschinenlesbaren JSON-Auszug aller hinterlegten Stammdaten, Kontaktkanäle, Nachrichten, Einwilligungen und Belege.")}
                    </p>
                    <button
                      type="button"
                      onClick={() => void exportGdpr()}
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--ds-text-primary)] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-black dark:hover:bg-[var(--ds-bg-subtle)]"
                    >
                      <span>📥</span>
                      <span>{t("view.crm.gdpr_export_btn", "Personenbezogene Daten als JSON exportieren")}</span>
                    </button>
                  </div>
                  <div className="space-y-4 rounded-2xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-5 shadow-2xs dark:border-[var(--ds-border)] dark:bg-[var(--ds-bg-subtle)]">
                    <div className="flex items-center gap-2">
                      <span className="text-xl">🗑️</span>
                      <div>
                        <h4 className="text-xs font-bold tracking-wider uppercase">{t("view.crm.gdpr_erase_title", "Art. 17 DSGVO: Recht auf Vergessenwerden")}</h4>
                        <p className="text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">{t("view.crm.gdpr_erase_sub", "Datenschutzkonforme Löschung / Anonymisierung")}</p>
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--ds-text-secondary)] ">
                      {t("view.crm.gdpr_erase_desc", "Unwiderrufliche Anonymisierung aller personenbezogenen Kennungen (Name, Mail, Telefon, Notizen, Profilfoto). Gesetzliche steuerrechtliche Aufbewahrungsfristen (z. B. Beleg-Buchungen gem. § 147 AO) bleiben unberührt.")}
                    </p>
                    <button
                      type="button"
                      onClick={() => void anonymizeGdpr()}
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700"
                    >
                      <span>🗑️</span>
                      <span>{t("view.crm.gdpr_erase_btn", "Datensatz gemäß Art. 17 DSGVO anonymisieren")}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="flex shrink-0 items-center justify-between border-t border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-4 ">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void deleteContact()}
                  title={t("view.crm.delete_contact_title", "Kontakt löschen")}
                  aria-label={t("view.crm.delete_contact_title", "Kontakt löschen")}
                  className="cursor-pointer rounded-xl p-2 text-lg leading-none text-[var(--ds-danger)] transition hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-danger)]"
                >
                  🗑️
                </button>
                <button
                  type="button"
                  onClick={() => setRating(0)}
                  title={t("view.crm.reset_rating_title", "Sterne-Bewertung auf 0 zurücksetzen")}
                  aria-label={t("view.crm.reset_rating_title", "Sterne-Bewertung auf 0 zurücksetzen")}
                  className="cursor-pointer rounded-xl p-2 text-lg leading-none text-[var(--ds-warning)] transition hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-warning)]"
                >
                  🔄
                </button>
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  title={t("view.crm.layout_editor_unavailable", "Formular-Layout-Editor derzeit nicht verfügbar")}
                  className="cursor-not-allowed rounded-xl p-2 text-lg leading-none text-[var(--ds-text-muted)] opacity-50"
                >
                  ⚙️
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={scheduleFollowUp}
                  title={t("view.crm.followup_title", "Grünen CRM-Termin zum Nachfassen planen")}
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3.5 py-1.5 text-xs font-bold text-[var(--ds-success)] transition hover:bg-[var(--ds-bg-subtle)] dark:border-[var(--ds-border)] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-success)]"
                >
                  <span>📅</span>
                  <span>{t("view.crm.followup_btn", "Nachfassen (CRM)")}</span>
                </button>
                <button
                  type="button"
                  onClick={scheduleGoogleCalendar}
                  title={t("view.crm.google_title", "Google-Kalender-Termin eintragen")}
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3.5 py-1.5 text-xs font-bold text-[var(--ds-text-secondary)] transition hover:bg-[var(--ds-bg-subtle)] dark:border-[var(--ds-border)] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-text-secondary)]"
                >
                  <span>📅</span>
                  <span>{t("view.crm.google_btn", "Termin (Google)")}</span>
                </button>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-lg border border-[var(--ds-border)] px-4 py-2 font-mono font-sans! text-xs font-bold text-[var(--ds-text-secondary)] transition hover:bg-[var(--ds-bg-subtle)] "
                >
                  {t("view.crm.cancel", "Abbrechen")}
                </button>
                <button
                  type="button"
                  id="cd-btn-save"
                  onClick={() => void saveContact()}
                  disabled={saving}
                  className="flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--ds-text-primary)] px-5 py-2 text-xs font-bold text-white shadow-md transition hover:bg-black disabled:opacity-60 dark:hover:bg-[var(--ds-bg-subtle)]"
                >
                  {savedFlash ? (
                    <>
                      <span>✓</span>
                      <span>{t("view.crm.save_done", "Gespeichert!")}</span>
                    </>
                  ) : (
                    <>
                      <span>💾</span>
                      <span>{saving ? t("view.crm.save_saving", "Speichere...") : t("view.crm.save_btn", "Speichern")}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default ContactDrawer;
