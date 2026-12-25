import { expect, test } from 'claude-code/testing'
import { freshSignals, lookAt, noteMode, observe } from '../hooks/signals'
import type { Signals } from '../types'
function seedTicks(on: any): (n: number) => void {
  let tickNow = 0
  on('state.get', ((_: unknown, e: any, next: any) =>
    String(e?.key ?? '') === 'tick' ? { value: { value: tickNow, version: 1 } } : next(e)) as never)
  return n => {
    tickNow = n
  }
}
async function spinnerAt($: any, on: any, props: any, columns: number, into: number, seeded?: (n: number) => void) {
  const setTick = seeded ?? seedTicks(on)
  setTick(0)
  const mount = (id: string) =>
    $.ui.mount({
      plugin: 'rainbow-transcript',
      surface: 'terminal',
      viewport: { columns, rows: 40 },
      component: 'Spinner',
      requestId: id,
      props,
    })
  const first = await mount('spin_start')
  await first.unmount()
  setTick(into)
  return mount('spin_into')
}
const BASE = { plugin: 'rainbow-transcript', surface: 'terminal', viewport: { columns: 120, rows: 40 } } as const
const BAND_PROPS = {
  hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 12, bodyColumns: 110,
  scroll: { top: 0, bodyRows: 12 }, view: {},
}
/** Seeds the mod's state: these signals, and the animation tick (returned setter). */
function seed(on: any, sig: Partial<Signals>): (n: number) => void {
  let tickNow = 0
  on('state.get', ((_: unknown, e: any, next: any) => {
    const key = String(e?.key ?? '')
    if (key === 'tick') return { value: { value: tickNow, version: 1 } }
    if (key === 'signals') return { value: { value: { ...freshSignals(), ...sig }, version: 1 } }
    return next(e)
  }) as never)
  return n => {
    tickNow = n
  }
}
const flat = (n: any): string => (typeof n === 'string' ? n : (n.children ?? []).map(flat).join(''))
const SPIN = { word: 'Sauteing', message: null, suffix: '…', mode: 'responding' }

test('context thresholds: sluggish at 60, worried at 85, alarmed at 90', () => {
  const s = freshSignals()
  observe(s, { context: { percent: 59 } }, 0)
  expect(lookAt(s, 0).sluggish).toBe(false)
  observe(s, { context: { percent: 61 } }, 0)
  expect(lookAt(s, 0).sluggish).toBe(true)
  expect(lookAt(s, 0).worried).toBe(false)
  observe(s, { context: { tokens: 87, window: 100 } }, 0)
  expect(lookAt(s, 0).worried).toBe(true)
  expect(lookAt(s, 0).critical).toBe(false)
  observe(s, { context: { percent: 91 } }, 0)
  expect(lookAt(s, 0).critical).toBe(true)
  expect(lookAt(s, 0).flashOn).not.toBe(lookAt(s, 1000).flashOn)
})

test('quota: tired at 85, refreshed when a window resets', () => {
  const s = freshSignals()
  observe(s, { rateLimits: [{ kind: 'five_hour', percentUsed: 88 }, { kind: 'seven_day', percentUsed: 40 }] }, 0)
  expect(lookAt(s, 0).tired).toBe(true)
  observe(s, { rateLimits: [{ kind: 'five_hour', percentUsed: 2 }, { kind: 'seven_day', percentUsed: 40 }] }, 10000)
  const after = lookAt(s, 10500)
  expect(after.tired).toBe(false)
  expect(after.refreshed).toBe(true)
  expect(lookAt(s, 20000).refreshed).toBe(false)
})

test('cost: a coin each time it crosses $5, not before', () => {
  const s = freshSignals()
  observe(s, { cost: { usd: 1 } }, 0)
  observe(s, { cost: { usd: 4.9 } }, 100)
  expect(lookAt(s, 200).coin).toBe(null)
  observe(s, { cost: { usd: 5.2 } }, 1000)
  expect(lookAt(s, 1500).coin).toBe(500)
  expect(lookAt(s, 1500).coinUsd).toBe(5)
  expect(lookAt(s, 9000).coin).toBe(null)
})

test('prompt cache: warns in its last 30 seconds only', () => {
  const s = freshSignals()
  observe(s, { promptCache: { isWarm: true, expiresAt: 100000 } }, 0)
  expect(lookAt(s, 60000).cacheLeft).toBe(null)
  expect(lookAt(s, 80000).cacheLeft).toBe(20000)
  observe(s, { promptCache: { isWarm: false } }, 80000)
  expect(lookAt(s, 80000).cacheLeft).toBe(null)
})

