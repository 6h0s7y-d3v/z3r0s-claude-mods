import type { ElementTable, RenderElement, RenderNode } from 'claude-code'

import { hueHex } from './rainbow-markdown'
import type { Look } from './signals'

// A friendly ghost in the classic dome-and-skirt style (an original pixel
// design): a round dome, straight sides, a scalloped hem that holds still,
// big eyes whose pupils look the way it glides, and a pastel body whose tint
// drifts slowly through the rainbow. It glides right and back, floating up and
// down, with a trail streaming out behind it.
//
// Drawn as pixels, two to a text row (half blocks).

type Els = ElementTable<'terminal'>
export type Act = 'thinking' | 'responding' | 'tool-use' | 'tool-input' | 'requesting'

/** Lightness of the ghost's pastel body; its hue drifts with the frame. */
const GHOST_LIGHT = 0.88
const FACE = '#2a1846'
const EYE_WHITE = '#fbf4ff'
const SHADOW = '#3a2d55'
/** A frightened ghost goes pale. */
const SCARED_BODY = '#dfe6ff'
/** The context alarm's two colors, and the raincloud's. */
const ALARM_RED = '#ff3b5c'
const ALARM_YELLOW = '#ffe14d'
const CLOUD = '#8d92b8'
const RAIN = '#7fb3ff'
const GOLD = '#ffd75f'
const CHAIN = '#b9b3cc'

/** Squished down while the conversation is compacted: shorter and wider. */
const SQUISH = [
  '.....####.....',
  '..##########..',
  '.############.',
  '##############',
  '##############',
  '##############',
  '.#.##.##.##.#.',
]
const CLOUD_SHAPE = ['..######..', '##########']

/** The body: a round dome, straight sides, and a scalloped hem. */
const SHAPE = [
  '....####....',
  '..########..',
  '.##########.',
  '.##########.',
  '############',
  '############',
  '############',
  '############',
  '############',
  '############',
  '###.####.###',
  '.#...##...#.',
]
const WIDTH = 12
const SPRITE_PX = SHAPE.length
/** Pixels the ghost rises and sinks through as it glides. */
const FLOAT_PX = 4
/** Text rows of the full stage: the float space and the ghost, then a shadow row. */
export const STAGE_ROWS = (SPRITE_PX + FLOAT_PX) / 2 + 1
/** How far the trail streams out behind the ghost. */
const PROP_W = 18
/** The longest glide, for a very wide terminal. */
export const MAX_GLIDE = 400
/**
 * Columns the stage needs besides the glide: the ghost, and one column before
 * whatever sits to its right. It starts at the far left and goes right up to
 * that; its trail is cut at either edge.
 */
export const STAGE_FIXED = WIDTH + 1
/** Steps the ghost hovers at each end before it turns and glides back. */
const DWELL = 3
/** Glide steps for one rise and fall: about 3 s. */
const WAVE = 16

type Px = 0 | 1 | 2 | 3 | 4 // empty, body, pupil, eye white, cloud

/** How its eyes look: open, glancing up, shut, or narrowed in focus. */
type Face = 'open' | 'up' | 'shut' | 'squint'
const OPEN: Face = 'open'
const UP: Face = 'up'
const SHUT: Face = 'shut'
const SQUINT: Face = 'squint'
/** The left column of each eye; each is two pixels wide. */
const EYE_COLS = [2, 8]

/** The eye pixels for a face, pupils on the side it is heading: [row, col, px]. */
function eyes(face: Face, right: boolean): Array<[number, number, Px]> {
  const out: Array<[number, number, Px]> = []
  for (const c0 of EYE_COLS) {
    const pupil = right ? c0 + 1 : c0
    if (face === 'shut') {
      out.push([4, c0, 2], [4, c0 + 1, 2])
      continue
    }
    const whites = face === 'squint' ? [4, 5] : [3, 4, 5]
    for (const r of whites) {
      out.push([r, c0, 3], [r, c0 + 1, 3])
    }
    for (const r of face === 'up' ? [3, 4] : [4, 5]) {
      out.push([r, pupil, 2])
    }
  }
  return out
}

