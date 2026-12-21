/**
 * Hermes Desktop App Plugin — archon-nexus-bridge (ARCX v1.1 & ARCHON-NEXUS)
 * Plain ESM (uncompiled), uses ONLY @hermes/plugin-sdk, react, react/jsx-runtime.
 */
import {
  Badge,
  Button,
  Input,
  PALETTE_AREA,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA,
  haptic,
  host,
  usePluginI18n,
} from '@hermes/plugin-sdk'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'archon-nexus-bridge'
const ROUTE = '/archon-nexus-bridge'

function NexusBridgePage({ ctx }) {
  const t = usePluginI18n(ID)
  const [items, setItems] = useState([])
  const [query, setQuery] = useState('')
  const [busyId, setBusyId] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await ctx.rest('/catalog')
      setItems(res?.extensions || [])
    } catch {
      /* offline or Python backend disabled */
    }
  }, [ctx])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter((e) =>
      `${e.id} ${e.name} ${e.description} ${e.category} ${e.adapter_type}`.toLowerCase().includes(q),
    )
  }, [items, query])

  const install = async (extId) => {
    setBusyId(extId)
    try {
      await ctx.rest('/install', { method: 'POST', body: { extension_id: extId } })
      haptic('tap')
      host.notify({ kind: 'info', message: `${t('installedMsg')}: ${extId}` })
      await load()
    } finally {
      setBusyId('')
    }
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
          jsx(Button, { size: 'sm', variant: 'ghost', onClick: () => void load(), children: t('refresh') }),
        ],
      }),
      jsx(Input, {
        value: query,
        onChange: (e) => setQuery(e.target.value),
        placeholder: t('searchPlaceholder'),
      }),
      jsx('div', {
        className: 'grid grid-cols-1 gap-2.5 md:grid-cols-2',
        children: filtered.map((ext) =>
          jsxs(
            'div',
            {
              className: 'flex flex-col justify-between gap-2 rounded-lg border p-3 text-xs',
              style: { borderColor: 'var(--ui-stroke-secondary)' },
              children: [
                jsxs('div', {
                  className: 'flex flex-col gap-1',
                  children: [
                    jsxs('div', {
                      className: 'flex items-center justify-between gap-2',
                      children: [
                        jsx('strong', { children: ext.name }),
                        jsx(Badge, { children: ext.adapter_type }),
                      ],
                    }),
                    jsx('p', { style: { color: 'var(--ui-text-secondary)' }, children: ext.description }),
                  ],
                }),
                jsxs('div', {
                  className: 'flex items-center justify-between border-t pt-2',
                  style: { borderColor: 'var(--ui-stroke-secondary)' },
                  children: [
                    jsx('span', { className: 'font-mono text-[10px]', children: `SHA: ${(ext.sha256 || '').slice(0, 12)}…` }),
                    ext.installed
                      ? jsx(Badge, { children: t('installedBadge') })
                      : jsx(Button, {
                          size: 'sm',
                          variant: 'primary',
                          disabled: busyId === ext.id,
                          onClick: () => void install(ext.id),
                          children: t('install'),
                        }),
                  ],
                }),
              ],
            },
            ext.id,
          ),
        ),
      }),
      jsxs('div', {
        className: 'mt-auto rounded-lg border p-3 text-xs',
        style: { borderColor: 'var(--ui-stroke-secondary)', color: 'var(--ui-text-secondary)' },
        children: [
          jsx('strong', { children: 'ARCHON-NEXUS & Archon OS: ' }),
          t('archonNote'),
          ' ',
          jsx('button', {
            type: 'button',
            className: 'underline',
            style: { color: 'var(--ui-accent)' },
            onClick: () => void ctx.os.openExternal('https://github.com/michaelbeatman/archon-nexus'),
            children: 'github.com/michaelbeatman/archon-nexus',
          }),
        ],
      }),
    ],
  })
}

export default {
  id: ID,
  name: 'Archon NEXUS Bridge',
  register(ctx) {
    ctx.i18n.register({
      en: {
        title: 'ARCHON-NEXUS Bridge (ARCX v1.1)',
        subtitle: 'Install & invoke verified ERP, OCR, Media, MQTT & ROS 2 extensions directly as Hermes tools',
        refresh: 'Sync Registry',
        searchPlaceholder: 'Search ARCHON-NEXUS (Odoo, Lexoffice, OCR, ROS 2, MQTT, Media…)',
        install: 'Install',
        installedBadge: 'Installed',
        installedMsg: 'Installed ARCX extension',
        archonNote: 'Want visual DAG workflows, Cron schedules & FIDO2 Passkey gates? Upgrade to Archon OS or contribute to:',
      },
      de: {
        title: 'ARCHON-NEXUS Bridge (ARCX v1.1)',
        subtitle: 'SHA-256-geprüfte ERP-, OCR-, Media-, MQTT- & ROS-2-Extensions direkt als Hermes-Tools nutzen',
        refresh: 'Katalog laden',
        searchPlaceholder: 'ARCHON-NEXUS durchsuchen (Odoo, Lexoffice, OCR, ROS 2, MQTT, Media…)',
        install: 'Installieren',
        installedBadge: 'Installiert',
        installedMsg: 'ARCX-Extension installiert',
        archonNote: 'Visuelle Multi-Agent-Workflows, Zeitpläne & FIDO2-Passkey-Gates gibt es in Archon OS:',
      },
    })

    ctx.register({
      id: 'route',
      area: ROUTES_AREA,
      data: { path: ROUTE },
      render: () => jsx(NexusBridgePage, { ctx }),
    })

    ctx.register({
      id: 'nav',
      area: SIDEBAR_NAV_AREA,
      data: { path: ROUTE, label: 'ARCHON-NEXUS', codicon: 'extensions' },
    })

    ctx.register({
      id: 'palette-open',
      area: PALETTE_AREA,
      data: { label: 'ARCHON-NEXUS: Browse ARCX v1.1 Extensions', run: () => host.navigate(ROUTE) },
    })
  },
}
