import { expect, test } from 'claude-code/testing'

import { freshSignals } from '../hooks/signals'
import type { Signals } from '../hooks/signals'
import { clock, levelColor, shortPath } from '../hooks/statusline'

const BASE = { plugin: 'rainbow-transcript', surface: 'terminal', viewport: { columns: 140, rows: 40 } } as const
const LINE = { text: null, isManaged: false, isWorking: false, maxRows: 3, columns: 140 }

function answer(on: any, sig: Partial<Signals>): void {
  on('state.get', ((_: unknown, e: any, next: any) =>
    String(e?.key ?? '') === 'signals' ? { value: { value: { ...freshSignals(), ...sig }, version: 1 } } : next(e)) as never)
  on('clock.now', () => ({ value: 1000 }) as never)
  on('session.cwd', () => ({ value: '/home/pat/projects/app' }) as never)
  on('session.model', () => ({ value: 'Opus 5.5' }) as never)
  on('session.repo', () => ({ value: null }) as never)
  on('env.get', ((_: unknown, e: any) => ({ value: e?.name === 'HOME' ? '/home/pat' : undefined })) as never)
}

test('levels: calm, amber, red, then a flash', () => {
  expect(levelColor(null, 0)).toBe(null)
  expect(levelColor(59, 0)).toBe(null)
  expect(levelColor(70, 0)).toBe('#ffb000')
  expect(levelColor(87, 0)).toBe('#ff3860')
  expect(levelColor(95, 0)).not.toBe(levelColor(95, 1000))
})

test('paths and the clock', () => {
  expect(shortPath('/home/pat/x', '/home/pat')).toBe('~/x')
  expect(shortPath('/home/pat', '/home/pat')).toBe('~')
  expect(shortPath('/srv/x', '/home/pat')).toBe('/srv/x')
  expect(clock(new Date(2026, 0, 1, 0, 5).getTime())).toBe('12:05 AM')
  expect(clock(new Date(2026, 0, 1, 13, 30).getTime())).toBe('1:30 PM')
})

test('with no command of its own, the status line is a rainbow of the session', async ($, on) => {
  answer(on, { ctx: 42, quota: 30, usd: 3.5 })
  const ui = await $.ui.mount({ ...BASE, component: 'StatusLine', requestId: 'sl', props: LINE })
  const texts = await ui.findAll({ type: 'Text' })
  const all = texts.map(t => t.text).join('')
  for (const s of ['~/projects/app', 'Opus 5.5', 'ctx 42%', 'quota 30%', '$3.50']) expect(all).toContain(s)
  const letters = texts.filter(t => t.text.length === 1 && /[a-z]/i.test(t.text))
  expect(new Set(letters.map(t => t.props.color)).size).toBeGreaterThan(8)
  await ui.unmount()
})

test('a full context turns into a warning block', async ($, on) => {
  answer(on, { ctx: 87 })
  const ui = await $.ui.mount({ ...BASE, component: 'StatusLine', requestId: 'sl2', props: LINE })
  const block = (await ui.findAll({ type: 'Text' })).find(t => t.text.includes('ctx 87%') && t.props.backgroundColor)
  expect(block?.props.backgroundColor).toBe('#ff3860')
  await ui.unmount()
})

test("the person's own status line command wins", async ($, on) => {
  answer(on, { ctx: 42 })
  const ui = await $.ui.mount({ ...BASE, component: 'StatusLine', requestId: 'sl3', props: { ...LINE, text: 'mine' } })
  const all = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('')
  expect(all).not.toContain('ctx 42%')
  await ui.unmount()
})