/**
 * What streams out behind the ghost, by activity: the glyphs it sheds, how
 * thickly, and whether they twinkle. Each cell of the trail is picked from
 * these by a hash of its place in the stream, so the trail is varied and never
 * repeats a pattern, yet each piece keeps its look as it drifts away.
 */
type Trail = { glyphs: string[]; density: number; twinkle: boolean; lines?: boolean }
type Frames = { faces: Face[]; trail: Trail }

const ACTS: Record<'thinking' | 'responding' | 'tool-use' | 'requesting', Frames> = {
  // thought bubbles of every size drift off behind it while it looks up
  thinking: {
    faces: [OPEN, UP, UP, OPEN],
    trail: { glyphs: ['∘', '○', '·', '°', '◦', '◯', '•', '⋅'], density: 0.42, twinkle: false },
  },
  // the letters and symbols it is typing tumble out behind it
  responding: {
    faces: [OPEN, OPEN, OPEN, OPEN],
    trail: {
      glyphs: [...'abcdefghijklmnopqrstuvwxyz', '{', '}', '<', '>', '/', '#', ';', '=', '(', ')', '*'],
      density: 0.4,
      twinkle: false,
    },
  },
  // working a tool: throws off a twinkling spray of sparks
  'tool-use': {
    faces: [OPEN, SQUINT, SQUINT, OPEN],
    trail: { glyphs: ['✦', '✧', '·', '✶', '✷', '+', '⋆', '*', '˙'], density: 0.45, twinkle: true },
  },
  // sending the request off: speed lines thinning into dots behind it
  requesting: {
    faces: [OPEN, OPEN, OPEN, OPEN],
    trail: { glyphs: ['━', '─', '╌', '┄', '·'], density: 0.7, twinkle: false, lines: true },
  },
}

/** A heavy chain it drags when the context is nearly full. */
const CHAIN_TRAIL: Trail = { glyphs: ['o', '-'], density: 1, twinkle: false }

/** Nervous sweat, for a frightened ghost. */
const SWEAT_TRAIL: Trail = { glyphs: ["'", ',', '°', '·', '‚'], density: 0.3, twinkle: false }

/** A small integer hash: the same cell of the stream always gets the same piece. */
function mix(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35)
  h ^= h >>> 15
  h = Math.imul(h, 0x27d4eb2f)
  h ^= h >>> 13
  return (h >>> 0) / 0xffffffff
}

/**
 * One cell of the trail: `k` cells behind the ghost on trail row `row`, the
 * piece it let go at step `born`. It thins out with distance.
 */
function trailCell(trail: Trail, row: number, k: number, step: number, born: number): string | null {
  const j = born // which piece of the stream this is: it keeps its look as it ages
  const far = k / PROP_W
  const chance = trail.density * (1 - 0.75 * far)
  if (trail.lines) {
    // speed lines: solid near the ghost, broken further back, then dots
    const gap = mix(j, row * 31 + 7) > chance + (row === 1 ? 0.2 : 0)
    if (gap) return null
    const g = trail.glyphs
    return g[Math.min(g.length - 1, Math.floor(far * g.length))] ?? null
  }
  if (mix(j, row * 17 + 3) > chance) return null
  const glyphs = trail.glyphs
  let n = Math.floor(mix(j, row * 101 + 11) * glyphs.length)
  if (trail.twinkle) n += Math.floor(step / 3) // each spark flickers through the set
  return glyphs[n % glyphs.length] ?? null
}

/** Every ~7 seconds it blinks for one frame. */
const BLINK_EVERY = 22

function rainbowRow(els: Els, text: string, hue: number, step: number): RenderNode[] {
  const { Text } = els
  const out: RenderNode[] = []
  let i = 0
  for (const ch of text) {
    if (ch === ' ') {
      out.push(ch)
    } else {
      out.push(<Text color={hueHex(hue + i * step)}>{ch}</Text>)
    }
    i += 1
  }
  return out
}


