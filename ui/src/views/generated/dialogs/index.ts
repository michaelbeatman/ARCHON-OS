/** Dialog-Registry — generiert, alle 41 generierten Dialoge (benannte Exporte). */
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

export const DIALOG_COMPONENTS: Record<string, LazyExoticComponent<ComponentType>> = {
  "adhocsecuritychat": lazy(() => import("./AdhocSecurityChatModalView").then((m) => ({ default: m.AdhocSecurityChatModalView as ComponentType }))),
  "archonauthgate": lazy(() => import("./ArchonAuthGateView").then((m) => ({ default: m.ArchonAuthGateView as ComponentType }))),
  "archonfilepre": lazy(() => import("./ArchonFilePreviewView").then((m) => ({ default: m.ArchonFilePreviewView as ComponentType }))),
  "archonliabilitydisclaimer": lazy(() => import("./ArchonLiabilityDisclaimerModalView").then((m) => ({ default: m.ArchonLiabilityDisclaimerModalView as ComponentType }))),
  "auditdetail": lazy(() => import("./AuditDetailModalView").then((m) => ({ default: m.AuditDetailModalView as ComponentType }))),
  "avatarpicker": lazy(() => import("./AvatarPickerModalView").then((m) => ({ default: m.AvatarPickerModalView as ComponentType }))),
  "boardroomdetail": lazy(() => import("./BoardroomDetailModalView").then((m) => ({ default: m.BoardroomDetailModalView as ComponentType }))),
  "boardroomlive": lazy(() => import("./BoardroomLiveDialogModalView").then((m) => ({ default: m.BoardroomLiveDialogModalView as ComponentType }))),
  "boardroommoa": lazy(() => import("./BoardroomMoaModalView").then((m) => ({ default: m.BoardroomMoaModalView as ComponentType }))),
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
  "pluginconfig": lazy(() => import("./PluginConfigModalView").then((m) => ({ default: m.PluginConfigModalView as ComponentType }))),
  // privacysettings: nativer PrivacySettingsDialog in views/settings/ (P5d).
  "privacysettings": lazy(() => import("../../../views/settings/PrivacySettingsDialog").then((m) => ({ default: m.PrivacySettingsDialog as ComponentType }))),
  "prompttemplate": lazy(() => import("./PromptTemplateModalView").then((m) => ({ default: m.PromptTemplateModalView as ComponentType }))),
  "rolemanager": lazy(() => import("./RoleManagerModalView").then((m) => ({ default: m.RoleManagerModalView as ComponentType }))),
  "showroomhtml": lazy(() => import("./ShowroomHtmlModalView").then((m) => ({ default: m.ShowroomHtmlModalView as ComponentType }))),
  "showroomimage": lazy(() => import("./ShowroomImageModalView").then((m) => ({ default: m.ShowroomImageModalView as ComponentType }))),
  "skilleditor": lazy(() => import("./SkillEditorModalView").then((m) => ({ default: m.SkillEditorModalView as ComponentType }))),
  "sureprompts": lazy(() => import("./SurepromptsModalView").then((m) => ({ default: m.SurepromptsModalView as ComponentType }))),
  "systemsettings": lazy(() => import("./SystemSettingsModalView").then((m) => ({ default: m.SystemSettingsModalView as ComponentType }))),
  "systemupdate": lazy(() => import("./SystemUpdateDialogModalView").then((m) => ({ default: m.SystemUpdateDialogModalView as ComponentType }))),
  "toolconfig": lazy(() => import("./ToolConfigModalView").then((m) => ({ default: m.ToolConfigModalView as ComponentType }))),
  "watchdogauditor": lazy(() => import("./WatchdogAuditorModalView").then((m) => ({ default: m.WatchdogAuditorModalView as ComponentType }))),
  "watchdogsettings": lazy(() => import("./WatchdogSettingsModalView").then((m) => ({ default: m.WatchdogSettingsModalView as ComponentType }))),
};
