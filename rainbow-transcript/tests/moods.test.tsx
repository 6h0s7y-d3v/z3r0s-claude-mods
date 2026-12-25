import { expect, test } from 'claude-code/testing'

const BASE = { plugin: 'rainbow-transcript', surface: 'terminal', viewport: { columns: 120, rows: 40 } } as const
/**
 * Mounts the spinner `into` ticks after its turn began: a first drawing at
 * tick 0 starts the turn, a second one is drawn at `into`.
 */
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

const BAND_PROPS = {
  hasSurvey: false,
  isCollapsed: false,
  isWorking: false,
  maxRows: 12,
  bodyColumns: 110,
  scroll: { top: 0, bodyRows: 12 },
  view: {},
}
const textOf = async (ui: any) => (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join('')

test('a failed command frightens the ghost: it goes pale and sweats', async ($, on) => {
  on('clock.now', () => ({ value: 5000 }) as never)
  const setTick = seedTicks(on)
  const row: any = await $.ui.mount({
    ...BASE,
    component: 'ToolUse',
    requestId: 'bad_1',
    props: { tool: 'Bash', input: { command: 'false' }, isRunning: false, isErrored: true, isInterrupted: false },
  } as never)
  await row.unmount()
  const ui: any = await spinnerAt($, on, { word: 'Sauteing', message: null, suffix: '…', mode: 'responding' }, 120, 24, setTick)
  const drawn = JSON.stringify(await ui.drawn())
  expect(drawn).toContain('#dfe6ff')
  expect(await textOf(ui)).toMatch(/[',]/)
  await ui.unmount()
})

test('a permission prompt gets the ghost peeking in, and keeps the prompt', async $ => {
  const ui: any = await $.ui.mount({
    ...BASE,
    component: 'Ask',
    requestId: 'site:ask:t1',
    props: { tool: 'Bash', input: { command: 'rm x' }, tool_use_id: 't1' },
  } as never)
  const drawn = JSON.stringify(await ui.drawn())
  expect(await textOf(ui)).toContain('psst… may I?')
  expect(drawn).toContain('"type":"engine"')
  await ui.unmount()
})

test('idle: the small ghost naps above the prompt with z’s', async ($, on) => {
  on('clock.now', () => ({ value: 100000 }) as never)
  const ui: any = await $.ui.mount({ ...BASE, component: 'AbovePrompt', requestId: 'band', props: BAND_PROPS } as never)
  const all = await textOf(ui)
  expect(all).toMatch(/[zZ]/)
  expect(JSON.stringify(await ui.drawn())).not.toContain('#fbf4ff') // eyes shut
  await ui.unmount()
})

test('typing wakes it: eyes open, no z’s', async ($, on) => {
  on('clock.now', () => ({ value: 100000 }) as never)
  // the person typed a second ago
  on('state.get', ((_: unknown, e: any, next: any) =>
    String(e?.key ?? '').includes('wokeAt') ? { value: { value: 99000, version: 1 } } : next(e)) as never)
  const ui: any = await $.ui.mount({ ...BASE, component: 'AbovePrompt', requestId: 'band2', props: BAND_PROPS } as never)
  expect(await textOf(ui)).not.toMatch(/[zZ]/)
  expect(JSON.stringify(await ui.drawn())).toContain('#fbf4ff') // eye whites
  await ui.unmount()
})

test('while a turn runs the band is left to the spinner', async ($, on) => {
  on('clock.now', () => ({ value: 100000 }) as never)
  const ui: any = await $.ui.mount({
    ...BASE,
    component: 'AbovePrompt',
    requestId: 'band3',
    props: { ...BAND_PROPS, isWorking: true },
  } as never).catch((err: unknown) => ({ err }))
  if ('err' in ui) {
    expect(String(ui.err)).toContain('drew nothing')
  } else {
    expect(await textOf(ui)).not.toMatch(/[zZ]/)
    await ui.unmount()
  }
})