test('a request hanging for 15s brings the raincloud', () => {
  const s = freshSignals()
  let since = noteMode('requesting', 0, null)
  expect(lookAt(s, 5000, since).stormy).toBe(false)
  since = noteMode('requesting', 5000, since)
  expect(since).toBe(0)
  expect(lookAt(s, 16000, since).stormy).toBe(true)
  since = noteMode('responding', 16000, since)
  expect(lookAt(s, 16001, since).stormy).toBe(false)
})

test('near-full context: the big ghost flashes and drags a chain', async ($, on) => {
  const setTick = seed(on, { ctx: 93 })
  on('clock.now', () => ({ value: 5000 }) as never)
  const ui: any = await spinnerAt($, on, SPIN, 120, 40, setTick)
  const d: any = await ui.drawn()
  const json = JSON.stringify(d)
  expect(json).toMatch(/#ff3b5c|#ffe14d/)
  expect(flat(d.children[0])).toMatch(/o-o|-o-/)
  await ui.unmount()
})

test('API trouble: a raincloud over the big ghost', async ($, on) => {
  const setTick = seed(on, { apiErrorAt: 4000 })
  on('clock.now', () => ({ value: 5000 }) as never)
  const ui: any = await spinnerAt($, on, SPIN, 120, 40, setTick)
  const json = JSON.stringify(await ui.drawn())
  expect(json).toContain('#8d92b8')
  expect(json).toContain('#7fb3ff')
  await ui.unmount()
})

test('compacting: the big ghost squishes flat', async ($, on) => {
  const setTick = seed(on, { compacting: true })
  on('clock.now', () => ({ value: 5000 }) as never)
  const ui: any = await spinnerAt($, on, SPIN, 120, 40, setTick)
  const d: any = await ui.drawn()
  const rows = d.children[0].children.slice(0, -1).map(flat)
  // the stage shrinks to the squish: four rows and the shadow, no air above
  expect(rows.length).toBe(4)
  expect(rows[0]).toMatch(/[▀▄]/)
  await ui.unmount()
})

test('each action gets a stage its own height', async ($, on) => {
  const setTick = seed(on, { ctx: 70 })
  on('clock.now', () => ({ value: 5000 }) as never)
  const ui: any = await spinnerAt($, on, SPIN, 120, 40, setTick)
  const d: any = await ui.drawn()
  // weighed down it floats half as high: one row less than the full nine
  expect(d.children[0].children.length).toBe(8)
  await ui.unmount()
})

for (const [name, sig, words] of [
  ['the cache about to cool', { cacheExpiresAt: 112000 }, /cache cools in 12s/],
  ['a background task done', { taskDoneAt: 99900 }, /background task finished/],
  ['the cost crossing $10', { coinAt: 99900, coinUsd: 10 }, /\$10 spent/],
  ['a near-full context', { ctx: 92 }, /context 92% · \/compact soon/],
  ['a tired quota', { quota: 90 }, /quota 90% used/],
  ['uncommitted work', { changes: 23 }, /23 uncommitted changes/],
  ['API trouble', { apiErrorAt: 99900 }, /API had trouble/],
  ['compacting', { compacting: true }, /compacting…/],
  ['a compaction just done', { poppedAt: 99900 }, /compacted/],
] as const) {
  test(`the napping ghost shows ${name}`, async ($, on) => {
    seed(on, sig as Partial<Signals>)
    on('clock.now', () => ({ value: 100000 }) as never)
    const ui: any = await $.ui.mount({ ...BASE, component: 'AbovePrompt', requestId: 'band-' + name, props: BAND_PROPS } as never)
    const text = (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join('')
    expect(text).toMatch(words)
    await ui.unmount()
  })
}

test('nothing to report: just napping, no words', async ($, on) => {
  seed(on, {})
  on('clock.now', () => ({ value: 100000 }) as never)
  const ui: any = await $.ui.mount({ ...BASE, component: 'AbovePrompt', requestId: 'band-calm', props: BAND_PROPS } as never)
  const text = (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join('')
  expect(text).toMatch(/[zZ]/)
  expect(text).not.toMatch(/context|quota|cache|uncommitted/)
  await ui.unmount()
})
