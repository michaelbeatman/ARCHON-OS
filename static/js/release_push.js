// Vorschau vor dem Veröffentlichen: zeigt Zielzweig, Commits und Dateien und lässt
// die Dateien auswählen. Geschützte Dateien erscheinen nur zur Information.
// Rückgabe: { files, preview_id, passkey_proof_token } oder null bei Abbruch.
(function () {
  const t = (key, fallback, params) => cfgT('ui.release_push.' + key, fallback, params);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function section(title, paths) {
    const box = el('details', 'rounded-lg border border-[var(--border)] p-2.5');
    box.append(el('summary', 'cursor-pointer text-xs font-bold', `${title} (${paths.length})`));
    const list = el('ul', 'mt-2 space-y-1 text-[11px] font-mono text-[var(--muted-foreground)] max-h-40 overflow-y-auto');
    paths.forEach(path => list.append(el('li', 'break-all', path)));
    box.append(list);
    return box;
  }

  function fileRow(file) {
    const row = el('label', 'flex items-center gap-2 py-1 text-xs font-mono cursor-pointer');
    const box = el('input');
    box.type = 'checkbox';
    box.value = file.path;
    // Neue Dateien sind bewusst nicht vorausgewählt: dort landen am ehesten private Dinge.
    box.checked = !file.new;
    row.append(box, el('span', 'break-all flex-1', file.path),
      el('span', 'text-[10px] text-[var(--muted-foreground)] shrink-0', file.label));
    return row;
  }

  function build(preview) {
    const layer = el('div', 'fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade');
    layer.id = 'modal-release-preview';
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    const card = el('div', 'bg-[var(--card)] border border-[var(--border)] rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden');
    const title = el('h3', 'p-4 font-bold text-sm border-b border-[var(--border)]', t('title', 'Das wird veröffentlicht'));
    title.id = 'release-preview-title';
    layer.setAttribute('aria-labelledby', title.id);
    const body = el('div', 'p-4 space-y-3 overflow-y-auto flex-1');
    body.append(el('p', 'text-xs font-mono', t('target', 'Zweig {branch} nach {target}, öffentlich sichtbar', {
      branch: preview.branch, target: preview.target,
    })));
    preview.blockers.forEach(reason => body.append(
      el('p', 'text-xs p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-600', reason)));
    const files = el('div', 'rounded-lg border border-[var(--border)] p-2.5');
    files.append(el('p', 'text-xs font-bold mb-1', t('files', 'Geänderte Dateien, bitte auswählen')));
    if (!preview.files.length) files.append(el('p', 'text-xs text-[var(--muted-foreground)]', t('no_files', 'Keine geänderten Dateien')));
    preview.files.forEach(file => files.append(fileRow(file)));
    body.append(files,
      section(t('commits', 'Fertige Commits, die mit hochgeladen werden'), preview.commits),
      section(t('commit_files', 'Dateien in diesen Commits'), preview.commit_files),
      section(t('artifacts', 'Passt das Release selbst an'), preview.release_artifacts),
      section(t('protected', 'Geschützt, wird nie veröffentlicht'), preview.protected));
    const foot = el('div', 'p-3 border-t border-[var(--border)] flex justify-end gap-2');
    const cancel = el('button', 'px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs cursor-pointer', t('cancel', 'Abbrechen'));
    const confirm = el('button', 'px-3.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer', t('confirm', 'Jetzt veröffentlichen'));
    cancel.type = confirm.type = 'button';
    confirm.disabled = preview.blockers.length > 0;
    foot.append(cancel, confirm);
    card.append(title, body, foot);
    layer.append(card);
    return { layer, cancel, confirm };
  }

  function ask(preview) {
    return new Promise(resolve => {
      const { layer, cancel, confirm } = build(preview);
      const onKey = event => { if (event.key === 'Escape') close(null); };
      const close = value => {
        document.removeEventListener('keydown', onKey);
        layer.remove();
        resolve(value);
      };
      cancel.addEventListener('click', () => close(null));
      confirm.addEventListener('click', () => close(
        Array.from(layer.querySelectorAll('input:checked'), box => box.value)));
      document.addEventListener('keydown', onKey);
      document.body.append(layer);
      cancel.focus();
    });
  }

  async function chooseReleaseFiles() {
    const res = await fetch('/api/v1/system/update/push-preview', { method: 'POST' });
    const preview = await res.json();
    if (!res.ok || preview.status !== 'success') {
      throw new Error(preview.message || String(preview.detail || `HTTP ${res.status}`));
    }
    const files = await ask(preview);
    if (files === null) return null;
    const choice = { files, preview_id: preview.preview_id };
    if (preview.passkey_required) {
      const uid = await window.getArchonSessionUid();
      const proof = await window.requirePasskeyForHitl('system', 'system_update_push', true, 'archon-os', uid);
      choice.passkey_proof_token = proof.proof_token || null;
    }
    return choice;
  }

  window.chooseReleaseFiles = chooseReleaseFiles;
})();
