import { atom, read, update } from 'claude-code'
import type { ElementTable, EngineInterface, Register, RenderElement, RenderNode, Timer } from 'claude-code'

import { ghostStage, lookBody, MAX_GLIDE, marquee, miniCritter, smallGhost, SMALL_WIDTH, STAGE_FIXED, stageRows } from './critter'
import type { Act } from './critter'
import { hueHex } from './rainbow-markdown'
import { lookAt, noteMode, noteTurnEnd, readSignals } from './signals'

type Els = ElementTable<'terminal'>

// One counter the spinner reads: each write redraws it, so the rainbow moves.
const tick = atom({ plugin: 'rainbow-transcript', key: 'tick' } as const, 0)
// A slower counter for the napping ghost, so an idle session redraws rarely.
const napTick = atom({ plugin: 'rainbow-transcript', key: 'napTick' } as const, 0)
// When the person last typed in the prompt: wakes the napping ghost.
const wokeAt = atom({ plugin: 'rainbow-transcript', key: 'wokeAt' } as const, 0)

const NAP_MS = 450
/** A failed command frightens the ghost for this long. */
const SCARED_MS = 3000
/** A turn this long earns a celebration when it ends. */
const LONG_TURN_MS = 30000
const CELEBRATE_MS = 5000
/** After typing, the ghost stays awake this long before it dozes off again. */
const AWAKE_MS = 6000

const FRAME_MS = 120
const SPARKLES = ['✶', '✸', '✹', '✺', '✹', '✸']
const SPIN_STEP = 14 // hue degrees between the word's letters
const SPIN_DRIFT = 11 // hue degrees per frame
/** The longest timer the spinner shows: ` (99m 59s · esc to interrupt)`. */
const TIMER_MAX = 29
/** Columns kept clear at the terminal's right edge. */
const EDGE = 2

export function gradient(els: Els, text: string, hue: number, step: number, bold = false): RenderNode[] {
  const { Text } = els
  const out: RenderNode[] = []
  for (const ch of text) {
    if (ch.trim() === '') {
      out.push(ch)
      continue
    }
    out.push(
      <Text color={hueHex(hue)} bold={bold}>
        {ch}
      </Text>,
    )
    hue += step
  }
  return out
}

function elapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
}

// Block letters for the banner, five rows each.
const FONT: Record<string, string[]> = {
  C: [' ███ ', '█    ', '█    ', '█    ', ' ███ '],
  L: ['█    ', '█    ', '█    ', '█    ', '████ '],
  A: [' ██  ', '█  █ ', '████ ', '█  █ ', '█  █ '],
  U: ['█  █ ', '█  █ ', '█  █ ', '█  █ ', ' ██  '],
  D: ['███  ', '█  █ ', '█  █ ', '█  █ ', '███  '],
  E: ['████ ', '█    ', '███  ', '█    ', '████ '],
  O: [' ██  ', '█  █ ', '█  █ ', '█  █ ', ' ██  '],
  ' ': ['  ', '  ', '  ', '  ', '  '],
}

function banner(els: Els, word: string, hue: number): RenderElement {
  const { Box, Text } = els
  const rows: RenderNode[] = []
  for (let r = 0; r < 5; r++) {
    const line = word
      .split('')
      .map(ch => (FONT[ch] ?? FONT[' '])?.[r] ?? '')
      .join('')
    // Hue runs across the columns and leans a little down the rows.
    rows.push(<Text>{gradient(els, line, hue + r * 8, 6.5)}</Text>)
  }
  return <Box flexDirection="column">{rows}</Box>
}

// One ticker for everything animated; it stops itself once nothing animated
// has drawn for a few seconds.
let ticker: Timer | null = null
let lastDrawn = 0

function stop(): void {
  ticker?.cancel()
  ticker = null
}

async function keepTicking($: EngineInterface): Promise<void> {
  lastDrawn = await $.clock.now()
  if (ticker === null) {
    ticker = $.clock.every(FRAME_MS, () => {
      void $.clock.now().then(t => {
        if (t - lastDrawn > 3000) {
          stop()
          return
        }
        void update($, tick, n => ((n ?? 0) + 1) % 100000)
      })
    })
  }
}

// Reactions: when a command last failed, and until when to celebrate.
let errorAt = -Infinity
let celebrateUntil = -Infinity
const erroredRows = new Set<string>()

let napTicker: Timer | null = null
let napDrawn = 0

function stopNapping(): void {
  napTicker?.cancel()
  napTicker = null
}

