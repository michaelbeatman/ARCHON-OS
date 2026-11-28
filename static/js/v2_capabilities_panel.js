// Archon v2 Capabilities UI Bridge (M32-M94)
(function () {
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  async function renderControlPanel(container) {
    if (!container) return;
    container.innerHTML = '<div class="p-4 text-xs text-slate-400">Lade Archon v2 Module...</div>';
    try {
      async function fetchList(url, key) {
        const r = await fetch(url);
        if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + key);
        const data = await r.json();
        const list = data && data[key];
        if (!Array.isArray(list)) throw new Error('EMPTY_PAYLOAD ' + key);
        return { list: list, error: null };
      }
      // Pro Endpunkt Fehlerstatus behalten: ein ausgefallener HITL-/Taint-
      // Endpunkt darf nie als "0 ausstehende Freigaben" gerendert werden.
      const results = await Promise.all([
        fetchList('/api/v2/operations/templates', 'templates').catch(err => ({ list: null, error: String(err.message || err) })),
        fetchList('/api/v1/guardian/taint/approvals', 'approvals').catch(err => ({ list: null, error: String(err.message || err) })),
        fetchList('/api/v2/eval/gold-deck', 'deck').catch(err => ({ list: null, error: String(err.message || err) })),
      ]);
      const tplRes = results[0];
      const taintRes = results[1];
      const deckRes = results[2];
      function countOrError(res, suffix) {
        return res.error
          ? `Daten nicht verfügbar: ${esc(res.error)}`
          : `${esc(res.list.length)} ${suffix}`;
      }

      container.innerHTML = `
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 p-4">
          <div class="p-4 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-2">
            <h4 class="text-xs font-bold uppercase tracking-wider">Offene Taint-HITL-Freigaben (M89)</h4>
            <div class="text-xs text-[var(--muted-foreground)]">${countOrError(taintRes, 'ausstehende Freigabe(n)')}</div>
          </div>
          <div class="p-4 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-2">
            <h4 class="text-xs font-bold uppercase tracking-wider">Operations-Vorlagen (M62)</h4>
            <div class="text-xs text-[var(--muted-foreground)]">${countOrError(tplRes, 'aktive Vorlagen verfuegbar')}</div>
          </div>
          <div class="p-4 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-2">
            <h4 class="text-xs font-bold uppercase tracking-wider">Eval-Benchmark-Deck (M50)</h4>
            <div class="text-xs text-[var(--muted-foreground)]">${countOrError(deckRes, 'Referenz-Aufgaben geladen')}</div>
          </div>
        </div>`;
    } catch (err) {
      container.innerHTML = `<div class="p-4 text-xs text-red-400">Fehler beim Laden: ${esc(err.message)}</div>`;
    }
  }

  window.archonV2Panel = { renderControlPanel };
})();
