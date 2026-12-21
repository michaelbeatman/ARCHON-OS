/**
 * Hermes Desktop App Plugin — archon-free-tier-radar ($0 & Local Model Finder)
 * Plain ESM (uncompiled), uses ONLY @hermes/plugin-sdk, react, react/jsx-runtime.
 */
import {
  Badge,
  Button,
  PALETTE_AREA,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA,
  Tip,
  cn,
  haptic,
  host,
  usePluginI18n,
} from '@hermes/plugin-sdk'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'archon-free-tier-radar'
const ROUTE = '/archon-free-tier-radar'

function FreeTierRadarPage({ ctx }) {
  const t = usePluginI18n(ID)
  const [models, setModels] = useState([])
  const [filter, setFilter] = useState('all')
  const [loading, setLoading] = useState(false)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const res = await ctx.rest('/models?remote=true')
      setModels(res?.models || [])
    } catch {
      /* backend optional */
    } finally {
      setLoading(false)
    }
  }, [ctx])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const filtered = useMemo(() => {
    if (filter === 'all') return models
    if (filter === 'local') return models.filter((m) => m.local_gdpr)
    return models.filter((m) => (m.tags || []).includes(filter))
  }, [models, filter])

  const copyCmd = async (cmd) => {
    await ctx.os.writeClipboard(cmd)
    haptic('tap')
    host.notify({ kind: 'info', message: t('copied') })
  }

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
          jsx(Button, { size: 'sm', variant: 'primary', disabled: loading, onClick: () => void refresh(), children: t('scan') }),
        ],
      }),
      jsx('div', {
        className: 'flex flex-wrap gap-1.5',
        children: [
          ['all', t('all')],
          ['local', 'Local / Ollama'],
          ['coding', 'Coding'],
          ['reasoning', 'Reasoning'],
          ['long-context', '100k+ Context'],
        ].map(([key, label]) =>
          jsx(
            Button,
            {
              size: 'sm',
              variant: filter === key ? 'primary' : 'ghost',
              onClick: () => setFilter(key),
              children: label,
            },
            key,
          ),
        ),
      }),
      jsx('div', {
        className: 'flex flex-col gap-2',
        children: filtered.map((m) =>
          jsxs(
            'div',
            {
              className: 'flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs',
              style: { borderColor: 'var(--ui-stroke-secondary)' },
              children: [
                jsxs('div', {
                  className: 'flex flex-col gap-1',
                  children: [
                    jsxs('div', {
                      className: 'flex items-center gap-2',
                      children: [
                        jsx('strong', { children: m.name }),
                        jsx(Badge, { children: m.provider }),
                        m.local_gdpr && jsx(Badge, { children: 'GDPR Local' }),
                      ],
                    }),
                    jsx('span', {
                      className: 'font-mono text-[10px]',
                      style: { color: 'var(--ui-text-secondary)' },
                      children: `${m.id} · ${Math.round((m.context_length || 0) / 1000)}k ctx · $0.00`,
                    }),
                  ],
                }),
                jsx(Button, {
                  size: 'sm',
                  variant: 'ghost',
                  onClick: () => void copyCmd(m.hermes_cmd),
                  children: t('copyCmd'),
                }),
              ],
            },
            `${m.provider}:${m.id}`,
          ),
        ),
      }),
      jsxs('div', {
        className: 'mt-auto rounded-lg border p-3 text-xs',
        style: { borderColor: 'var(--ui-stroke-secondary)', color: 'var(--ui-text-secondary)' },
        children: [
          jsx('strong', { children: 'Archon OS + OmniRoute: ' }),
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

function FreeTierChip() {
  const t = usePluginI18n(ID)
  return jsx(Tip, {
    label: t('chipTip'),
    children: jsx('button', {
      type: 'button',
      className: cn(
        'inline-flex h-full items-center gap-1 px-1.5 text-[0.6875rem] transition-colors',
        'text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground',
      ),
      onClick: () => {
        haptic('tap')
        host.navigate(ROUTE)
      },
      children: '$0 Radar',
    }),
  })
}

export default {
  id: ID,
  name: 'Archon Free-Tier Radar',
  register(ctx) {
    ctx.i18n.register({
      en: {
        title: 'Archon Free-Tier Radar — $0 & Local LLM Finder',
        subtitle: 'Live OpenRouter :free & local Ollama models with 1-click Hermes switch commands',
        scan: 'Refresh Scan',
        all: 'All ($0)',
        copyCmd: 'Copy Switch Cmd',
        copied: 'Hermes switch command copied to clipboard',
        chipTip: 'Open Archon Free-Tier Radar ($0 models)',
        archonNote: 'Want automatic free-tier failover, atomic BudgetBank & Zero-Egress routing?',
      },
      de: {
        title: 'Archon Free-Tier Radar — 0-€- & Lokal-Modell-Finder',
        subtitle: 'Live OpenRouter :free & lokale Ollama-Modelle mit 1-Klick-Hermes-Befehl',
        scan: 'Neu scannen',
        all: 'Alle (0 €)',
        copyCmd: 'Befehl kopieren',
        copied: 'Hermes-Wechselbefehl in die Zwischenablage kopiert',
        chipTip: 'Archon Free-Tier Radar öffnen (0-€-Modelle)',
        archonNote: 'Automatisches Free-Tier-Failover, atomare BudgetBank & Zero-Egress-Routing gibt es in Archon OS:',
      },
    })

    ctx.register({
      id: 'route',
      area: ROUTES_AREA,
      data: { path: ROUTE },
      render: () => jsx(FreeTierRadarPage, { ctx }),
    })

    ctx.register({
      id: 'nav',
      area: SIDEBAR_NAV_AREA,
      data: { path: ROUTE, label: '$0 Radar', codicon: 'sparkle' },
    })

    ctx.register({
      id: 'palette-open',
      area: PALETTE_AREA,
      data: { label: 'Archon Free-Tier Radar: Find $0 / Local Models', run: () => host.navigate(ROUTE) },
    })

    ctx.register({
      id: 'chip',
      area: 'statusBar.right',
      order: 125,
      render: () => jsx(FreeTierChip, {}),
    })
  },
}