async function keepNapping($: EngineInterface): Promise<void> {
  napDrawn = await $.clock.now()
  if (napTicker === null) {
    napTicker = $.clock.every(NAP_MS, () => {
      void $.clock.now().then(t => {
        if (t - napDrawn > 3000) {
          stopNapping()
          return
        }
        void update($, napTick, n => ((n ?? 0) + 1) % 100000)
      })
    })
  }
}

async function markAwake($: EngineInterface): Promise<void> {
  const t = await $.clock.now()
  await update($, wokeAt, () => t)
}

export const registerExtras: Register = on => {
  let turnStart: number | null = null
  let turnFrame = 0
  on('turn.complete', async ($, e, next) => {
    const now = await $.clock.now()
    if (!('agentId' in e && e.agentId !== undefined)) {
      await noteTurnEnd($, e.reason, now)
    }
    if (turnStart !== null && now - turnStart >= LONG_TURN_MS) {
      celebrateUntil = now + CELEBRATE_MS
    }
    turnStart = null
    stop()
    return next(e)
  })

  // Typing wakes the napping ghost.
  on('prompt.change', ($, e, next) => {
    markAwake($).catch(() => {})
    return next(e)
  })

  // The spinner: a turning sparkle and the word in a moving rainbow, with the
  // elapsed time. The engine's token count and effort are not handed to a mod,
  // so they are left out; esc still interrupts as always.
  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }
    const els = $.ui.resolve(e)
    const { Text } = els
    await keepTicking($)
    const now = lastDrawn
    const frame = (await read($, tick)) ?? 0
    if (turnStart === null) {
      turnStart = now
      turnFrame = frame // the ghost's glide counts from here
    }
    const hue = frame * SPIN_DRIFT
    const look = lookAt(await readSignals($), now, noteMode(e.props.mode, now))
    const text = (e.props.message ?? e.props.word) + e.props.suffix
    const sparkle = SPARKLES[frame % SPARKLES.length] ?? '✶'
    const columns = e.viewport?.columns ?? 80
    const line = (
      <Text>
        <Text color={hueHex(hue + 180)} bold>
          {sparkle + ' '}
        </Text>
        {gradient(els, text, hue, SPIN_STEP, true)}
        <Text dimColor>{` (${elapsed(now - turnStart)} · esc to interrupt)`}</Text>
      </Text>
    )
    if (columns < 60) {
      return line
    }
    const { Box } = els
    // The words sit at the right edge; the ghost glides across all the room
    // to their left, turns when it reaches them, and glides back. The words'
    // slot is sized for this word with the longest timer, so the turning
    // point holds still as the seconds tick.
    const slot = 2 + [...text].length + TIMER_MAX
    const glideLength = Math.max(0, Math.min(MAX_GLIDE, columns - EDGE - slot - STAGE_FIXED))
    const mood = now - errorAt < SCARED_MS ? 'scared' : 'normal'
    return (
      <Box flexDirection="row" marginTop={1}>
        {ghostStage(els, e.props.mode as Act, Math.max(0, frame - turnFrame), hue, glideLength, mood, look)}
        <Box flexDirection="column" justifyContent="center" height={stageRows(mood, look)} width={slot}>
          <Box flexDirection="row" justifyContent="flex-end">
            {line}
          </Box>
        </Box>
      </Box>
    )
  })

  // A running tool gets a rainbow comet sweeping under its row.
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (e.surface === 'terminal' && e.props.isErrored && !e.props.isInterrupted && !erroredRows.has(e.requestId)) {
      erroredRows.add(e.requestId)
      errorAt = await $.clock.now()
    }
    if (e.surface !== 'terminal' || !e.props.isRunning) {
      return next(e)
    }
    const row = await next(e)
    await keepTicking($)
    const frame = (await read($, tick)) ?? 0
    const els = $.ui.resolve(e)
    const { Box } = els
    return (
      <Box flexDirection="column">
        {row}
        <Box paddingLeft={4}>{marquee(els, frame, frame * SPIN_DRIFT)}</Box>
      </Box>
    )
  })

  // The line that closes a turn (`Baked for 3s`): the critter cheers, and the
  // words are in rainbow letters.
  on('ui.render', { component: 'TurnDuration' }, ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.isExpanded || e.props.waitingFor) {
      return next(e)
    }
    const els = $.ui.resolve(e)
    const { Text } = els
    const ms = e.props.durationMs
    const s = Math.round(ms / 1000)
    const took = s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
    const hue = (ms / 37) % 360
    return (
      <Text>
        {miniCritter(els, 'happy', hue)}
        <Text color={hueHex(hue + 200)}>{' ✧ '}</Text>
        {gradient(els, `${e.props.word} for ${took}`, hue + 30, 12)}
      </Text>
    )
  })

  // A permission prompt: the small ghost peeks in from the left edge, eyes on
  // the question.
  on('ui.render', { component: 'Ask' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }
    const prompt = await next(e)
    const els = $.ui.resolve(e)
    const { Box, Text } = els
    const ghost = smallGhost(els, 'awake', 280, SMALL_WIDTH / 2)
    return (
      <Box flexDirection="column">
        <Box flexDirection="row">
          <Box flexDirection="column" flexShrink={0}>
            {ghost}
          </Box>
          <Box flexDirection="column" justifyContent="center">
            <Text>{gradient(els, '  psst… may I?', 260, 14)}</Text>
          </Box>
        </Box>
        {prompt}
      </Box>
    )
  })

  // Above the prompt while nothing runs: the small ghost naps with z's
  // drifting up, wakes and watches the prompt while you type, and acts out
  // what needs your attention: a long task done (a happy dance), a background
  // task finished (a wave), the cost crossing a step (a juggled coin), a
  // compaction (squished, then a burst), API trouble (a raincloud), the
  // prompt cache about to go cold (an hourglass), and uncommitted work piling
  // up (a stack of papers). It flashes with a nearly full context and dims
  // when the quota runs low, like the big ghost.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.isWorking || e.props.hasSurvey) {
      return next(e)
    }
    const els = $.ui.resolve(e)
    const { Box, Text } = els
    const now = await $.clock.now()
    const look = lookAt(await readSignals($), now)
    const woke = (await read($, wokeAt)) ?? 0
    const celebrating = now < celebrateUntil
    const lively = celebrating || look.taskDone !== null || look.coin !== null || look.burst !== null || look.refreshed

    let frame: number
    if (lively) {
      await keepTicking($)
      frame = (await read($, tick)) ?? 0
    } else {
      await keepNapping($)
      frame = (await read($, napTick)) ?? 0
    }
    const hue = (frame * (lively ? 11 : 4)) % 360

    // One scene at a time, the most pressing first.
    type Scene = 'dance' | 'wave' | 'coin' | 'pop' | 'squish' | 'storm' | 'cache' | 'awake' | 'nap'
    const scene: Scene = celebrating
      ? 'dance'
      : look.taskDone !== null
        ? 'wave'
        : look.coin !== null
          ? 'coin'
          : look.burst !== null
            ? 'pop'
            : look.squished
              ? 'squish'
              : look.stormy
                ? 'storm'
                : look.cacheLeft !== null
                  ? 'cache'
                  : now - woke < AWAKE_MS
                    ? 'awake'
                    : 'nap'

    // What floats beside it, three rows of fourteen columns.
    const side: Array<Array<{ ch: string; color?: string } | undefined>> = [[], [], []]
    const put = (r: number, c: number, ch: string, color?: string) => {
      const row = side[r]
      if (row && c >= 0 && c < 14) row[c] = { ch, color }
    }
    let x = 0
    let eyesOf: 'nap' | 'awake' | 'happy' = 'nap'
    let lookLeft = false
    let caption = ''
    const sparkle = (n: number) => {
      const marks = ['✦', '✧', '·', '✶']
      for (let i = 0; i < n; i++) {
        const k = (frame + i * 7) % 20
        put(k % 3, (k * 3 + i) % 12, marks[(i + frame) % marks.length] ?? '·')
      }
    }
    switch (scene) {
      case 'dance':
        x = [0, 2, 4, 6, 4, 2][Math.floor(frame / 2) % 6] ?? 0
        eyesOf = 'happy'
        sparkle(5)
        break
      case 'wave': {
        // hops side to side, waving, a bright ! over its head
        x = [0, 1, 2, 1][Math.floor(frame / 2) % 4] ?? 0
        eyesOf = 'awake'
        lookLeft = Math.floor(frame / 3) % 2 === 0
        put(0, 0, '!', '#ffe14d')
        put(1, 0, Math.floor(frame / 2) % 2 ? '\\' : '/', hueHex(hue))
        caption = 'a background task finished'
        break
      }
      case 'coin': {
        // tosses a coin up and catches it
        eyesOf = 'awake'
        const hop = Math.floor(frame / 2) % 4
        put([2, 1, 0, 1][hop] ?? 1, 1, '$', '#ffd75f')
        caption = `$${look.coinUsd} spent this session`
        break
      }
      case 'pop':
        eyesOf = 'happy'
        sparkle(7)
        caption = 'compacted: room to think again'
        break
      case 'squish':
        caption = 'compacting…'
        break
      case 'storm':
        eyesOf = 'awake'
        lookLeft = true
        caption = 'the API had trouble; try again in a moment'
        break
      case 'cache': {
        // stirs, taps an hourglass: replying now reuses the cache
        eyesOf = 'awake'
        x = Math.floor(frame / 2) % 2
        put(1, 0, '⧗', '#ffd75f')
        const s = Math.ceil((look.cacheLeft ?? 0) / 1000)
        caption = `cache cools in ${s}s · reply now to reuse it`
        break
      }
      case 'awake':
        eyesOf = 'awake'
        break
      case 'nap':
        for (let i = 0; i < 3; i++) {
          const phase = (frame + i * 2) % 6
          put(2 - Math.floor(phase / 2), 1 + phase, phase < 4 ? 'z' : 'Z')
        }
        break
    }

    // Standing notes, beside any scene: a full context, a tired quota, and a
    // stack of papers for uncommitted work.
    const notes: string[] = []
    if (look.critical && look.ctx !== null) notes.push(`context ${Math.round(look.ctx)}% · /compact soon`)
    else if (look.worried && look.ctx !== null) notes.push(`context ${Math.round(look.ctx)}%`)
    if (look.tired && look.quota !== null) notes.push(`quota ${Math.round(look.quota)}% used`)
    if (look.papers > 0) {
      const stack = Math.min(3, Math.ceil(look.papers / 10))
      for (let i = 0; i < stack; i++) put(2 - i, 12, '▤', '#e8e1ff')
      notes.push(`${look.papers} uncommitted changes`)
    }

    // Only as tall as the scene needs: squished flat, the empty row over its
    // head goes (unless a stack of papers stands beside it).
    const trim = scene === 'squish' ? 1 : 0
    if (trim && (side[0] ?? []).every(c => c === undefined)) side.shift()
    const sideRows = side.map((cells, r) => {
      const out: RenderNode[] = []
      for (let c = 0; c < 14; c++) {
        const cell = cells[c]
        out.push(cell ? <Text color={cell.color ?? hueHex(hue + r * 40 + c * 20)}>{cell.ch}</Text> : ' ')
      }
      return <Text>{out}</Text>
    })
    const words = [caption, ...notes].filter(Boolean).join(' · ')

    // Under a raincloud: two more rows over its head.
    const cloud =
      scene === 'storm'
        ? [
            <Text color="#8d92b8">{' ▄▆██▆▄ '}</Text>,
            <Text color="#7fb3ff">{frame % 2 ? " ' ╵ ' " : " ╵ ' ╵ "}</Text>,
          ]
        : []

    return (
      <Box flexDirection="row" marginLeft={1 + x}>
        <Box flexDirection="column" flexShrink={0} justifyContent="flex-end">
          {cloud}
          {smallGhost(els, eyesOf, 200 + hue / 3, 0, {
            body: lookBody(look, 200 + hue / 3),
            squish: scene === 'squish',
            lookLeft,
          }).slice(trim)}
        </Box>
        <Box flexDirection="column" marginLeft={1} justifyContent="flex-end">
          {sideRows}
        </Box>
        {words ? (
          <Box flexDirection="column" justifyContent="center" marginLeft={1} flexShrink={1}>
            <Text wrap="truncate-end">{gradient(els, words, 260 + hue / 2, 6)}</Text>
          </Box>
        ) : null}
      </Box>
    )
  })

  // The welcome header: CLAUDE CODE in rainbow block letters, then the
  // version, model, plan and folder in rainbow text.
  on('ui.render', { component: 'Welcome' }, ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }
    const els = $.ui.resolve(e)
    const { Box, Text } = els
    const columns = e.viewport?.columns ?? 80
    const p = e.props
    const info = [`v${p.version}`, p.model, p.plan, p.agent ? `agent ${p.agent}` : ''].filter(Boolean).join(' · ')
    const title = columns >= 62 ? banner(els, 'CLAUDE CODE', 0) : <Text bold>{gradient(els, '✶ Claude Code', 0, 22, true)}</Text>

    return (
      <Box flexDirection="column" paddingX={1} paddingY={0} marginBottom={1}>
        {title}
        <Text> </Text>
        <Text>{gradient(els, info, 200, 9)}</Text>
        {p.cwd ? <Text>{gradient(els, p.cwd, 290, 9)}</Text> : null}
      </Box>
    )
  })
}
