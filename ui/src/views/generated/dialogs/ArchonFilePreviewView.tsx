// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ArchonFilePreviewView() {
  return (
    <>
<div id="archon-file-preview" className="hidden fixed inset-0 items-center justify-center p-6 archon-modal-layer archon-modal-shade" role="dialog" aria-modal="true" aria-hidden="true" aria-label="archon-file-preview">
  <div className="w-full max-w-3xl max-h-[86vh] flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-2xl" data-legacy-click="event.stopPropagation()">
    <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--border)]">
      <span id="afp-title" className="text-[11px] font-mono font-bold text-primary-custom truncate">…</span>
      <div className="flex items-center gap-2 shrink-0">
        <button id="afp-open-original" type="button" className="hidden px-2 py-1 rounded-lg border border-[#d42a2b]/60 bg-[#d42a2b]/10 text-[#d42a2b] hover:bg-[#d42a2b]/20 text-[10.5px] font-mono font-bold transition cursor-pointer" data-i18n="ui.file_preview.open_original">📥 Original öffnen</button>
        <button id="afp-copy" type="button" className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-[#d42a2b] text-[10.5px] font-mono transition cursor-pointer" data-i18n="ui.file_preview.copy_path">Pfad kopieren</button>
        <button type="button" className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-[#d42a2b] text-[10.5px] font-mono transition cursor-pointer" data-legacy-click="closeArchonFilePreview()">✕</button>
      </div>
    </div>
    <div id="afp-body" className="flex-1 overflow-auto p-4 text-[11.5px] leading-relaxed whitespace-pre-wrap font-mono text-primary-custom"></div>
  </div>
</div>
    </>
  );
}
