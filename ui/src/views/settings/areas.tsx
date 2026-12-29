/** Die neun Bereiche der Einstellungen. Jeder setzt vorhandene Bausteine zusammen. */
import { lazy, type ComponentType, type ReactNode } from "react";
import { BrainCircuit, Building2, PlugZap, RefreshCw, Send, ShieldCheck, SlidersHorizontal, Bot, Users } from "lucide-react";
import { Button, Fold } from "@/components/ui";
import { goTo } from "@/lib/navigate";
import { DataProtection } from "./DataProtection";

const named = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => lazy(() => load().then((m) => ({ default: m[name] })));

const Hermes = named(() => import("./HermesConfigTab"), "HermesConfigTab");
const Jev = named(() => import("./SettingsPluginTabs"), "SettingsJevTab");
const Memory = named(() => import("./SettingsPluginTabs"), "SettingsMemoryTab");
const EmailGuard = named(() => import("./SettingsPluginTabs"), "SettingsEmailGuardTab");
const Validate = named(() => import("./SettingsPluginTabs"), "SettingsValidateTab");
const Services = named(() => import("./SettingsOpsTabs"), "SettingsServicesTab");
const Credentials = named(() => import("./SettingsOpsTabs"), "SettingsCredentialsTab");
const Routing = named(() => import("./SettingsRoutingTab"), "SettingsRoutingTab");
const Keys = named(() => import("./ApiKeysTab"), "ApiKeysTab");
const Design = named(() => import("./SettingsDesignTab"), "SettingsDesignTab");
const General = named(() => import("./GeneralSettingsTab"), "GeneralSettingsTab");
const Comm = named(() => import("./SettingsCommTab"), "SettingsCommTab");
const Report = named(() => import("./ReportTemplateDesigner"), "ReportTemplateDesigner");
const Corporate = named(() => import("./SettingsCorporateTab"), "SettingsCorporateTab");
const AuthUsers = named(() => import("./AuthPasskeyTab"), "AuthPasskeyTab");
const Backup = named(() => import("./BackupUpdateTab"), "BackupUpdateTab");
const Smtp = named(() => import("./SmtpSettingsTab"), "SmtpSettingsTab");
const Egress = named(() => import("./ZeroEgressTab"), "ZeroEgressTab");

export type AreaId = "general" | "models" | "work" | "memory" | "security" | "messages" | "company" | "users" | "system";

/** Alte Reiter-Kennungen (Suche, Sprünge aus anderen Ansichten) → Bereich und Abschnitt. */
export const OLD_TABS: Record<string, { area: AreaId; part?: string }> = {
  kernel: { area: "work" },
  jev: { area: "work", part: "jev" },
  validate: { area: "work", part: "validate" },
  memory: { area: "memory" },
  "email-guard": { area: "security", part: "guard" },
  routing: { area: "models" },
  keys: { area: "models", part: "access" },
  credentials: { area: "models", part: "credentials" },
  design: { area: "general", part: "design" },
  comm: { area: "messages" },
  "report-designer": { area: "messages", part: "report" },
  corporate: { area: "company" },
  users: { area: "users" },
  services: { area: "system", part: "services" },
  update: { area: "system" },
};

/** Ein zugeklappter Abschnitt; lädt erst beim Öffnen. */
function Part({ id, label, open, children }: { id: string; label: string; open?: boolean; children: ReactNode }) {
  return (
    <div id={`settings-part-${id}`}>
      <Fold label={label} defaultOpen={open}>
        <div className="pt-3 [&>*]:h-auto [&>*]:overflow-visible">{children}</div>
      </Fold>
    </div>
  );
}

function Moved({ title, hint, button, path }: { title: string; hint: string; button: string; path: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-[var(--ds-border)] py-3">
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold">{title}</span>
        <span className="block text-xs text-[var(--ds-text-muted)]">{hint}</span>
      </span>
      <Button variant="secondary" onClick={() => goTo(path)}>
        {button}
      </Button>
    </div>
  );
}

interface Area {
  id: AreaId;
  title: string;
  hint: string;
  lead: string;
  icon: ReactNode;
  body: (part: string) => ReactNode;
}

const icon = "h-4 w-4";

