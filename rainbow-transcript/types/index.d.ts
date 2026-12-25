export type Tick = number

/** What the ghosts act out besides the turn: see hooks/signals.tsx. */
export type Signals = {
  ctx: number | null
  quota: number | null
  usd: number | null
  cacheExpiresAt: number | null
  compacting: boolean
  poppedAt: number | null
  refreshedAt: number | null
  coinAt: number | null
  coinUsd: number
  taskDoneAt: number | null
  apiErrorAt: number | null
  changes: number
  quotaByKind: Record<string, number>
}

declare module 'claude-code' {
  interface PluginState {
    'rainbow-transcript': { tick: Tick; napTick: Tick; wokeAt: number; signals: Signals }
  }
}
