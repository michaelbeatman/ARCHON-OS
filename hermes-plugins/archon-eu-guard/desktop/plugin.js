/**
 * Hermes Desktop App Plugin — archon-eu-guard (Zero-Egress, GDPR & EU AI Act)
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
  Textarea,
  Tip,
  cn,
  haptic,
  host,
  usePluginI18n,
} from '@hermes/plugin-sdk'
import { useCallback, useEffect, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'archon-eu-guard'
const ROUTE = '/archon-eu-guard'

function EuGuardPage({ ctx }) {
  const t = usePluginI18n(ID)
  const [status, setStatus] = useState(null)
  const [prompt, setPrompt] = useState('')
  const [provider, setProvider] = useState('openai')
  const [checkRes, setCheckRes] = useState(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const data = await ctx.rest('/status')
      setStatus(data)
    } catch {
      /* backend optional when Python half disabled */
    }
  }, [ctx])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const setMode = async (mode) => {
    setBusy(true)
    try {
      await ctx.rest('/config', { method: 'POST', body: { mode } })
      haptic('tap')
      host.notify({ kind: 'info', message: `${t('modeChanged')}: ${mode}` })
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  const runCheck = async () => {
    if (!prompt.trim()) return
    setBusy(true)
    try {
      const res = await ctx.rest('/check', { method: 'POST', body: { prompt, provider } })
      setCheckRes(res)
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  const mode = status?.config?.mode || 'strict'
  const auditValid = status?.audit?.valid !== false
  const auditCount = status?.audit?.entries ?? 0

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
              jsx('p', {
                className: 'text-xs',
                style: { color: 'var(--ui-text-secondary)' },
                children: t('subtitle'),
              }),
            ],
          }),
          jsxs('div', {
            className: 'flex items-center gap-1.5',
            children: [
              ['strict', 'advisory', 'off'].map((m) =>
                jsx(
                  Button,
                  {
                    variant: mode === m ? 'primary' : 'ghost',
                    size: 'sm',
                    disabled: busy,
                    onClick: () => void setMode(m),
                    children: m.toUpperCase(),
                  },
                  m,
                ),
              ),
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
              jsx('div', { className: 'text-xs', style: { color: 'var(--ui-text-secondary)' }, children: t('guardMode') }),
              jsx('div', { className: 'mt-1 font-mono text-sm font-semibold', children: mode.toUpperCase() }),
            ],
          }),
          jsxs('div', {
            className: 'rounded-lg border p-3',
            style: { borderColor: 'var(--ui-stroke-secondary)' },
            children: [
              jsx('div', { className: 'text-xs', style: { color: 'var(--ui-text-secondary)' }, children: t('auditChain') }),
              jsx('div', {
                className: 'mt-1 font-mono text-sm font-semibold',
                children: `${auditValid ? 'SHA-256 OK' : 'BROKEN'} (${auditCount})`,
              }),
            ],
          }),
          jsxs('div', {
            className: 'rounded-lg border p-3',
            style: { borderColor: 'var(--ui-stroke-secondary)' },
            children: [
              jsx('div', { className: 'text-xs', style: { color: 'var(--ui-text-secondary)' }, children: t('fallback') }),
              jsx('div', {
                className: 'mt-1 font-mono text-sm font-semibold',
                children: `${status?.config?.fallback_provider || 'ollama'} / ${status?.config?.fallback_model || 'qwen2.5:14b'}`,
              }),
            ],
          }),
        ],
      }),
      jsxs('div', {
        className: 'flex flex-col gap-2 rounded-lg border p-3',
        style: { borderColor: 'var(--ui-stroke-secondary)' },
        children: [
          jsx('div', { className: 'text-xs font-semibold', children: t('liveTester') }),
          jsx(Input, {
            value: provider,
            onChange: (e) => setProvider(e.target.value),
            placeholder: 'Target provider (e.g. openai, anthropic, ollama, mistral)',
          }),
          jsx(Textarea, {
            rows: 3,
            value: prompt,
            onChange: (e) => setPrompt(e.target.value),
            placeholder: t('promptPlaceholder'),
          }),
          jsx('div', {
            className: 'flex justify-end',
            children: jsx(Button, {
              variant: 'primary',
              size: 'sm',
              disabled: busy,
              onClick: () => void runCheck(),
              children: t('runCheck'),
            }),
          }),
          checkRes &&
            jsxs('div', {
              className: 'rounded border p-2.5 text-xs',
              style: { borderColor: 'var(--ui-stroke-secondary)' },
              children: [
                jsxs('div', {
                  className: 'flex items-center gap-2 font-semibold',
                  children: [
                    jsx(Badge, { children: checkRes.blocked ? 'BLOCKED' : 'ALLOWED' }),
                    jsx('span', { children: checkRes.eu_ai_act?.article || '' }),
                  ],
                }),
                jsx('p', { className: 'mt-1', children: checkRes.reason }),
              ],
            }),
        ],
      }),
      jsxs('div', {
        className: 'mt-auto rounded-lg border p-3 text-xs',
        style: { borderColor: 'var(--ui-stroke-secondary)', color: 'var(--ui-text-secondary)' },
        children: [
          jsx('strong', { children: 'Archon OS Governance Suite: ' }),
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

function EuGuardChip({ ctx }) {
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
      children: [jsx(StatusDot, { status: 'ok' }, 'dot'), jsx('span', { children: 'EU Guard' }, 'lbl')],
    }),
  })
}