export const AREAS: ReadonlyArray<Area> = [
  {
    id: "general",
    title: "Allgemein",
    hint: "Sprache, Aussehen",
    lead: "Sprache, Grundwerte und wie Archon aussieht",
    icon: <SlidersHorizontal className={icon} />,
    body: (part) => (
      <>
        <General />
        <Part id="design" label="Aussehen: Design, Hell und Dunkel, CSS-Bausteine" open={part === "design"}>
          <Design />
        </Part>
      </>
    ),
  },
  {
    id: "models",
    title: "Modelle & Zugänge",
    hint: "Anbieter, Schlüssel",
    lead: "Welches Modell arbeitet und womit es sich anmeldet",
    icon: <PlugZap className={icon} />,
    body: (part) => (
      <>
        <Routing />
        <Part id="credentials" label="Schlüssel und Anmeldedaten der Anbieter" open={part === "credentials"}>
          <Credentials />
        </Part>
        <Part id="access" label="Zugang für andere Programme" open={part === "access"}>
          <Keys />
        </Part>
      </>
    ),
  },
  {
    id: "work",
    title: "Arbeitsweise",
    hint: "Denken, Prüfen, Grenzen",
    lead: "Wie Agenten denken, prüfen und berichten",
    icon: <Bot className={icon} />,
    body: (part) => (
      <>
        <Hermes />
        <Part id="jev" label="Vorher planen (Predecision), mit Test" open={part === "jev"}>
          <Jev />
        </Part>
        <Part id="validate" label="Qualitätsprüfung, mit Ausprobieren" open={part === "validate"}>
          <Validate />
        </Part>
        <Moved title="Budget und Grenzen" hint="Dieselben Werte, jetzt im Token Guard" button="Zum Token Guard" path="/app/token-guard?tab=limits" />
        <Moved title="Methodiken" hint="Dieselbe Liste, jetzt im AI-Boardroom" button="Zum Boardroom" path="/app/ai-boardroom" />
      </>
    ),
  },
  {
    id: "memory",
    title: "Gedächtnis",
    hint: "Was Archon sich merkt",
    lead: "Was gespeichert, zusammengefasst und vergessen wird",
    icon: <BrainCircuit className={icon} />,
    body: () => <Memory />,
  },
  {
    id: "security",
    title: "Sicherheit",
    hint: "Datenschutz, Schutzregeln",
    lead: "Was deinen Rechner verlässt und was Agenten dürfen",
    icon: <ShieldCheck className={icon} />,
    body: (part) => (
      <>
        <DataProtection />
        <Part id="guard" label="Schutz vor versteckten Befehlen, mit Text-Test" open={part === "guard"}>
          <EmailGuard />
        </Part>
        <Part id="egress" label="Verbindungen nach außen ansehen und prüfen" open={part === "egress"}>
          <Egress />
        </Part>
        <Moved title="Riskante Befehle" hint="Unter Arbeitsweise, „Technische Werte“, Abschnitt Befehle" button="Zur Arbeitsweise" path="/app/settings?area=work" />
      </>
    ),
  },
  {
    id: "messages",
    title: "Nachrichten",
    hint: "E-Mail, Telegram, Berichte",
    lead: "Wie Archon dich erreicht und wie Berichte aussehen",
    icon: <Send className={icon} />,
    body: (part) => (
      <>
        <Comm />
        <Part id="smtp" label="E-Mail-Versand: Server, Zugang und Testmail" open={part === "smtp"}>
          <Smtp />
        </Part>
        <Part id="report" label="Berichte gestalten, mit Vorschau" open={part === "report"}>
          <Report />
        </Part>
      </>
    ),
  },
  {
    id: "company",
    title: "Firma",
    hint: "Daten, Logo, Vorlagen",
    lead: "Stammdaten, Formulare und Vorlagen",
    icon: <Building2 className={icon} />,
    body: () => <Corporate />,
  },
  {
    id: "users",
    title: "Benutzer",
    hint: "Anmeldung, Handy",
    lead: "Wer sich anmelden darf und wie",
    icon: <Users className={icon} />,
    body: () => <AuthUsers />,
  },
  {
    id: "system",
    title: "System & Updates",
    hint: "Dienste, Backups",
    lead: "Läuft alles, ist alles aktuell, ist alles gesichert",
    icon: <RefreshCw className={icon} />,
    body: (part) => (
      <>
        <Backup />
        <Part id="services" label="Dienste und Überwachung" open={part === "services"}>
          <Services />
        </Part>
        <Moved title="Protokolle der Dienste" hint="Laufende Ausgaben ansehen" button="Zum Protokoll" path="/app/telemetrie?tab=logs" />
      </>
    ),
  },
];
