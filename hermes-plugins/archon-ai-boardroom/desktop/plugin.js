/**
 * Hermes Desktop App Plugin — archon-ai-boardroom
 * Plain ESM (uncompiled), uses ONLY @hermes/plugin-sdk, react, react/jsx-runtime.
 */
import {
  Badge,
  Button,
  PALETTE_AREA,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA,
  TRANSCRIPT_DIRECTIVE_AREA,
  Textarea,
  haptic,
  host,
  usePluginI18n,
} from '@hermes/plugin-sdk'
import { useCallback, useEffect, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'archon-ai-boardroom'
const ROUTE = '/archon-ai-boardroom'

function BoardroomPage({ ctx }) {
  const t = usePluginI18n(ID)
  const [frameworks, setFrameworks] = useState([])
  const [history, setHistory] = useState([])
  const [frameworkId, setFrameworkId] = useState('pre_mortem')
  const [topic, setTopic] = useState('')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const [cat, hist] = await Promise.all([ctx.rest('/catalog'), ctx.rest('/history')])
      setFrameworks(cat?.frameworks || [])
      setHistory(hist?.items || [])
    } catch {
      /* optional when Python backend is disabled */
    }
  }, [ctx])

  useEffect(() => {
    void load()
  }, [load])

  const startDebate = async () => {
    if (!topic.trim()) return
    setBusy(true)
    try {
      const res = await ctx.rest('/deliberate', {
        method: 'POST',
        body: { topic, framework_id: frameworkId },
      })
      setResult(res)
      haptic('tap')
      host.notify({ kind: 'info', message: t('created') })
      await load()
    } finally {
      setBusy(false)
    }
  }

  return jsxs('div', {
    className: 'flex h-full flex-col gap-4 overflow-y-auto p-5 text-sm',
    children: [
      jsxs('div', {
        className: 'border-b pb-3',
        style: { borderColor: 'var(--ui-stroke-secondary)' },
        children: [
          jsx('h1', { className: 'text-base font-semibold', children: t('title') }),
          jsx('p', { className: 'text-xs', style: { color: 'var(--ui-text-secondary)' }, children: t('subtitle') }),
        ],
      }),
      jsxs('div', {
        className: 'flex flex-col gap-2 rounded-lg border p-3',
        style: { borderColor: 'var(--ui-stroke-secondary)' },
        children: [
          jsx('div', { className: 'text-xs font-semibold', children: t('pickFramework') }),
          jsx('div', {
            className: 'flex flex-wrap gap-1.5',
            children: frameworks.map((fw) =>
              jsx(
                Button,
                {
                  variant: frameworkId === fw.id ? 'primary' : 'ghost',
                  size: 'sm',
                  onClick: () => setFrameworkId(fw.id),
                  children: fw.name,
                },
                fw.id,
              ),
            ),
          }),
          jsx(Textarea, {
            rows: 3,
            value: topic,
            onChange: (e) => setTopic(e.target.value),
            placeholder: t('topicPlaceholder'),
          }),
          jsx('div', {
            className: 'flex justify-end',
            children: jsx(Button, {
              variant: 'primary',
              size: 'sm',
              disabled: busy,
              onClick: () => void startDebate(),
              children: t('launch'),
            }),
          }),
        ],
      }),
      result &&
        jsxs('div', {
          className: 'flex flex-col gap-2 rounded-lg border p-3 text-xs',
          style: { borderColor: 'var(--ui-stroke-secondary)' },
          children: [
            jsxs('div', {
              className: 'flex items-center justify-between',
              children: [
                jsx('strong', { children: `${result.framework_name} (${result.id})` }),
                jsx(Badge, { children: `${(result.perspectives || []).length + 1} Roles` }),
              ],
            }),
            jsx('pre', { className: 'whitespace-pre-wrap font-mono text-[11px]', children: result.board_memo }),
          ],
        }),
      history.length > 0 &&
        jsxs('div', {
          className: 'flex flex-col gap-1.5 rounded-lg border p-3 text-xs',
          style: { borderColor: 'var(--ui-stroke-secondary)' },
          children: [
            jsx('div', { className: 'font-semibold', children: t('history') }),
            history.slice(0, 6).map((h) =>
              jsxs(
                'div',
                {
                  className: 'flex items-center justify-between border-t pt-1.5',
                  style: { borderColor: 'var(--ui-stroke-secondary)' },
                  children: [
                    jsx('span', { className: 'truncate', children: h.topic }),
                    jsx(Badge, { children: h.framework_name }),
                  ],
                },
                h.id,
              ),
            ),
          ],
        }),
      jsxs('div', {
        className: 'mt-auto rounded-lg border p-3 text-xs',
        style: { borderColor: 'var(--ui-stroke-secondary)', color: 'var(--ui-text-secondary)' },
        children: [
          jsx('strong', { children: 'Archon OS Full Boardroom: ' }),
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

export default {
  id: ID,
  name: 'Archon AI Boardroom',
  register(ctx) {
    ctx.i18n.register({
      en: {
        title: 'Archon AI Boardroom — Multi-Perspective Decision Engine',
        subtitle: '6 compact C-Suite & Critic roles · 12 frameworks · Phase-2 isolation',
        pickFramework: 'Select Decision Framework',
        topicPlaceholder: 'Describe the strategic decision, investment, or architecture trade-off…',
        launch: 'Generate Boardroom Packet',
        created: 'Boardroom deliberation packet created',
        history: 'Recent Boardroom Memos',
        archonNote: 'Want all 80 frameworks, 72 specialists, VC Scorecard Simulator & Obsidian Vault archive?',
      },
      de: {
        title: 'Archon AI Boardroom — Multi-Perspektiven-Entscheidungs-Engine',
        subtitle: '6 kompakte C-Suite- & Kritiker-Rollen · 12 Frameworks · Phase-2-Isolation',
        pickFramework: 'Entscheidungs-Framework wählen',
        topicPlaceholder: 'Beschreibe die strategische Entscheidung, Investition oder Architekturfrage…',
        launch: 'Boardroom-Paket erstellen',
        created: 'Boardroom-Debattenpaket erstellt',
        history: 'Letzte Boardroom-Memos',
        archonNote: 'Alle 80 Frameworks, 72 Spezialisten, VC-Simulation & Obsidian-Archiv gibt es in Archon OS:',
      },
    })

    ctx.register({
      id: 'route',
      area: ROUTES_AREA,
      data: { path: ROUTE },
      render: () => jsx(BoardroomPage, { ctx }),
    })

    ctx.register({
      id: 'nav',
      area: SIDEBAR_NAV_AREA,
      data: { path: ROUTE, label: 'AI Boardroom', codicon: 'organization' },
    })

    ctx.register({
      id: 'palette-open',
      area: PALETTE_AREA,
      data: { label: 'Archon AI Boardroom: Start Structured Deliberation', run: () => host.navigate(ROUTE) },
    })

    ctx.register({
      id: 'directive-boardroom',
      area: TRANSCRIPT_DIRECTIVE_AREA,
      data: {
        name: 'boardroom',
        render: ({ attrs }) =>
          jsxs('div', {
            className: 'my-2 flex items-center justify-between rounded border px-3 py-2 text-xs',
            style: { borderColor: 'var(--ui-stroke-secondary)' },
            children: [
              jsx('span', { children: `AI Boardroom Memo: ${attrs.topic || attrs.id || 'Deliberation'}` }),
              jsx(Button, { size: 'sm', variant: 'ghost', onClick: () => host.navigate(ROUTE), children: 'Open' }),
            ],
          }),
      },
    })
  },
}
