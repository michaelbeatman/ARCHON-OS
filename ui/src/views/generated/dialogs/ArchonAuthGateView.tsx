// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ArchonAuthGateView() {
  return (
    <>
<div id="archon-auth-gate" role="dialog" aria-modal="true" style={{ position: 'fixed', inset: '0px', zIndex: '20000000', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(2, 6, 23, 0.94)', backdropFilter: 'blur(6px)', fontFamily: 'Outfit, sans-serif' }} aria-hidden="false" aria-label="archon-auth-gate" tabIndex={-1}>
      <form id="archon-auth-form" style={{ width: '340px', maxWidth: '92vw', background: '#0f172a', border: '1px solid #1e293b', borderRadius: '16px', padding: '22px', display: 'flex', flexDirection: 'column', gap: '12px', boxShadow: '0 20px 60px rgba(0,0,0,.5)' }}>
        <div style={{ fontSize: '13px', fontWeight: '800', letterSpacing: '.14em', textTransform: 'uppercase', color: '#e2e8f0' }}>Archon OS</div>
        <div style={{ fontSize: '12px', color: '#94a3b8', marginBottom: '4px' }}>Bitte anmelden — Multi-User-Modus ist aktiv.</div>
        <input id="archon-auth-user" placeholder="Benutzername" autoComplete="username" required style={{ background: '#020617', border: '1px solid #1e293b', borderRadius: '10px', padding: '10px 12px', color: '#e2e8f0', fontFamily: 'JetBrains Mono,monospace', fontSize: '12px', outline: 'none' }} />
        <input id="archon-auth-pass" type="password" placeholder="Passwort" autoComplete="current-password" required style={{ background: '#020617', border: '1px solid #1e293b', borderRadius: '10px', padding: '10px 12px', color: '#e2e8f0', fontFamily: 'JetBrains Mono,monospace', fontSize: '12px', outline: 'none' }} />
        <div id="archon-auth-error" style={{ display: 'block', color: 'rgb(248, 113, 113)', fontSize: '11px', fontFamily: '&quot' }}>Sitzung abgelaufen — bitte erneut anmelden.</div>
        <button type="submit" style={{ background: '#0284c7', color: '#fff', border: '0', borderRadius: '10px', padding: '10px', fontWeight: '800', fontSize: '12px', cursor: 'pointer' }}>Anmelden</button>
      </form></div>
    </>
  );
}
