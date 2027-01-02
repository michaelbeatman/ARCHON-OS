// Zentrale Baustein-Bibliothek (Design-System DS-1, 25 Bausteine in 5 Gruppen).
// Bestehende Exporte bleiben 100 % rückwärtskompatibel.
// DS-3: CadreTileTabs geloescht (alle Verbraucher auf Tabs variant="tiles").

export { Badge, type BadgeProps, type BadgeTone } from "./Badge";
export { Button, type ButtonProps, type ButtonSize, type ButtonVariant } from "./Button";
export {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  type CardPadding,
  type CardProps,
} from "./Card";
export { DataTable, type DataColumn, type DataTableProps } from "./DataTable";
export { EmptyState, type EmptyStateProps } from "./EmptyState";
export { FilterBar, FilterPill, type FilterBarProps, type FilterPillProps } from "./FilterBar";
export { Input, noPasswordManager, type InputProps } from "./Input";
export { KpiTile, type KpiTileProps } from "./KpiTile";
export { Modal, type ModalProps } from "./Modal";
export { Select, type SelectProps } from "./Select";
export { Skeleton } from "./Skeleton";
export { Tabs, nextTabIndex, tabDomId, tabPanelDomId, tabPanelProps, type TabItem, type TabsProps, type TabsVariant } from "./Tabs";

// --- DS-1 neu (Gruppen 1–5) -------------------------------------------------
// Gruppe 1 — Seiten-Rahmen
export { PageShell, type PageShellProps } from "./PageShell";
export { PageHeader, type PageHeaderProps, type PageHeaderStatus } from "./PageHeader";
export {
  ALL_PROVIDERS,
  ProviderModelPicker,
  formatContext,
  normalizeProvider,
  runsLocally,
  useModelCatalog,
  type CatalogModelEntry,
  type ModelCatalogResponse,
  type ProviderDef,
  type ProviderModelPickerProps,
} from "./ProviderModelPicker";
export { SyncHeaderButton, type SyncHeaderButtonProps } from "./SyncHeaderButton";
export { SplitPane, type SplitPaneProps } from "./SplitPane";

// Gruppe 2 — Navigation & Filter
export { Toolbar, type ToolbarProps } from "./Toolbar";

// Gruppe 3 — Formulare
export { Textarea, type TextareaProps } from "./Textarea";
export { Switch, type SwitchProps } from "./Switch";
export { FormField, type FormFieldProps } from "./FormField";

// Gruppe 4 — Daten & Status
export { KpiStrip, type KpiStripProps } from "./KpiStrip";
export { Banner, type BannerProps, type BannerTone } from "./Banner";

// Gruppe 5 — Overlays & Inhalt
export { ConfirmDialog, type ConfirmDialogProps } from "./ConfirmDialog";
export { ConfirmHost, confirmAction, promptAction, type ConfirmOptions, type PromptOptions } from "./confirm";
export { useFocusTrap, type FocusTrapOptions } from "./useFocusTrap";
export { Drawer, type DrawerProps } from "./Drawer";
export { MarkdownView, renderInline, type MarkdownViewProps } from "./MarkdownView";
export { KeyValueList, type KeyValueItem, type KeyValueListProps } from "./KeyValueList";
export { CodeBlock, type CodeBlockProps } from "./CodeBlock";
export { ActionMenu, type ActionMenuItem, type ActionMenuProps } from "./ActionMenu";

// Gruppe 6 — Ruhige Bausteine (Umbau 29.12.2026)
export {
  Avatar,
  Chip,
  Dot,
  Fold,
  Hint,
  IconTile,
  ListRow,
  Meter,
  Pane,
  PaneHead,
  PillFilter,
  SettingRow,
  TextLink,
  type Tone,
} from "./Flat";
