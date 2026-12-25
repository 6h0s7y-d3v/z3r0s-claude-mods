import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Signals } from '../types'
import { startTheme } from './theme'
export type { Signals } from '../types'

// What the ghosts act out besides the turn itself: how full the context is,
// how much quota is used, what the session has cost, the prompt cache running
// cold, compaction, API trouble, background tasks finishing, and uncommitted
// work piling up. Hooks below keep them in the session's state (so they last
// through a reload of the mod); a ghost reads them as it draws, and a change
// redraws it. A moment is a clock time in ms, null for never.

/** Context use where the ghost turns sluggish, worried, then alarmed. */
export const CTX_HEAVY = 60
export const CTX_WORRIED = 85
export const CTX_CRITICAL = 90
/** Quota use where it gets tired. */
export const QUOTA_TIRED = 85
/** A quota window that drops by this many points has reset. */
const QUOTA_RESET_DROP = 30
/** Each time the session's cost crosses a multiple of this, it juggles a coin. */
export const COST_STEP_USD = 5
/** Uncommitted changed files where it starts holding a stack of papers. */
export const PAPERS_AT = 8
/** The napping ghost warns when the prompt cache is this close to expiring. */
export const CACHE_WARN_MS = 30000
/** A request with no reply for this long is probably being retried. */
const STALLED_MS = 15000

/** How long each one-off reaction plays. */
const REFRESHED_MS = 4000
const POP_MS = 2500
const COIN_MS = 6000
const TASK_DONE_MS = 6000
const API_ERROR_MS = 90000

export function freshSignals(): Signals {
  return {
    ctx: null,
    quota: null,
    usd: null,
    cacheExpiresAt: null,
    compacting: false,
    poppedAt: null,
    refreshedAt: null,
    coinAt: null,
    coinUsd: 0,
    taskDoneAt: null,
    apiErrorAt: null,
    changes: 0,
    quotaByKind: {},
  }
}

export const signalsAtom = atom({ plugin: 'rainbow-transcript', key: 'signals' } as const, freshSignals())

/** The signals as they stand, for a drawing (which redraws when they change). */
export async function readSignals($: EngineInterface): Promise<Signals> {
  return (await read($, signalsAtom)) ?? freshSignals()
}

function change($: EngineInterface, fn: (s: Signals) => void): Promise<unknown> {
  return update($, signalsAtom, before => {
    const s = before ?? freshSignals()
    const after: Signals = { ...s, quotaByKind: { ...s.quotaByKind } }
    fn(after)
    return after
  })
}

/**
 * When the spinner started waiting on a request, kept by the drawing itself
 * (a drawing may not write state); null while it is not waiting.
 */
let requestingSince: number | null = null

export type Measure = {
  context?: { percent?: number; tokens?: number; window?: number }
  rateLimits?: ReadonlyArray<{ kind: string; percentUsed: number }>
  cost?: { usd: number }
  promptCache?: { isWarm: boolean; expiresAt?: number }
}

/** Takes in one measurement of the session; works out what just happened. */
export function observe(s: Signals, m: Measure, now: number): void {
  const c = m.context
  if (c) {
    const pct = c.percent ?? (c.tokens !== undefined && c.window ? (100 * c.tokens) / c.window : undefined)
    if (pct !== undefined) s.ctx = pct
  }
  if (m.rateLimits && m.rateLimits.length > 0) {
    let most = 0
    for (const w of m.rateLimits) {
      const before = s.quotaByKind[w.kind]
      if (before !== undefined && before - w.percentUsed >= QUOTA_RESET_DROP) s.refreshedAt = now
      s.quotaByKind[w.kind] = w.percentUsed
      most = Math.max(most, w.percentUsed)
    }
    s.quota = most
  }
  if (m.cost) {
    const usd = m.cost.usd
    if (s.usd !== null && Math.floor(usd / COST_STEP_USD) > Math.floor(s.usd / COST_STEP_USD) && usd >= COST_STEP_USD) {
      s.coinAt = now
      s.coinUsd = Math.floor(usd / COST_STEP_USD) * COST_STEP_USD
    }
    s.usd = usd
  }
  if (m.promptCache) {
    s.cacheExpiresAt = m.promptCache.isWarm ? (m.promptCache.expiresAt ?? null) : null
  }
}

