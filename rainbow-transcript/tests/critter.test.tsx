import { expect, test } from 'claude-code/testing'

import { glide, lift } from '../hooks/critter'

const BASE = { plugin: 'rainbow-transcript', surface: 'terminal', viewport: { columns: 100, rows: 40 } } as const

async function spinner($: any, mode: string, columns = 100) {
  return $.ui.mount({
    ...BASE,
    viewport: { columns, rows: 40 },
    component: 'Spinner',
    requestId: 'spin_' + mode + columns,
    props: { word: 'Sauteing', message: null, suffix: '…', mode },
  })
}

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

for (const [mode, prop] of [
  ['thinking', /[∘○·°◦◯•⋅]/],
  ['responding', /[a-z{}<>\/#;=()*]/],
  ['tool-use', /[✦✧✶✷+⋆*˙]/],
  ['tool-input', /[✦✧✶✷+⋆*˙]/],
  ['requesting', /[━─╌┄]/],
] as const) {
  test(`the critter acts out ${mode}`, async ($, on) => {
    on('clock.now', () => ({ value: 5000 }) as never)
    // a few seconds into the turn, out from the edge, so its trail shows
    const ui = await spinnerAt($, on, { word: 'Sauteing', message: null, suffix: '…', mode }, 100, 24)
    const all = (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join('')
    const drawnJson = JSON.stringify(await ui.drawn())
    expect(drawnJson).toContain('backgroundColor')
    expect(all).toContain('▄▄')
    expect(all.replace('Sauteing… (0s · esc to interrupt)', '')).toMatch(prop)
    expect(all).toContain('Sauteing…')
    await ui.unmount()
  })
}

test('a narrow terminal drops the critter', async ($, on) => {
  on('clock.now', () => ({ value: 5000 }) as never)
  const ui = await spinner($, 'thinking', 50)
  const all = (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join('')
  expect(JSON.stringify(await ui.drawn())).not.toContain('▄▄')
  expect(all).toContain('Sauteing…')
  await ui.unmount()
})

test('a running tool gets a rainbow comet; a finished one does not', async ($, on) => {
  on('clock.now', () => ({ value: 5000 }) as never)
  for (const isRunning of [true, false]) {
    const ui: any = await $.ui.mount({
      ...BASE,
      component: 'ToolUse',
      requestId: 'tool_' + isRunning,
      props: { tool: 'Bash', input: { command: 'sleep 5' }, isRunning, isErrored: false, isInterrupted: false },
    } as never)
    const all = (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join('')
    expect(all.includes('━━━')).toBe(isRunning)
    await ui.unmount()
  }
})

test('the end-of-turn line cheers in rainbow', async $ => {
  const ui = await $.ui.mount({
    ...BASE,
    component: 'TurnDuration',
    requestId: 'turn_1',
    props: { word: 'Baked', durationMs: 64000 },
  })
  const all = (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join('')
  expect(all).toContain('^‿^')
  expect(all).toContain('Baked for 1m 4s')
  await ui.unmount()
})

test('the expanded transcript keeps the engine line', async $ => {
  const ui = await $.ui.mount({
    ...BASE,
    component: 'TurnDuration',
    requestId: 'turn_2',
    props: { word: 'Baked', durationMs: 3000, isExpanded: true },
  })
  const all = (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join('')
  expect(all).not.toContain('^‿^')
  await ui.unmount()
})

test('the ghost glides over a shadow in a fixed-size stage', async ($, on) => {
  on('clock.now', () => ({ value: 5000 }) as never)
  const ui: any = await spinner($, 'thinking')
  const drawn = JSON.stringify(await ui.drawn())
  expect(drawn).toContain('"height":9')
  expect(drawn).toContain('#2a1846') // face pixels
  expect(drawn).toContain('▁▁▁')
  await ui.unmount()
})

test('the glide goes right, hovers, turns, and comes back left', () => {
  const steps = Array.from({ length: 30 }, (_, i) => glide(i, 12))
  expect(steps[0]).toEqual({ x: 0, right: true })
  expect(steps[3 + 6]).toEqual({ x: 6, right: true })
  expect(steps[3 + 12]).toEqual({ x: 12, right: false })
  expect(steps[3 + 12 + 3 + 6]).toEqual({ x: 6, right: false })
  // never leaves its track, and moves at most one column a step
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1]!, b = steps[i]!
    expect(b.x).toBeGreaterThanOrEqual(0)
    expect(b.x).toBeLessThanOrEqual(12)
    expect(Math.abs(b.x - a.x)).toBeLessThanOrEqual(1)
  }
  expect(glide(5, 0)).toEqual({ x: 0, right: true })
})

test('every stage row has the same width, so the spinner text holds still', async ($, on) => {
  on('clock.now', () => ({ value: 5000 }) as never)
  const ui: any = await spinner($, 'requesting', 120)
  const drawn: any = await ui.drawn()
  const stage = drawn.children[0]
  const widths = stage.children.map((row: any) => {
    const flat = (n: any): string => (typeof n === 'string' ? n : (n.children ?? []).map(flat).join(''))
    return [...flat(row)].length
  })
  expect(new Set(widths).size).toBe(1)
  await ui.unmount()
})

test('the inside of the ghost is background-filled, not block glyphs', async ($, on) => {
  on('clock.now', () => ({ value: 5000 }) as never)
  const ui: any = await spinner($, 'thinking', 120)
  expect(JSON.stringify(await ui.drawn())).not.toContain('█')
  await ui.unmount()
})

test('a wide terminal gives a long glide', async ($, on) => {
  on('clock.now', () => ({ value: 5000 }) as never)
  const narrow: any = await spinner($, 'thinking', 100)
  const wide: any = await spinner($, 'thinking', 160)
  const width = async (ui: any) => {
    const d: any = await ui.drawn()
    const flat = (n: any): string => (typeof n === 'string' ? n : (n.children ?? []).map(flat).join(''))
    return [...flat(d.children[0].children[0])].length
  }
  // every extra column of terminal is an extra column of glide
  expect((await width(wide)) - (await width(narrow))).toBe(60)
  await narrow.unmount()
  await wide.unmount()
})

test('gliding right, nothing trails out in front of it', async ($, on) => {
  on('clock.now', () => ({ value: 5000 }) as never)
  const ui: any = await spinner($, 'tool-use', 120) // first frame: at the left end, facing right
  const d: any = await ui.drawn()
  const stage = d.children[0]
  let sparksLeft = 0
  let sparksRight = 0
  for (const row of stage.children.slice(0, -1)) {
    let col = 0
    let firstPixel = -1
    let lastPixel = -1
    const sparks: number[] = []
    for (const n of row.children ?? []) {
      const text = typeof n === 'string' ? n : (n.children ?? []).join('')
      const isPixel = typeof n !== 'string' && (n.props?.backgroundColor || /[▀▄]/.test(text))
      for (const ch of [...text]) {
        if (isPixel) {
          if (firstPixel < 0) firstPixel = col
          lastPixel = col
        } else if (ch !== ' ') sparks.push(col)
        col += 1
      }
    }
    for (const c of sparks) {
      if (firstPixel >= 0 && c < firstPixel) sparksLeft += 1
      if (lastPixel >= 0 && c > lastPixel) sparksRight += 1
    }
  }
  void sparksLeft // at the very start it sits at the left edge, its trail cut there
  expect(sparksRight).toBe(0)
  await ui.unmount()
})

test('it floats up and down in a slow wave as it glides', () => {
  const heights = Array.from({ length: 16 }, (_, i) => lift(i))
  expect(Math.min(...heights)).toBe(0)
  expect(Math.max(...heights)).toBe(4)
  for (let i = 1; i < heights.length; i++) {
    expect(Math.abs(heights[i]! - heights[i - 1]!)).toBeLessThanOrEqual(1) // half a row at a time
  }
})

test('the words sit at the right edge, the ghost’s glide reaching them', async ($, on) => {
  on('clock.now', () => ({ value: 5000 }) as never)
  const ui: any = await spinner($, 'thinking', 120)
  const d: any = await ui.drawn()
  const flat = (n: any): string => (typeof n === 'string' ? n : (n.children ?? []).map(flat).join(''))
  const stageW = [...flat(d.children[0].children[0])].length
  const slot = d.children[1].props.width
  expect(stageW + slot).toBe(120 - 2) // stage and words fill the line
  expect(d.children[1].children[0].props.justifyContent).toBe('flex-end')
  await ui.unmount()
})

test('each turn the ghost starts at the far left edge', async ($, on) => {
  on('clock.now', () => ({ value: 5000 }) as never)
  const ui: any = await spinner($, 'responding', 140)
  const d: any = await ui.drawn()
  const stage = d.children[0]
  let leftmost = Infinity
  for (const row of stage.children.slice(0, -1)) {
    let col = 0
    for (const n of row.children ?? []) {
      const text = typeof n === 'string' ? n : (n.children ?? []).join('')
      const isPixel = typeof n !== 'string' && (n.props?.backgroundColor || /[▀▄]/.test(text))
      if (isPixel) leftmost = Math.min(leftmost, col)
      col += [...text].length
    }
  }
  expect(leftmost).toBe(0)
  await ui.unmount()
})

test('the trail is long and varied', async ($, on) => {
  on('clock.now', () => ({ value: 5000 }) as never)
  const ui: any = await spinnerAt($, on, { word: 'Sauteing', message: null, suffix: '…', mode: 'tool-use' }, 140, 40)
  const d: any = await ui.drawn()
  const flat = (n: any): string => (typeof n === 'string' ? n : (n.children ?? []).map(flat).join(''))
  const rows = d.children[0].children.map(flat).join('\n')
  const sparks = rows.match(/[✦✧✶✷+⋆*˙]/g) ?? []
  expect(new Set(sparks).size).toBeGreaterThanOrEqual(4) // a mix, not one glyph
  // the furthest spark is well over 11 columns behind the ghost
  let reach = 0
  for (const line of rows.split('\n')) {
    const body = line.search(/[▀▄]|\S(?=[▀▄])/)
    const chars = [...line]
    chars.forEach((ch, i) => {
      if (/[✦✧✶✷+⋆*˙]/.test(ch) && body > i) reach = Math.max(reach, body - i)
    })
  }
  expect(reach).toBeGreaterThan(11)
  await ui.unmount()
})
