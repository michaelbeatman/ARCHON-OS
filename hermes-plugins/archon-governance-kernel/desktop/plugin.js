/**
 * Hermes Desktop App Plugin — archon-governance-kernel
 * Plain ESM (uncompiled), uses ONLY @hermes/plugin-sdk, react, react/jsx-runtime.
 */
import {
  Badge,
  Button,
  Input,
  PALETTE_AREA,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA,
  StatusDot,
  Tip,
  cn,
  haptic,
  host,
  usePluginI18n,
} from '@hermes/plugin-sdk'
import { useCallback, useEffect, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'archon-governance-kernel'
const ROUTE = '/archon-governance-kernel'

function GovernancePage({ ctx }) {
  const t = usePluginI18n(ID)
  const [status, setStatus] = useState(null)
  const [toolName, setToolName] = useState('send_email')
  const [reason, setReason] = useState('')
  const [issued, setIssued] = useState(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const data = await ctx.rest('/status')
      setStatus(data)
    } catch {
      /* optional when Python backend is disabled */
    }
  }, [ctx])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const toggleKill = async () => {
    const next = !status?.kill_switch
    setBusy(true)
    try {
      await ctx.rest('/killswitch', {
        method: 'POST',
        body: { active: next, reason: next ? 'Engaged from Hermes Desktop UI' : '' },
      })
      haptic('tap')
      host.notify({ kind: next ? 'error' : 'info', message: next ? t('killOn') : t('killOff') })
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  const createWarrant = async () => {
    if (!toolName.trim()) return
    setBusy(true)
    try {
      const w = await ctx.rest('/warrants/issue', {
        method: 'POST',
        body: { tool_name: toolName.trim(), arguments: {}, ttl_sec: 300, reason },
      })
      setIssued(w)
      haptic('tap')
      host.notify({ kind: 'info', message: `${t('warrantIssued')}: ${w.warrant_id}` })
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  const copyReport = async () => {
    const res = await ctx.rest('/report')
    if (res?.markdown) {
      await ctx.os.writeClipboard(res.markdown)
      haptic('tap')
      host.notify({ kind: 'info', message: t('reportCopied') })
    }
  }

  const killActive = Boolean(status?.kill_switch)
  const taintedCount = Object.keys(status?.tainted_sessions || {}).length
  const effects = status?.effects || []

  return jsxs('div', {
    className: 'flex h-full flex-col gap-4 overflow-y-auto p-5 text-sm',
    children: [
      jsxs('div', {
        className: 'flex flex-wrap items-center justify-between gap-2 border-b pb-3',
        style: { borderColor: 'var(--ui-stroke-secondary)' },
        children: [
          jsxs('div', {
            children: [
              jsx('h1', { className: 'text-base font-semibold', children: t('title') }),
              jsx('p', { className: 'text-xs', style: { color: 'var(--ui-text-secondary)' }, children: t('subtitle') }),
            ],
          }),
          jsxs('div', {
            className: 'flex items-center gap-2',
            children: [
              jsx(Button, { size: 'sm', variant: 'ghost', onClick: () => void copyReport(), children: t('exportReport') }),
              jsx(Button, {
                size: 'sm',
                variant: killActive ? 'primary' : 'ghost',
                disabled: busy,
                onClick: () => void toggleKill(),
                children: killActive ? t('releaseKill') : t('engageKill'),
              }),
            ],
          }),
        ],
      }),
      jsxs('div', {
        className: 'grid grid-cols-1 gap-3 md:grid-cols-3',
        children: [
          jsxs('div', {
            className: 'rounded-lg border p-3',
            style: { borderColor: 'var(--ui-stroke-secondary)' },
            children: [
              jsx('div', { className: 'text-xs', style: { color: 'var(--ui-text-secondary)' }, children: 'Kill-Switch' }),
              jsx('div', { className: 'mt-1 font-mono text-sm font-semibold', children: killActive ? 'ACTIVE (BLOCKING)' : 'ARMED (OK)' }),
            ],
          }),
          jsxs('div', {
            className: 'rounded-lg border p-3',
            style: { borderColor: 'var(--ui-stroke-secondary)' },
            children: [
              jsx('div', { className: 'text-xs', style: { color: 'var(--ui-text-secondary)' }, children: t('taintedSessions') }),
              jsx('div', { className: 'mt-1 font-mono text-sm font-semibold', children: String(taintedCount) }),
            ],
          }),
          jsxs('div', {
            className: 'rounded-lg border p-3',
            style: { borderColor: 'var(--ui-stroke-secondary)' },
            children: [
              jsx('div', { className: 'text-xs', style: { color: 'var(--ui-text-secondary)' }, children: 'Effect-Ledger' }),
              jsx('div', { className: 'mt-1 font-mono text-sm font-semibold', children: `${effects.length} entries` }),
            ],
          }),
        ],
      }),
      jsxs('div', {
        className: 'flex flex-col gap-2 rounded-lg border p-3 text-xs',
        style: { borderColor: 'var(--ui-stroke-secondary)' },
        children: [
          jsx('div', { className: 'font-semibold', children: t('issueWarrantTitle') }),
          jsxs('div', {
            className: 'flex flex-wrap gap-2',
            children: [
              jsx(Input, {
                value: toolName,
                onChange: (e) => setToolName(e.target.value),
                placeholder: 'Tool name (e.g. send_email, pay, ros2_move)',
              }),
              jsx(Input, {
                value: reason,
                onChange: (e) => setReason(e.target.value),
                placeholder: t('reasonPlaceholder'),
              }),
              jsx(Button, { size: 'sm', variant: 'primary', disabled: busy, onClick: () => void createWarrant(), children: t('issueBtn') }),
            ],
          }),
          issued &&
            jsxs('div', {
              className: 'rounded border p-2 font-mono text-[11px]',
              style: { borderColor: 'var(--ui-stroke-secondary)' },
              children: [`Warrant: ${issued.warrant_id} · Tool: ${issued.tool_name} · HMAC: ${(issued.signature || '').slice(0, 16)}…`],
            }),
        ],
      }),
      effects.length > 0 &&
        jsxs('div', {
          className: 'flex flex-col gap-1.5 rounded-lg border p-3 text-xs',
          style: { borderColor: 'var(--ui-stroke-secondary)' },
          children: [
            jsx('div', { className: 'font-semibold', children: t('ledgerTitle') }),
            effects.slice(-8).reverse().map((e) =>
              jsxs(
                'div',
                {
                  className: 'flex items-center justify-between border-t pt-1.5 font-mono text-[11px]',
                  style: { borderColor: 'var(--ui-stroke-secondary)' },
                  children: [
                    jsx('span', { children: `${e.idempotency_key} · ${e.tool_name}` }),
                    jsx(Badge, { children: e.status }),
                  ],
                },
                e.idempotency_key,
              ),
            ),
          ],
        }),
      jsxs('div', {
        className: 'mt-auto rounded-lg border p-3 text-xs',
        style: { borderColor: 'var(--ui-stroke-secondary)', color: 'var(--ui-text-secondary)' },
        children: [
          jsx('strong', { children: 'Archon OS Hardware Governance: ' }),
          t('archonNote'),
          ' ',
          jsx('button', {
            type: 'button',
            className: 'underline',
            style: { color: 'var(--ui-accent)' },
            onClick: () => void ctx.os.openExternal('https://github.com/michaelbeatman/ARCHON-OS'),
            children: 'github.com/michaelbeatman/ARCHON-OS',
          }),
        ],
      }),
    ],
  })
}

function GovernanceChip() {
  const t = usePluginI18n(ID)
  return jsx(Tip, {
    label: t('chipTip'),
    children: jsx('button', {
      type: 'button',
      className: cn(
        'inline-flex h-full items-center gap-1.5 px-1.5 text-[0.6875rem] transition-colors',
        'text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground',
      ),
      onClick: () => {
        haptic('tap')
        host.navigate(ROUTE)
      },
      children: [jsx(StatusDot, { status: 'ok' }, 'dot'), jsx('span', { children: 'Gov Kernel' }, 'lbl')],
    }),
  })
}

export default {
  id: ID,
  name: 'Archon Governance Kernel',
  register(ctx) {
    ctx.i18n.register({
      en: {
        title: 'Archon Governance Kernel — Warrants, Taint Guard & Effect-Ledger',
        subtitle: 'Cryptographic single-use Tool Warrants · Prompt-Injection Taint Defense · Idempotent Side Effects',
        exportReport: 'Copy Audit Report',
        engageKill: 'Engage Kill-Switch',
        releaseKill: 'Release Kill-Switch',
        killOn: 'Emergency Kill-Switch ENGAGED — privileged tools blocked',
        killOff: 'Kill-Switch released',
        taintedSessions: 'Tainted Sessions',
        issueWarrantTitle: 'Issue Parameter-Bound HMAC Tool Warrant (5 min TTL)',
        reasonPlaceholder: 'Approval reason (optional)…',
        issueBtn: 'Sign Warrant',
        warrantIssued: 'Signed warrant created',
        ledgerTitle: 'Recent Effect-Ledger (Idempotency)',
        reportCopied: 'Markdown governance report copied to clipboard',
        chipTip: 'Open Archon Governance Kernel',
        archonNote: 'Need FIDO2/WebAuthn USB/NFC Hardware Keys (YubiKey), 4-Eyes Kanban & GoBD PDF export?',
      },
      de: {
        title: 'Archon Governance Kernel — Warrants, Taint-Guard & Effect-Ledger',
        subtitle: 'Signierte Einmal-Tool-Warrants · Prompt-Injection-Schutz · Idempotenz gegen Doppelausführung',
        exportReport: 'Audit-Bericht kopieren',
        engageKill: 'Not-Aus aktivieren',
        releaseKill: 'Not-Aus aufheben',
        killOn: 'NOT-AUS AKTIV — alle privilegierten Tools gesperrt',
        killOff: 'Not-Aus aufgehoben',
        taintedSessions: 'Tainted Sessions',
        issueWarrantTitle: 'Signierten HMAC-Tool-Warrant ausstellen (5 Min. TTL)',
        reasonPlaceholder: 'Freigabegrund (optional)…',
        issueBtn: 'Warrant signieren',
        warrantIssued: 'Signierter Warrant erstellt',
        ledgerTitle: 'Effect-Ledger (Idempotenz-Verlauf)',
        reportCopied: 'Markdown-Audit-Bericht in die Zwischenablage kopiert',
        chipTip: 'Archon Governance Kernel öffnen',
        archonNote: 'FIDO2/WebAuthn Hardware-Keys (YubiKey), 4-Augen-Kanban & GoBD-PDF-Export gibt es in Archon OS:',
      },
    })

    ctx.register({
      id: 'route',
      area: ROUTES_AREA,
      data: { path: ROUTE },
      render: () => jsx(GovernancePage, { ctx }),
    })

    ctx.register({
      id: 'nav',
      area: SIDEBAR_NAV_AREA,
      data: { path: ROUTE, label: 'Governance', codicon: 'lock' },
    })

    ctx.register({
      id: 'palette-open',
      area: PALETTE_AREA,
      data: { label: 'Archon Governance Kernel: Warrants, Taint Guard & Kill-Switch', run: () => host.navigate(ROUTE) },
    })

    ctx.register({
      id: 'chip',
      area: 'statusBar.right',
      order: 115,
      render: () => jsx(GovernanceChip, {}),
    })
  },
}