/** How one cell draws two pixels: a half block, or background for a solid cell. */
function cell(t: Px, b: Px, body: string): { ch: string; fg?: string; bg?: string } | null {
  const color = (p: Px) => (p === 2 ? FACE : p === 3 ? EYE_WHITE : p === 4 ? CLOUD : body)
  if (t === 0 && b === 0) return null
  if (t === 0) return { ch: '▄', fg: color(b) }
  if (b === 0) return { ch: '▀', fg: color(t) }
  // A solid cell is painted as background: it fills the cell edge to edge,
  // where a full-block glyph can leave seams between rows.
  if (t === b) return { ch: ' ', bg: color(t) }
  return { ch: '▀', fg: color(t), bg: color(b) }
}

/** Where the ghost is along its glide, and which way it faces, at a step. */
export function glide(step: number, length: number): { x: number; right: boolean } {
  if (length <= 0) {
    return { x: 0, right: true }
  }
  const period = 2 * (length + DWELL)
  const s = step % period
  if (s < DWELL) return { x: 0, right: true }
  if (s < DWELL + length) return { x: s - DWELL, right: true }
  if (s < 2 * DWELL + length) return { x: length, right: false }
  return { x: length - (s - 2 * DWELL - length), right: false }
}

/** How high the ghost floats, in pixels, at a glide step: a slow wave. */
export function lift(step: number): number {
  return Math.round((FLOAT_PX / 2) * (1 + Math.sin((2 * Math.PI * step) / WAVE)))
}

/**
 * The whole stage for one animation step: the ghost gliding and floating up
 * and down over its shadow, its trail streaming out behind. `tick` advances
 * every ~120 ms; `length` is how many columns it glides. The stage keeps one
 * size, so text beside it holds still.
 */
export type Mood = 'normal' | 'scared'

/**
 * The highest pixel row anything can reach in this mood and look: the stage
 * is cropped above it, so it is only as tall as the action needs. Squished
 * on the floor it needs only the squish; weighed down it floats half as high;
 * a raincloud needs the whole height over its head.
 */
function reach(mood: Mood, look: Partial<Look>): number {
  if (look.stormy) return 0
  if (look.squished) return SPRITE_PX + FLOAT_PX - SQUISH.length
  if (mood === 'scared') return FLOAT_PX / 2 - 1
  if (look.sluggish) return FLOAT_PX / 2
  return 0
}

/** The first text row drawn for a mood and look. */
function firstRow(mood: Mood, look: Partial<Look>): number {
  return Math.floor(reach(mood, look) / 2)
}

/** Text rows the stage takes for a mood and look, the shadow row included. */
export function stageRows(mood: Mood = 'normal', look: Partial<Look> = {}): number {
  return STAGE_ROWS - firstRow(mood, look)
}

