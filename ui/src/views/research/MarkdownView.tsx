// DS-1: Die Baustein-Implementierung liegt zentral in
// ui/src/components/ui/MarkdownView.tsx. Dieser Re-Export bleibt bis DS-3
// bestehen, damit bestehende Imports unverändert weiterlaufen.
export { MarkdownView, renderInline, type MarkdownViewProps } from "@/components/ui/MarkdownView";