export default {
  id: ID,
  name: 'Archon EU Guard',
  register(ctx) {
    ctx.i18n.register({
      en: {
        title: 'Archon EU Guard — Zero-Egress, GDPR & EU AI Act',
        subtitle: 'Fail-closed pre_llm_call residency gate & SHA-256 hash-chained audit trail',
        guardMode: 'Guard Mode',
        auditChain: 'SHA-256 Audit Chain',
        fallback: 'Local Fallback',
        liveTester: 'Live Compliance Gate Tester',
        promptPlaceholder: 'Paste a sample prompt (e.g. IBAN DE89..., contract text, HR data) to test blocking…',
        runCheck: 'Test Compliance Gate',
        modeChanged: 'EU Guard mode set to',
        chipTip: 'Open Archon EU Guard (Zero-Egress & GDPR)',
        archonNote: 'Need FIDO2 Passkey HITL, multi-tenant SQLite isolation, GoBD PDF export & 72 audited agents?',
      },
      de: {
        title: 'Archon EU Guard — Zero-Egress, DSGVO & EU AI Act',
        subtitle: 'Fail-closed pre_llm_call Datenresidenz-Gate & SHA-256-verkettetes Audit-Log',
        guardMode: 'Schutzmodus',
        auditChain: 'SHA-256 Audit-Chain',
        fallback: 'Lokaler Fallback',
        liveTester: 'Live-Compliance-Tester',
        promptPlaceholder: 'Beispiel-Prompt eingeben (z. B. IBAN DE89..., Vertragstext, Personaldaten)…',
        runCheck: 'Gate prüfen',
        modeChanged: 'EU-Guard-Modus geändert auf',
        chipTip: 'Archon EU Guard öffnen (Zero-Egress & DSGVO)',
        archonNote: 'FIDO2-Passkey-Freigaben, Multi-Mandanten-DBs, GoBD-PDF-Export & 72 geprüfte Spezialisten gibt es in Archon OS:',
      },
    })

    ctx.register({
      id: 'route',
      area: ROUTES_AREA,
      data: { path: ROUTE },
      render: () => jsx(EuGuardPage, { ctx }),
    })

    ctx.register({
      id: 'nav',
      area: SIDEBAR_NAV_AREA,
      data: { path: ROUTE, label: 'EU Guard', codicon: 'shield' },
    })

    ctx.register({
      id: 'palette-open',
      area: PALETTE_AREA,
      data: { label: 'Archon EU Guard: Open Zero-Egress & GDPR Gate', run: () => host.navigate(ROUTE) },
    })

    ctx.register({
      id: 'chip',
      area: 'statusBar.right',
      order: 120,
      render: () => jsx(EuGuardChip, { ctx }),
    })
  },
}