export function ghostStage(
  els: Els,
  act: Act,
  tick: number,
  hue: number,
  length = MAX_GLIDE,
  mood: Mood = 'normal',
  look: Partial<Look> = {},
): RenderElement {
  const { Box, Text } = els
  const key = act === 'tool-input' ? 'tool-use' : act
  const frames = ACTS[key]
  const pose = Math.floor(tick / 3) // ~3 poses a second
  const f = pose % 4
  const blink = pose % BLINK_EVERY === BLINK_EVERY - 1
  let face = blink ? SHUT : (frames.faces[f] ?? OPEN)
  // Tired (quota nearly used up): drowsy eyes that keep drooping shut.
  if (look.tired) face = pose % 6 < 2 ? SHUT : SQUINT
  if (look.squished) face = SHUT
  // One column every ~145 ms, rising and sinking as it goes. `tick` counts
  // from the start of the turn, so every turn starts at the far left. A full
  // context weighs it down: it glides slower and floats lower.
  const speed = look.squished ? 0.35 : look.sluggish ? 0.55 : 5 / 6
  const step = Math.floor(tick * speed)
  const scared = mood === 'scared'
  const glided = glide(step, length)
  // Refreshed (a quota reset): it spins about, looking one way then the other.
  const right = look.refreshed ? pose % 2 === 0 : glided.right
  // Scared (a command just failed): it goes pale, stops floating and shivers.
  const x = scared ? glided.x + (tick % 2 === 0 ? 1 : -1) : glided.x
  // How high it floats at a step: low under a raincloud or squished, half
  // as high when weighed down.
  const upAt = (s: number): number =>
    look.squished || look.stormy ? 0 : look.sluggish ? Math.round(lift(s) / 2) : lift(s)
  const up = scared ? FLOAT_PX / 2 + (tick % 3 === 0 ? 1 : 0) : upAt(step)
  const body = look.critical
    ? look.flashOn
      ? ALARM_RED
      : ALARM_YELLOW
    : scared
      ? SCARED_BODY
      : look.tired
        ? hueHex(hue / 4, 0.62)
        : look.refreshed
          ? hueHex(hue * 3, 0.93)
          : hueHex(hue / 4, GHOST_LIGHT)

  const stageWidth = STAGE_FIXED + length
  const ghostAt = x
  const height = SPRITE_PX + FLOAT_PX
  const top = FLOAT_PX - up

  // The ghost's pixels on a canvas the stage's size; its pupils look ahead.
  const canvas: Px[][] = Array.from({ length: height }, () => Array<Px>(stageWidth).fill(0))
  const put = (r: number, c: number, p: Px) => {
    const row = canvas[r]
    if (row && c >= 0 && c < stageWidth) row[c] = p
  }
  if (look.squished) {
    // pressed flat on the floor, eyes squeezed shut with the effort
    const sTop = height - SQUISH.length
    SQUISH.forEach((line, r) => {
      for (let c = 0; c < line.length; c++) if (line[c] === '#') put(sTop + r, ghostAt - 1 + c, 1)
    })
    for (const c of [3, 4, 9, 10]) put(sTop + 3, ghostAt - 1 + c, 2)
  } else {
    SHAPE.forEach((line, r) => {
      for (let c = 0; c < WIDTH; c++) if (line[c] === '#') put(top + r, ghostAt + c, 1)
    })
    for (const [r, c, p] of eyes(scared ? OPEN : face, right)) put(top + r, ghostAt + c, p)
  }
  // A little raincloud hangs over it while the API is having trouble.
  if (look.stormy) {
    CLOUD_SHAPE.forEach((line, r) => {
      for (let c = 0; c < line.length; c++) if (line[c] === '#') put(r, ghostAt + 1 + c, 4)
    })
  }

  // Loose marks drawn over the empty air: rain, a juggled coin, a burst.
  const extra = new Map<number, Map<number, { ch: string; color: string }>>()
  const mark = (r: number, c: number, ch: string, color: string) => {
    if (r < 0 || r >= height / 2 || c < 0 || c >= stageWidth) return
    let row = extra.get(r)
    if (!row) {
      row = new Map()
      extra.set(r, row)
    }
    row.set(c, { ch, color })
  }
  if (look.stormy) {
    for (let i = 0; i < 4; i++) {
      if ((tick + i) % 3 !== 0) mark(1, ghostAt + 2 + i * 2 + ((tick + i) % 2), (tick + i) % 2 ? '╵' : "'", RAIN)
    }
  }
  if (look.coin !== null && look.coin !== undefined && !look.squished) {
    // tossed up and caught in front of it
    const t = look.coin / 120
    const hop = Math.round(2.5 * Math.abs(Math.sin(t * 0.45)))
    const coinRow = Math.floor(top / 2) + 3 - hop
    mark(coinRow, right ? ghostAt + WIDTH + 1 : ghostAt - 2, '$', GOLD)
  }
  if (look.burst !== null && look.burst !== undefined) {
    // sparkles flung out in a ring as it pops back to full size
    const d = 1 + look.burst / 260
    const cy = Math.floor(top / 2) + 3
    const cx = ghostAt + WIDTH / 2
    const marks = ['✦', '✧', '✶', '·']
    for (let i = 0; i < 10; i++) {
      const a = (2 * Math.PI * i) / 10
      mark(
        cy + Math.round(d * 0.9 * Math.sin(a)),
        Math.round(cx + d * 2.4 * Math.cos(a)),
        marks[(i + Math.floor(look.burst / 150)) % marks.length] ?? '·',
        hueHex(i * 36 + hue),
      )
    }
  }

  // The trail streams out behind: left of it gliding right, right of it
  // gliding left; its first cell is the one beside the ghost. Each piece is
  // left where the ghost let it go, at the height it was floating then, so the
  // trail traces the ghost's wave through the air behind it, and drifts a
  // little further up or down the older it gets.
  const trailChars = new Map<number, Map<number, string>>()
  const chain = look.critical === true && !scared
  const trail = scared
    ? SWEAT_TRAIL
    : chain
      ? CHAIN_TRAIL
      : look.worried
        ? { ...frames.trail, glyphs: [...frames.trail.glyphs, "'", ',', "'"] }
        : frames.trail
  const rowsHigh = height / 2
  for (let k = 0; k < PROP_W; k++) {
    const col = right ? ghostAt - 2 - k : ghostAt + WIDTH + 1 + k
    if (col < 0 || col >= stageWidth) continue
    const born = step - k - 2 // when the ghost dropped this piece
    const thenUp = scared ? up : upAt(born)
    const middlePx = FLOAT_PX - thenUp + SPRITE_PX / 2
    // older pieces spread apart as they settle into the air
    const spread = 1 + (k / PROP_W) * 0.8
    for (let i = 0; i < 3; i++) {
      // the chain is one heavy line, sagging lower the further back it drags
      if (chain && i !== 1) continue
      const ch = chain ? (born % 2 === 0 ? 'o' : '-') : trailCell(trail, i, k, step, born)
      if (ch === null) continue
      const sag = chain ? Math.floor(k / 5) : 0
      const r = Math.round((middlePx + (i - 1) * 2 * spread) / 2 - 0.5) + sag
      if (r < 0 || r >= rowsHigh) continue
      let row = trailChars.get(r)
      if (!row) {
        row = new Map()
        trailChars.set(r, row)
      }
      if (!row.has(col)) row.set(col, ch)
    }
  }

  const rows: RenderNode[] = []
  for (let r = firstRow(mood, look); r < height / 2; r++) {
    const out: RenderNode[] = []
    let plain = ''
    const flushPlain = () => {
      if (plain !== '') out.push(plain)
      plain = ''
    }
    const trail = trailChars.get(r)
    for (let c = 0; c < stageWidth; c++) {
      const drawn = cell(canvas[r * 2]?.[c] ?? 0, canvas[r * 2 + 1]?.[c] ?? 0, body)
      if (drawn) {
        flushPlain()
        out.push(
          <Text color={drawn.fg} backgroundColor={drawn.bg}>
            {drawn.ch}
          </Text>,
        )
        continue
      }
      const x = extra.get(r)?.get(c)
      if (x !== undefined) {
        flushPlain()
        out.push(
          <Text color={x.color} bold>
            {x.ch}
          </Text>,
        )
        continue
      }
      const ch = trail?.get(c)
      if (ch !== undefined) {
        flushPlain()
        const k = Math.abs(right ? ghostAt - 2 - c : c - ghostAt - WIDTH - 1)
        const fade = 0.74 - 0.3 * (k / PROP_W)
        // further back, dimmer: the trail fades out as it goes. Worried, it
        // turns amber; the chain is grey metal.
        const color = chain ? CHAIN : look.worried ? hueHex(28 + ((k * 3) % 18), fade) : hueHex(hue + 180 + r * 25 + k * 22, fade)
        out.push(<Text color={color}>{ch}</Text>)
        continue
      }
      plain += ' '
    }
    flushPlain()
    rows.push(<Text>{out}</Text>)
  }
  // The shadow follows it, narrower the higher it floats.
  const shadow = 10 - up
  const shadowAt = ghostAt + Math.floor((WIDTH - shadow) / 2)
  rows.push(<Text color={SHADOW}>{(' '.repeat(shadowAt) + '▁'.repeat(shadow)).padEnd(stageWidth)}</Text>)
  return (
    <Box flexDirection="column" flexShrink={0} height={rows.length}>
      {rows}
    </Box>
  )
}

