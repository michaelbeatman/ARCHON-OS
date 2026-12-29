// M101: Passkey / WebAuthn (FIDO2) HITL-Verifizierung pro Benutzer
(function () {
  function b64uToBuf(b64u) {
    const pad = '='.repeat((4 - (b64u.length % 4)) % 4);
    const b64 = (b64u + pad).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }

  function bufToB64u(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  async function populatePasskeyUsersDropdown() {
    const sel = document.getElementById('passkey-user-select');
    if (!sel) return;
    const prev = sel.value || 'admin';
    try {
      const res = await fetch('/api/auth/users');
      if (res.ok) {
        const data = await res.json();
        const users = Array.isArray(data.users) ? data.users : (Array.isArray(data) ? data : []);
        if (users.length > 0) {
          sel.innerHTML = users.map(u => {
            const uid = u.id || u.username || 'admin';
            const label = u.username ? `${u.username} (${u.role || 'user'})` : uid;
            return `<option value="${esc(uid)}">${esc(label)}</option>`;
          }).join('');
          if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
        }
      }
    } catch (e) {}
  }

  function renderPasskeyCredentials(creds) {
    const listEl = document.getElementById('passkey-credentials-list');
    if (!listEl) return;
    if (!Array.isArray(creds) || creds.length === 0) {
      listEl.innerHTML = '<span class="text-[var(--muted-foreground)]">Noch kein Passkey registriert.</span>';
      return;
    }
    listEl.innerHTML = creds.map(c => `
      <div class="flex items-center justify-between gap-2 px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]">
        <span class="truncate font-semibold">${esc(c.label || 'Passkey')} <span class="text-[10px] text-[var(--muted-foreground)]">(${esc((c.id || '').slice(0, 12))}…)</span></span>
        <button type="button" onclick="window.deleteUserPasskey('${esc(c.id)}')" class="text-rose-600 hover:underline text-[10px] cursor-pointer shrink-0">Entfernen</button>
      </div>
    `).join('');
  }

  function syncScopeVisibility(scope) {
    const box = document.getElementById('passkey-categories-box');
    if (!box) return;
    const isSel = scope === 'selected';
    box.style.opacity = isSel ? '1' : '0.45';
    box.querySelectorAll('input[type="checkbox"]').forEach(cb => { cb.disabled = !isSel; });
  }

  async function loadPasskeyHitlSettings(userId) {
    await populatePasskeyUsersDropdown();
    const sel = document.getElementById('passkey-user-select');
    const uid = userId || (sel && sel.value) || 'admin';
    try {
      const res = await fetch(`/api/auth/passkey/config?user_id=${encodeURIComponent(uid)}`);
      if (!res.ok) return;
      const cfg = await res.json();
      const enEl = document.getElementById('passkey-hitl-enabled');
      if (enEl) enEl.checked = !!cfg.enabled;
      const scEl = document.getElementById('passkey-hitl-scope');
      if (scEl) scEl.value = cfg.scope || 'all';
      syncScopeVisibility(cfg.scope || 'all');
      const cats = cfg.categories || {};
      ['payments', 'project_start', 'budget_overrun', 'destructive_actions'].forEach(k => {
        const cb = document.getElementById(`passkey-cat-${k}`);
        if (cb) cb.checked = cats[k] !== false;
      });
      renderPasskeyCredentials(cfg.credentials || []);
    } catch (e) {
      console.warn('[PasskeyHITL] Config load error:', e);
    }
  }
  window.loadPasskeyHitlSettings = loadPasskeyHitlSettings;

  function onPasskeyScopeChange(val) {
    syncScopeVisibility(val);
    savePasskeyHitlSettings();
  }
  window.onPasskeyScopeChange = onPasskeyScopeChange;

  async function savePasskeyHitlSettings() {
    const uid = document.getElementById('passkey-user-select')?.value || 'admin';
    const enabled = !!document.getElementById('passkey-hitl-enabled')?.checked;
    const scope = document.getElementById('passkey-hitl-scope')?.value || 'all';
    const categories = {};
    ['payments', 'project_start', 'budget_overrun', 'destructive_actions'].forEach(k => {
      categories[k] = !!document.getElementById(`passkey-cat-${k}`)?.checked;
    });
    try {
      const headers = { 'Content-Type': 'application/json' };
      // Das Abschalten der Passkey-HITL ist selbst eine kritische Aktion und
      // erfordert einen an_user_gebundenen Proof, sofern Credentials existieren.
      if (!enabled && document.querySelectorAll('#passkey-credentials-list button').length > 0
          && typeof window.requirePasskeyForHitl === 'function') {
        const hitl = await window.requirePasskeyForHitl('system', 'Passkey-HITL deaktivieren', true, uid);
        if (!hitl || !hitl.verified) return;
        if (hitl.proof_token) headers['x-passkey-proof'] = hitl.proof_token;
      }
      const res = await fetch('/api/auth/passkey/config', {
        method: 'POST',
        headers,
        body: JSON.stringify({ user_id: uid, enabled, scope, categories }),
      });
      if (res.ok && typeof showNotification === 'function') {
        showNotification('Passkey HITL', 'Verifizierungs-Einstellungen gespeichert.', 'success');
      }
    } catch (e) {}
  }
  window.savePasskeyHitlSettings = savePasskeyHitlSettings;

  async function registerUserPasskey() {
    if (!window.PublicKeyCredential || !navigator.credentials) {
      alert('WebAuthn / Passkeys werden von diesem Browser oder Kontext (nur localhost/HTTPS) nicht unterstützt.');
      return;
    }
    const sel = document.getElementById('passkey-user-select');
    const uid = (sel && sel.value) || 'admin';
    const username = (sel && sel.selectedOptions[0]?.textContent) || uid;
    const label = prompt('Bezeichnung für diesen Passkey (z. B. Google Passkey / Windows Hello):', 'Mein Passkey');
    if (!label) return;
    try {
      let proofToken = '';
      const hasExisting = document.querySelectorAll('#passkey-credentials-list button').length > 0;
      if (hasExisting) {
        const hitl = await requirePasskeyForHitl('system', 'Weiteren Passkey registrieren', false, uid);
        if (hitl && hitl.proof_token) proofToken = hitl.proof_token;
      }
      const optRes = await fetch('/api/auth/passkey/register/options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: uid, username }),
      });
      const optData = await optRes.json();
      if (!optRes.ok) throw new Error(optData.detail || 'Optionen fehlgeschlagen');
      const opts = optData.options;
      opts.challenge = b64uToBuf(opts.challenge);
      opts.user.id = b64uToBuf(opts.user.id);
      if (Array.isArray(opts.excludeCredentials)) {
        opts.excludeCredentials = opts.excludeCredentials.map(c => ({ ...c, id: b64uToBuf(c.id) }));
      }
      const cred = await navigator.credentials.create({ publicKey: opts });
      if (!cred || !cred.response || typeof cred.response.getPublicKey !== 'function') {
        throw new Error('Browser liefert getPublicKey() nicht (moderner Chromium/Firefox/Edge erforderlich).');
      }
      const spki = cred.response.getPublicKey();
      const alg = typeof cred.response.getPublicKeyAlgorithm === 'function' ? cred.response.getPublicKeyAlgorithm() : -7;
      const authDataBuf = typeof cred.response.getAuthenticatorData === 'function' ? cred.response.getAuthenticatorData() : null;
      const verRes = await fetch('/api/auth/passkey/register/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(proofToken ? { 'x-passkey-proof': proofToken } : {}) },
        body: JSON.stringify({
          user_id: uid,
          id: cred.id,
          label,
          alg,
          clientDataJSON: bufToB64u(cred.response.clientDataJSON),
          publicKeySpki: bufToB64u(spki),
          authenticatorData: authDataBuf ? bufToB64u(authDataBuf) : '',
          attestationObject: bufToB64u(cred.response.attestationObject),
          ...(proofToken ? { passkey_proof_token: proofToken } : {}),
        }),
      });
      const verData = await verRes.json();
      if (!verRes.ok) throw new Error(verData.detail || 'Registrierung fehlgeschlagen');
      renderPasskeyCredentials(verData.credentials || []);
      if (typeof showNotification === 'function') showNotification('Passkey', `Passkey '${label}' registriert.`, 'success');
    } catch (err) {
      if (typeof showNotification === 'function') showNotification('Passkey-Fehler', err.message, 'error');
      else alert(err.message);
    }
  }
  window.registerUserPasskey = registerUserPasskey;

  async function deleteUserPasskey(credId) {
    const uid = document.getElementById('passkey-user-select')?.value || 'admin';
    try {
      const hitl = await requirePasskeyForHitl('system', 'Passkey entfernen', false, `${uid}:${credId}`);
      const headers = hitl && hitl.proof_token ? { 'x-passkey-proof': hitl.proof_token } : {};
      const res = await fetch(`/api/auth/passkey/credentials/${encodeURIComponent(credId)}?user_id=${encodeURIComponent(uid)}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        const data = await res.json();
        renderPasskeyCredentials(data.credentials || []);
      }
    } catch (err) {
      if (typeof showNotification === 'function') showNotification('Passkey-Fehler', err.message, 'error');
      else alert(err.message);
    }
  }
  window.deleteUserPasskey = deleteUserPasskey;

  async function requirePasskeyForHitl(category = 'all', actionLabel = 'HITL-Freigabe', force = false, resource = '', userIdOverride = '', extra = {}) {
    // Optionaler UID-Override (5. Parameter, rueckwaertskompatibel): bei
    // Decision-Freigaben ist der Session-Actor die einzige Autoritaet fuer den
    // Proof. `#passkey-user-select` ist nur die Admin-Konfigurationsauswahl und
    // darf die Proof-Identitaet NICHT bestimmen. Die uebergebene UID wird fuer
    // Options UND Verify verwendet (beide muessen identisch sein).
    const uid = String(userIdOverride || '').trim()
      || document.getElementById('passkey-user-select')?.value
      || 'admin';
    const optBody = { user_id: uid, category, action_label: actionLabel, force, resource: resource || uid };
    if (extra && extra.contentHash) optBody.content_hash = String(extra.contentHash);
    if (extra && extra.taskId) optBody.task_id = String(extra.taskId);
    if (extra && extra.requestId) optBody.request_id = String(extra.requestId);
    const optRes = await fetch('/api/auth/passkey/hitl/options', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Aktion UND Ressource müssen in der Challenge gebunden werden, sonst
      // kann ein Proof für Ziel A später für Ziel B verwendet werden.
      body: JSON.stringify(optBody),
    });
    const optData = await optRes.json();
    if (!optRes.ok) throw new Error(optData.detail || 'Passkey-Optionen fehlgeschlagen');
    if (!optData.required) return { required: false, verified: true };
    if (!window.PublicKeyCredential || !navigator.credentials) {
      throw new Error('Passkey-Verifizierung erforderlich, aber WebAuthn wird in diesem Browser nicht unterstützt.');
    }
    const opts = optData.options;
    opts.challenge = b64uToBuf(opts.challenge);
    if (Array.isArray(opts.allowCredentials)) {
      opts.allowCredentials = opts.allowCredentials.map(c => ({ ...c, id: b64uToBuf(c.id) }));
    }
    const assertion = await navigator.credentials.get({ publicKey: opts });
    if (!assertion || !assertion.response) throw new Error('Passkey-Verifizierung abgebrochen.');
    const verRes = await fetch('/api/auth/passkey/hitl/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: uid,
        id: assertion.id,
        clientDataJSON: bufToB64u(assertion.response.clientDataJSON),
        authenticatorData: bufToB64u(assertion.response.authenticatorData),
        signature: bufToB64u(assertion.response.signature),
      }),
    });
    const verData = await verRes.json();
    if (!verRes.ok) throw new Error(verData.detail || 'Signaturprüfung fehlgeschlagen');
    return {
      required: true,
      verified: true,
      proof: verData.proof,
      proof_token: verData.proof && verData.proof.proof_token ? verData.proof.proof_token : null,
    };
  }
  window.requirePasskeyForHitl = requirePasskeyForHitl;

  // ---------------------------------------------------------------------------
  // Decision-Freigaben (Audit 24.11.2026): Session-Actor = einzige Autoritaet.
  // Die UID kommt ausschliesslich vom Backend (/api/auth/me), niemals aus dem
  // Body oder aus der Admin-Auswahl `#passkey-user-select`.
  // ---------------------------------------------------------------------------
  let _sessionUidPromise = null;
  async function getArchonSessionUid() {
    if (!_sessionUidPromise) {
      _sessionUidPromise = (async () => {
        const res = await fetch('/api/auth/me', { signal: AbortSignal.timeout(10000) });
        if (!res.ok) throw new Error('Session-Identitaet nicht verfuegbar (HTTP ' + res.status + ').');
        const data = await res.json().catch(() => ({}));
        const actor = data.user || {};
        const uid = String(actor.id || actor.username || '').trim();
        if (!uid) throw new Error('Session-Identitaet leer — Passkey-Proof nicht moeglich.');
        return uid;
      })().catch(err => { _sessionUidPromise = null; throw err; });
    }
    return _sessionUidPromise;
  }
  window.getArchonSessionUid = getArchonSessionUid;

  // Probed die Passkey-Konfiguration mit exakt derselben Challenge-Bindung wie
  // der spaetere Proof (category/action_label/resource). `force:false` liefert
  // `required:false`, wenn der Session-Actor keinen Passkey konfiguriert hat —
  // dann darf die Freigabe ohne Proof laufen (sonst Sackgasse in Installationen
  // ohne Credentials). Der Entscheidungs-Endpoint prueft identisch fail-closed.
  async function isDecisionPasskeyRequired(uid, actionLabel, resource, extra = {}) {
    const body = {
      user_id: uid,
      // 'all' statt 'system': Gate-Freigaben können backendseitig
      // 'system' ODER 'destructive_actions' prüfen (profil_loeschen).
      // Ein 'all'-Proof wird von beiden akzeptiert und bleibt zusätzlich
      // an action_label + resource + UV gebunden.
      category: 'all',
      action_label: actionLabel,
      force: false,
      resource: resource,
    };
    if (extra && extra.contentHash) body.content_hash = String(extra.contentHash);
    if (extra && extra.taskId) body.task_id = String(extra.taskId);
    if (extra && extra.requestId) body.request_id = String(extra.requestId);
    const res = await fetch('/api/auth/passkey/hitl/options', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data.detail && data.detail.message) || data.detail || 'Passkey-Konfiguration nicht lesbar.');
    return !!data.required;
  }
  window.isDecisionPasskeyRequired = isDecisionPasskeyRequired;

  // B5: die Aktionsbindung kommt AUSSCHLIESSLICH aus der Backend-SSOT
  // `decision_proof_action()` (via GET /api/decisions/proof-action). Eine
  // lokale Rekonstruktion des Strings ist verboten — sie war die Ursache
  // fuer 403 bei jeder HITL-Freigabe.
  async function fetchDecisionProofMeta(typ, ref, taskId = '') {
    let url = '/api/decisions/proof-action?typ=' + encodeURIComponent(String(typ || '')) +
              '&ref=' + encodeURIComponent(String(ref || ''));
    if (taskId) url += '&task_id=' + encodeURIComponent(String(taskId));
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) {
      throw new Error('HITL-Proof-Aktion nicht ermittelbar (HTTP ' + res.status + ').');
    }
    const data = await res.json().catch(() => ({}));
    const action = String(data.action || '').trim();
    if (!action) throw new Error('HITL-Proof-Aktion leer — Freigabe abgebrochen.');
    return { action, contentHash: String(data.content_hash || '').trim() };
  }
  async function fetchDecisionProofAction(typ, ref) {
    const meta = await fetchDecisionProofMeta(typ, ref);
    return meta.action;
  }
  window.fetchDecisionProofAction = fetchDecisionProofAction;
  window.fetchDecisionProofMeta = fetchDecisionProofMeta;

  // Liefert die Proof-Kontext-Daten fuer die Decide-Aufrufstellen. `ref` ist
  // die Decision-ref_id (bei Gates die gate-ID, bei Missionen task-/evt-ID),
  // niemals einfach die task_id. Der actionLabel stammt aus der SSOT.
  async function archonDecisionProofContext(typ, ref, taskId = '') {
    if (typeof window.requirePasskeyForHitl !== 'function') {
      throw new Error('Passkey-Modul nicht geladen — Freigabe aus Sicherheitsgruenden abgebrochen.');
    }
    const rid = String(ref || '').trim();
    if (!rid) {
      throw new Error('Entscheidung ohne ref_id — Freigabe aus Sicherheitsgruenden abgebrochen.');
    }
    const sessionUid = await getArchonSessionUid();
    const meta = await fetchDecisionProofMeta(typ, rid, taskId);
    const needed = await isDecisionPasskeyRequired(sessionUid, meta.action, rid, {
      contentHash: meta.contentHash,
      taskId: taskId || undefined,
    });
    return { needed, sessionUid, actionLabel: meta.action, ref: rid, contentHash: meta.contentHash };
  }
  window.archonDecisionProofContext = archonDecisionProofContext;

  async function testPasskeyHitlVerification() {
    try {
      const res = await requirePasskeyForHitl('all', 'Test-Verifizierung', true, uid);
      if (res.verified && typeof showNotification === 'function') {
        showNotification('Passkey verifiziert', 'Kryptographische Signatur erfolgreich geprüft.', 'success');
      }
    } catch (err) {
      if (typeof showNotification === 'function') showNotification('Passkey-Fehler', err.message, 'error');
      else alert(err.message);
    }
  }
  window.testPasskeyHitlVerification = testPasskeyHitlVerification;

  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => { loadPasskeyHitlSettings(); }, 1200);
  });
})();
