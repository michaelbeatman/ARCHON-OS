/** Dialog-Registry — generiert, alle 41 generierten Dialoge (benannte Exporte). */
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

export const DIALOG_COMPONENTS: Record<string, LazyExoticComponent<ComponentType>> = {
  "adhocsecuritychat": lazy(() => import("./AdhocSecurityChatModalView").then((m) => ({ default: m.AdhocSecurityChatModalView as ComponentType }))),
  "archonauthgate": lazy(() => import("./ArchonAuthGateView").then((m) => ({ default: m.ArchonAuthGateView as ComponentType }))),
  "archonfilepre": lazy(() => import("./ArchonFilePreviewView").then((m) => ({ default: m.ArchonFilePreviewView as ComponentType }))),
  "archonliabilitydisclaimer": lazy(() => import("./ArchonLiabilityDisclaimerModalView").then((m) => ({ default: m.ArchonLiabilityDisclaimerModalView as ComponentType }))),
  "auditdetail": lazy(() => import("./AuditDetailModalView").then((m) => ({ default: m.AuditDetailModalView as ComponentType }))),
  "avatarpicker": lazy(() => import("./AvatarPickerModalView").then((m) => ({ default: m.AvatarPickerModalView as ComponentType }))),
  // boardroomdetail/boardroomlive/boardroommoa: Dialog-Captures entfernt
  // (Paket 3) — Historie/Live/MoA deckt die native BoardroomView ab.
  // brainthemestudio: nativer BrainThemeStudioDialog in shell/ (P5d).
  "brainthemestudio": lazy(() => import("../../../shell/BrainThemeStudioDialog").then((m) => ({ default: m.BrainThemeStudioDialog as ComponentType }))),
  "contexthelp": lazy(() => import("./ContextHelpModalView").then((m) => ({ default: m.ContextHelpModalView as ComponentType }))),
  // crmcontactdrawer: nativer Kontakt-Drawer in der CRM-Ansicht (P3).
  // erpbankimport: natives Bank-Modal in OperationsErpView (P2b).
  // erpitemdrawer: nativer ItemsView-Editor ersetzt den Drawer (P2).
  // gatewaymanager: nativer GatewayManagerDialog in shell/ (P5d).
  "gatewaymanager": lazy(() => import("../../../shell/GatewayManagerDialog").then((m) => ({ default: m.GatewayManagerDialog as ComponentType }))),
  // inboxdetail: natives Detail-Modal in der Inbox-Ansicht (P5b).
  "llmpricecatalog": lazy(() => import("./LlmPriceCatalogModalView").then((m) => ({ default: m.LlmPriceCatalogModalView as ComponentType }))),
  "mcartifact": lazy(() => import("./McArtifactModalView").then((m) => ({ default: m.McArtifactModalView as ComponentType }))),
  "mckpi": lazy(() => import("./McKpiModalView").then((m) => ({ default: m.McKpiModalView as ComponentType }))),
  "attachvaultdoc": lazy(() => import("./ModalAttachVaultDocView").then((m) => ({ default: m.ModalAttachVaultDocView as ComponentType }))),
  // createapikey: nativer ApiKeysTab (P1) ersetzt den generierten Dialog.
  "createinvoice": lazy(() => import("./ModalCreateInvoiceView").then((m) => ({ default: m.ModalCreateInvoiceView as ComponentType }))),
  "emaildraftre": lazy(() => import("./ModalEmailDraftReviewView").then((m) => ({ default: m.ModalEmailDraftReviewView as ComponentType }))),
  "localchanges": lazy(() => import("./ModalLocalChangesView").then((m) => ({ default: m.ModalLocalChangesView as ComponentType }))),
  "newuser": lazy(() => import("./NewUserModalView").then((m) => ({ default: m.NewUserModalView as ComponentType }))),
  "opsdetail": lazy(() => import("./OpsDetailModalView").then((m) => ({ default: m.OpsDetailModalView as ComponentType }))),
  "opsnewtask": lazy(() => import("./OpsNewTaskModalView").then((m) => ({ default: m.OpsNewTaskModalView as ComponentType }))),
  "opsnodedetail": lazy(() => import("./OpsNodeDetailModalView").then((m) => ({ default: m.OpsNodeDetailModalView as ComponentType }))),
  // pluginconfig: Dialog-Capture entfernt (Paket 3) — Guardian nutzt sein
  // natives PluginConfigModal, Plugins seine neue PluginConfigDialog.
  // privacysettings: nativer PrivacySettingsDialog in views/settings/ (P5d).
  "privacysettings": lazy(() => import("../../../views/settings/PrivacySettingsDialog").then((m) => ({ default: m.PrivacySettingsDialog as ComponentType }))),
  "prompttemplate": lazy(() => import("./PromptTemplateModalView").then((m) => ({ default: m.PromptTemplateModalView as ComponentType }))),
  "rolemanager": lazy(() => import("./RoleManagerModalView").then((m) => ({ default: m.RoleManagerModalView as ComponentType }))),
  // showroomhtml/showroomimage: Dialog-Captures entfernt (Paket 3) —
  // Vorschau zeigt die native ShowroomView inline im Inspector.
  "skilleditor": lazy(() => import("./SkillEditorModalView").then((m) => ({ default: m.SkillEditorModalView as ComponentType }))),
  "sureprompts": lazy(() => import("./SurepromptsModalView").then((m) => ({ default: m.SurepromptsModalView as ComponentType }))),
  "systemsettings": lazy(() => import("./SystemSettingsModalView").then((m) => ({ default: m.SystemSettingsModalView as ComponentType }))),
  "systemupdate": lazy(() => import("./SystemUpdateDialogModalView").then((m) => ({ default: m.SystemUpdateDialogModalView as ComponentType }))),
  "toolconfig": lazy(() => import("./ToolConfigModalView").then((m) => ({ default: m.ToolConfigModalView as ComponentType }))),
  // watchdogauditor/watchdogsettings: Dialog-Captures entfernt (Paket 2) —
  // in React ohne Öffner unerreichbar; Optionen deckt der native Watchdog-Tab
  // ab, Auditor-Inhalte (Killswitch-Review) als eigenes Panel nachbauen.
};