/** Everything the ghosts show, at one moment. */
export type Look = {
  sluggish: boolean
  worried: boolean
  critical: boolean
  /** Which of the alarm's two colors, flipping each second. */
  flashOn: boolean
  tired: boolean
  refreshed: boolean
  squished: boolean
  /** Ms since a compaction finished, while its sparkle burst plays. */
  burst: number | null
  stormy: boolean
  /** Ms since the cost crossed a step, while the coin is juggled. */
  coin: number | null
  coinUsd: number
  taskDone: number | null
  /** Ms left on a warm prompt cache, once it is close to expiring. */
  cacheLeft: number | null
  papers: number
  ctx: number | null
  quota: number | null
}

const since = (now: number, at: number | null, ms: number) =>
  at !== null && now - at >= 0 && now - at < ms ? now - at : null

export function lookAt(s: Signals, now: number, waitingSince: number | null = requestingSince): Look {
  const ctx = s.ctx ?? 0
  const left = s.cacheExpiresAt === null ? null : s.cacheExpiresAt - now
  return {
    sluggish: ctx >= CTX_HEAVY,
    worried: ctx >= CTX_WORRIED,
    critical: ctx >= CTX_CRITICAL,
    flashOn: Math.floor(now / 1000) % 2 === 0,
    tired: (s.quota ?? 0) >= QUOTA_TIRED,
    refreshed: since(now, s.refreshedAt, REFRESHED_MS) !== null,
    squished: s.compacting,
    burst: since(now, s.poppedAt, POP_MS),
    stormy:
      since(now, s.apiErrorAt, API_ERROR_MS) !== null ||
      (waitingSince !== null && now - waitingSince >= STALLED_MS),
    coin: since(now, s.coinAt, COIN_MS),
    coinUsd: s.coinUsd,
    taskDone: since(now, s.taskDoneAt, TASK_DONE_MS),
    cacheLeft: left !== null && left > 0 && left <= CACHE_WARN_MS ? left : null,
    papers: s.changes >= PAPERS_AT ? s.changes : 0,
    ctx: s.ctx,
    quota: s.quota,
  }
}

/** A spinner in `requesting` mode for long has likely hit API trouble. */
export function noteMode(mode: string, now: number, since: number | null = requestingSince): number | null {
  const next = mode === 'requesting' ? (since ?? now) : null
  requestingSince = next
  return next
}

export const registerSignals: Register = on => {
  on('session.measure', async ($, e, next) => {
    const now = await $.clock.now()
    await change($, s => observe(s, e as Measure, now)).catch(() => {})
    return next(e)
  })

  // Compacting: the ghost squishes itself small, and pops back with a burst.
  on('session.compact', async ($, e, next) => {
    if (e.agentId !== undefined) {
      return next(e)
    }
    await change($, s => {
      s.compacting = true
    }).catch(() => {})
    try {
      return await next(e)
    } finally {
      const now = await $.clock.now()
      await change($, s => {
        s.compacting = false
        s.poppedAt = now
      }).catch(() => {})
    }
  })

  // A background task's result arriving: the napping ghost wakes and waves.
  on('session.receive', async ($, e, next) => {
    if (e.origin.kind === 'task-notification') {
      const now = await $.clock.now()
      await change($, s => {
        s.taskDoneAt = now
      }).catch(() => {})
    }
    return next(e)
  })

  on('session.start', async ($, e, next) => {
    countChanges($)
    await startTheme($).catch(() => {})
    return next(e)
  })
}

/** At the end of a main-loop turn (called from the one `turn.complete` hook). */
export async function noteTurnEnd($: EngineInterface, reason: string, now: number): Promise<void> {
  requestingSince = null
  await change($, s => {
    if (reason === 'error') s.apiErrorAt = now
    if (reason === 'answer') s.apiErrorAt = null
  }).catch(() => {})
  countChanges($)
}

function countChanges($: EngineInterface): void {
  $.vcs
    .status({ path: '.' })
    .then(r => change($, s => {
      s.changes = r.changes?.length ?? 0
    }))
    .catch(() => {})
}