/** One-row ghost for lines that must stay one row tall. */
export function miniCritter(els: Els, mood: 'happy' | 'sad', hue: number): RenderNode[] {
  const { Text } = els
  const body = hueHex(hue, GHOST_LIGHT)
  const face = mood === 'happy' ? '^‿^' : '•︵•'
  return [
    <Text color={body}>▐</Text>,
    <Text color={FACE} backgroundColor={body} bold>
      {face}
    </Text>,
    <Text color={body}>▌</Text>,
  ]
}

const TRACK = 40
const COMET = 12
/** Ticks per cell: the comet moves one cell every ~240 ms. */
const SLOW = 2

/**
 * An indeterminate progress bar: a rainbow comet sweeping back and forth
 * along a faint track.
 */
export function marquee(els: Els, frame: number, hue: number): RenderElement {
  const { Text } = els
  const span = TRACK - COMET
  const pos = Math.floor(frame / SLOW) % (span * 2)
  const at = pos <= span ? pos : span * 2 - pos
  const cells: RenderNode[] = []
  for (let i = 0; i < TRACK; i++) {
    const d = i - at
    if (d >= 0 && d < COMET) {
      cells.push(<Text color={hueHex(hue + d * 18)}>{'━'}</Text>)
    } else {
      cells.push(<Text color="#3a2d55">{'━'}</Text>)
    }
  }
  return <Text>{cells}</Text>
}

