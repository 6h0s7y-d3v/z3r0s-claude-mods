import type { Register } from 'claude-code'

import { registerExtras } from './extras'
import { registerSignals } from './signals'
import { registerStatusLine } from './statusline'
import { registerTheme } from './theme'
import { codeBox, rainbowMarkdown } from './rainbow-markdown'

// The same red-to-pink run as the Rainbow theme and the status line.
const RAINBOW = [
  '#ff1744', // red
  '#ff9100', // orange
  '#ffea00', // yellow
  '#00e676', // green
  '#00e5ff', // cyan
  '#2979ff', // blue
  '#651fff', // indigo
  '#d500f9', // violet
  '#ff5fd7', // pink
] as const

// A bar is stripes of BAND rows per color, long enough for a tall block; the
// absolute Box it sits in is cut to the block's own height.
const BAND = 2
const BANDS = 120
const GLYPH = '▌'

const STRIPE = Array.from({ length: BAND }, () => GLYPH).join('\n')

// FNV-1a: a row keeps its colors across redraws, and neighbours differ.
function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export const register: Register = (on, options) => {
  registerExtras(on, options)
  registerSignals(on, options)
  registerStatusLine(on, options)
  registerTheme(on, options)

  const bar = (Box: any, Text: any, id: string) => {
    const start = hash(id) % RAINBOW.length
    const stripes = []
    for (let i = 0; i < BANDS; i++) {
      const color = RAINBOW[(start + i) % RAINBOW.length] ?? RAINBOW[0]
      stripes.push(<Text color={color}>{i + 1 < BANDS ? STRIPE + '\n' : STRIPE}</Text>)
    }
    return (
      <Box position="absolute" top={0} bottom={0} left={0} width={1} overflow="hidden">
        <Text>{stripes}</Text>
      </Box>
    )
  }

  // Replies: every letter in a flowing rainbow, with the stripe down the left.
  // A summary block, or a reply the renderer trips on, keeps the engine's row.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }
    const els = $.ui.resolve(e)
    const { Box, Text } = els
    let body
    if (e.props.isSummary) {
      body = await next(e)
    } else {
      try {
        body = rainbowMarkdown(els, e.props.text, hash(e.requestId) % 360)
      } catch {
        body = await next(e)
      }
    }
    return (
      <Box flexDirection="column" paddingLeft={2}>
        {bar(Box, Text, e.requestId)}
        {body}
      </Box>
    )
  })

  // Your messages and tool rows: the stripe alone, around the engine's row.
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }
    const row = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" paddingLeft={2}>
        {bar(Box, Text, e.requestId)}
        {row}
      </Box>
    )
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }
    const row = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" paddingLeft={2}>
        {bar(Box, Text, e.requestId)}
        {row}
      </Box>
    )
  })

  // Any code block the engine still draws (one the reply renderer fell back
  // on): the same rainbow frame and label.
  on('ui.render', { component: 'CodeBlock' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || !e.props.isClosed) {
      return next(e)
    }
    const key = e.props.language + '\u0000' + e.props.source
    return codeBox($.ui.resolve(e), e.props.language, e.props.source, hash(key) % 360)
  })
}
