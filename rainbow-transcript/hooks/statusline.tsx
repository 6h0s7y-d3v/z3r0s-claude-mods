import { atom, read } from 'claude-code'
import type { ElementTable, EngineInterface, Register, RenderNode } from 'claude-code'

import { gradient } from './extras'
import { readSignals } from './signals'

type Els = ElementTable<'terminal'>

// The ghost's two frame counters (the same state the spinner and band tick).
const tick = atom({ plugin: 'rainbow-transcript', key: 'tick' } as const, 0)
const napTick = atom({ plugin: 'rainbow-transcript', key: 'napTick' } as const, 0)

/**
 * The rainbow status line: folder, branch, model, clock, context, quota and
 * cost as one flowing rainbow, a filling context or quota turning into a solid
 * warning block that flashes near the top. It draws only where the person's
 * settings name no `statusLine` command, so one of their own still wins.
 */

const SEP = ' ❯ '
const STEP = 9 // hue degrees per letter, as in the replies
const DRIFT_MS = 40 // the rainbow moves one degree every 40 ms

const AMBER = '#ffb000'
const ALARM = '#ff3860'
const ALARM_ALT = '#ffe14d'
const DARK = '#1a0b2e'

/** Context and quota levels: amber, then red, then a red-yellow flash. */
const WARN = 60
const HIGH = 85
const FLASH = 90

/** The branch is read from `.git/HEAD` at most this often. */
const BRANCH_MS = 5000
let branchSeen: { at: number; root: string; branch: string | null } | null = null

export function levelColor(pct: number | null, now: number): string | null {
  if (pct === null || pct < WARN) return null
  if (pct < HIGH) return AMBER
  if (pct < FLASH) return ALARM
  return Math.floor(now / 1000) % 2 === 0 ? ALARM : ALARM_ALT
}

/** A path with the home folder shown as `~`. */
export function shortPath(dir: string, home: string | undefined): string {
  if (home && (dir === home || dir.startsWith(home + '/') || dir.startsWith(home + '\\'))) {
    return '~' + dir.slice(home.length)
  }
  return dir
}

export function clock(now: number): string {
  const d = new Date(now)
  const h = d.getHours()
  const m = String(d.getMinutes()).padStart(2, '0')
  return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`
}

async function branchOf($: EngineInterface, now: number): Promise<string | null> {
  const repo = await $.session.repo().catch(() => null)
  if (!repo) return null
  if (branchSeen && branchSeen.root === repo.root && now - branchSeen.at < BRANCH_MS) return branchSeen.branch
  let branch: string | null = null
  try {
    const head = (await $.fs.read(`${repo.root}/.git/HEAD`)).trim()
    branch = head.startsWith('ref: refs/heads/') ? head.slice('ref: refs/heads/'.length) : 'detached'
  } catch {
    branch = null // a worktree's `.git` is a file; skip the branch there
  }
  branchSeen = { at: now, root: repo.root, branch }
  return branch
}

export type Segment = { text: string; alert: string | null }

export const registerStatusLine: Register = on => {
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.text !== null || e.props.isManaged || e.props.maxRows < 1) {
      return next(e)
    }
    // Redraw with the ghost's counters, so the rainbow drifts and a flash blinks.
    await read($, tick)
    await read($, napTick)
    const now = await $.clock.now()
    const [cwd, model, home, s, branch] = await Promise.all([
      $.session.cwd().catch(() => ''),
      $.session.model().catch(() => ''),
      $.env.get('HOME').then(h => h ?? $.env.get('USERPROFILE')),
      readSignals($),
      branchOf($, now),
    ])

    const segs: Segment[] = []
    if (cwd) segs.push({ text: shortPath(cwd, home), alert: null })
    if (branch) segs.push({ text: `⎇ ${branch}${s.changes > 0 ? ' *' : ''}`, alert: null })
    if (model) segs.push({ text: model, alert: null })
    segs.push({ text: `◷ ${clock(now)}`, alert: null })
    if (s.ctx !== null) segs.push({ text: `ctx ${Math.round(s.ctx)}%`, alert: levelColor(s.ctx, now) })
    if (s.quota !== null) segs.push({ text: `quota ${Math.round(s.quota)}%`, alert: levelColor(s.quota, now) })
    if (s.usd !== null && s.usd > 0) segs.push({ text: `$${s.usd.toFixed(2)}`, alert: null })

    const els = $.ui.resolve(e)
    const { Box, Text } = els
    let hue = (now / DRIFT_MS) % 360
    const out: RenderNode[] = []
    segs.forEach((seg, i) => {
      if (i > 0) {
        out.push(...gradient(els, SEP, hue, STEP))
        hue += STEP * SEP.length
      }
      if (seg.alert) {
        out.push(
          <Text backgroundColor={seg.alert} color={DARK} bold>
            {` ${seg.text} `}
          </Text>,
        )
      } else {
        out.push(...gradient(els, seg.text, hue, STEP))
      }
      hue += STEP * [...seg.text].length
    })
    return (
      <Box>
        <Text wrap="truncate-end">{out}</Text>
      </Box>
    )
  })
}