/** The small ghost: the same dome and skirt in eight columns and three rows. */
const SMALL = ['..####..', '.######.', '########', '########', '########', '##.##.##']
export const SMALL_WIDTH = 8
/** The small ghost pressed flat, for a compaction while it naps. */
const SMALL_SQUISH = ['........', '........', '.######.', '########', '########', '#.#..#.#']

/** Body colors for the small ghost under the same signals as the big one. */
export function lookBody(look: Partial<Look>, hue: number): string {
  if (look.critical) return look.flashOn ? ALARM_RED : ALARM_YELLOW
  if (look.tired) return hueHex(hue, 0.62)
  if (look.refreshed) return hueHex(hue * 3, 0.93)
  return hueHex(hue, GHOST_LIGHT)
}

export type SmallEyes = 'nap' | 'awake' | 'happy'

/** The small ghost's three rows, starting `from` a column (a peek shows its right half). */
export function smallGhost(
  els: Els,
  eyesOf: SmallEyes,
  hue: number,
  from = 0,
  opts: { body?: string; squish?: boolean; lookLeft?: boolean } = {},
): RenderNode[] {
  const { Text } = els
  const body = opts.body ?? hueHex(hue, GHOST_LIGHT)
  const shape = opts.squish ? SMALL_SQUISH : SMALL
  const grid: Px[][] = shape.map(line => [...line].map(ch => (ch === '#' ? 1 : 0)) as Px[])
  const set = (r: number, c: number, p: Px) => {
    const row = grid[r]
    if (row) row[c] = p
  }
  if (eyesOf === 'nap') {
    for (const c of [1, 2, 5, 6]) set(3, c, 2) // closed lids
  } else if (eyesOf === 'happy') {
    for (const c of [1, 2, 5, 6]) set(2, c, 2) // eyes squeezed into happy arcs
  } else {
    for (const c of [1, 2, 5, 6]) {
      set(2, c, 3)
      set(3, c, 3)
    }
    // pupils looking down at the prompt, or off to the side
    set(3, opts.lookLeft ? 1 : 2, 2)
    set(3, opts.lookLeft ? 5 : 6, 2)
  }
  const rows: RenderNode[] = []
  for (let r = 0; r < SMALL.length / 2; r++) {
    const out: RenderNode[] = []
    for (let c = from; c < SMALL_WIDTH; c++) {
      const drawn = cell(grid[r * 2]?.[c] ?? 0, grid[r * 2 + 1]?.[c] ?? 0, body)
      out.push(
        drawn ? (
          <Text color={drawn.fg} backgroundColor={drawn.bg}>
            {drawn.ch}
          </Text>
        ) : (
          ' '
        ),
      )
    }
    rows.push(<Text>{out}</Text>)
  }
  return rows
}
