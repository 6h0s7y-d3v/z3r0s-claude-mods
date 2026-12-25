import type { ElementTable, RenderElement, RenderNode } from 'claude-code'

// Draws an assistant reply's markdown with every letter in a flowing rainbow:
// headings, lists, quotes, tables and fenced code, the common shapes a reply
// takes. Anything it does not know is drawn as a plain rainbow paragraph.

type Els = ElementTable<'terminal'>

/** Degrees of hue per visible character: about 40 characters a full rainbow. */
const STEP = 9
/** Characters per colored run; 2 halves the elements and still reads as per-letter. */
const RUN = 2
const LIGHTNESS = 0.66

const INLINE_CODE_FG = '#00f5d4'
const INLINE_CODE_BG = '#2b0f4c'

/** Blues and violets read darker than yellows at one lightness: lift them. */
export function lift(hue: number): number {
  const near = (center: number, width: number) => {
    const d = Math.abs((((hue - center) % 360) + 540) % 360 - 180)
    return Math.exp(-((d / width) ** 2))
  }
  return LIGHTNESS + 0.14 * near(235, 45) + 0.05 * near(355, 30)
}

export function hueHex(hue: number, lightness = lift(hue)): string {
  const h = (((hue % 360) + 360) % 360) / 60
  const c = (1 - Math.abs(2 * lightness - 1)) * 1
  const x = c * (1 - Math.abs((h % 2) - 1))
  const m = lightness - c / 2
  const [r, g, b] =
    h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x]
  const hex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0')
  return `#${hex(r)}${hex(g)}${hex(b)}`
}

/** The running hue, shared by everything in one reply so the gradient flows. */
export type Brush = { hue: number }

type Style = { bold?: boolean; italic?: boolean; underline?: boolean; strikethrough?: boolean }

function paint(els: Els, text: string, brush: Brush, style: Style = {}): RenderNode[] {
  const { Text } = els
  const out: RenderNode[] = []
  let buf = ''
  let visible = 0
  const flush = () => {
    if (buf === '') {
      return
    }
    out.push(
      <Text color={hueHex(brush.hue)} {...style}>
        {buf}
      </Text>,
    )
    brush.hue = (brush.hue + STEP * Math.max(visible, 1)) % 360
    buf = ''
    visible = 0
  }
  for (const ch of text) {
    buf += ch
    if (ch.trim() !== '') {
      visible += 1
      if (visible >= RUN) {
        flush()
      }
    }
  }
  flush()
  return out
}

const INLINE = /\*\*(.+?)\*\*|__(.+?)__|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|~~(.+?)~~|(?<![\w*])\*(?!\s)([^*]+?)\*(?![\w*])|(?<!\w)_(?!\s)([^_]+?)_(?!\w)/g

function inline(els: Els, text: string, brush: Brush, base: Style = {}): RenderNode[] {
  const { Text } = els
  const out: RenderNode[] = []
  let last = 0
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0
    if (at > last) {
      out.push(...paint(els, text.slice(last, at), brush, base))
    }
    const [, bold1, bold2, code, label, , strike, em1, em2] = m
    if (bold1 !== undefined || bold2 !== undefined) {
      out.push(...inline(els, (bold1 ?? bold2) as string, brush, { ...base, bold: true }))
    } else if (code !== undefined) {
      out.push(
        <Text color={INLINE_CODE_FG} backgroundColor={INLINE_CODE_BG} {...base}>
          {code}
        </Text>,
      )
    } else if (label !== undefined) {
      out.push(...paint(els, label, brush, { ...base, underline: true }))
    } else if (strike !== undefined) {
      out.push(...paint(els, strike, brush, { ...base, strikethrough: true }))
    } else {
      out.push(...inline(els, (em1 ?? em2) as string, brush, { ...base, italic: true }))
    }
    last = at + m[0].length
  }
  if (last < text.length) {
    out.push(...paint(els, text.slice(last), brush, base))
  }
  return out
}

/** What a cell shows once its markdown marks are gone: for column widths. */
function shown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1')
    .replace(/\*\*(.+?)\*\*|__(.+?)__/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/~~(.+?)~~/g, '$1')
}

/** Terminal cells a string takes: wide for most emoji and CJK. */
function cells(text: string): number {
  let n = 0
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0
    if (cp === 0xfe0f || cp === 0x200d) {
      continue
    }
    n += cp >= 0x1100 && (cp <= 0x115f || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0x1f300 && cp <= 0x1faff) || cp === 0x2705 || cp === 0x274c || cp === 0x2b50) ? 2 : 1
  }
  return n
}

const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/

function splitRow(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim())
}

function table(els: Els, lines: string[], brush: Brush): RenderElement {
  const { Box, Text } = els
  const rows = lines.filter(l => !TABLE_RULE.test(l)).map(splitRow)
  const cols = Math.max(...rows.map(r => r.length))
  const widths = Array.from({ length: cols }, (_, c) => Math.max(1, ...rows.map(r => cells(shown(r[c] ?? '')))))
  const rule = (l: string, mid: string, r: string) =>
    paint(els, l + widths.map(w => '─'.repeat(w + 2)).join(mid) + r, brush)
  const drawn: RenderNode[] = [<Text>{rule('┌', '┬', '┐')}</Text>]
  rows.forEach((row, i) => {
    const parts: RenderNode[] = []
    widths.forEach((w, c) => {
      const cell = row[c] ?? ''
      parts.push(...paint(els, c === 0 ? '│ ' : ' │ ', brush))
      parts.push(...inline(els, cell, brush, i === 0 ? { bold: true } : {}))
      parts.push(' '.repeat(Math.max(0, w - cells(shown(cell)))))
    })
    parts.push(...paint(els, ' │', brush))
    drawn.push(<Text>{parts}</Text>)
    if (i === 0 && rows.length > 1) {
      drawn.push(<Text>{rule('├', '┼', '┤')}</Text>)
    }
  })
  drawn.push(<Text>{rule('└', '┴', '┘')}</Text>)
  return <Box flexDirection="column">{drawn}</Box>
}

export function codeBox(els: Els, language: string, source: string, seed: number): RenderElement {
  const { Box, Text, Code } = els
  const label = (language || 'code').split('')
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={hueHex(seed)} paddingX={1}>
      <Text bold>
        {label.map((ch, i) => (
          <Text color={hueHex(seed + 40 * (i + 1))}>{ch}</Text>
        ))}
      </Text>
      <Code source={source} language={language || undefined} />
    </Box>
  )
}

const FENCE_OPEN = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/
const BULLET = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/
const QUOTE = /^\s{0,3}>\s?(.*)$/
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/

export function rainbowMarkdown(els: Els, text: string, seed: number): RenderElement {
  const { Box, Text } = els
  const brush: Brush = { hue: seed % 360 }
  const blocks: RenderNode[] = []
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  let blank = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''

    const fence = FENCE_OPEN.exec(line)
    if (fence) {
      const mark = fence[1] ?? '```'
      const body: string[] = []
      i += 1
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith(mark)) {
        body.push(lines[i] ?? '')
        i += 1
      }
      blocks.push(codeBox(els, fence[2] ?? '', body.join('\n'), brush.hue))
      brush.hue = (brush.hue + 60) % 360
      blank = false
      continue
    }

    if (line.trim().startsWith('|') && i + 1 < lines.length && TABLE_RULE.test(lines[i + 1] ?? '')) {
      const rows: string[] = []
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('|')) {
        rows.push(lines[i] ?? '')
        i += 1
      }
      i -= 1
      blocks.push(table(els, rows, brush))
      blank = false
      continue
    }

    if (line.trim() === '') {
      if (!blank && blocks.length > 0) {
        blocks.push(<Text> </Text>)
      }
      blank = true
      continue
    }
    blank = false

    const heading = HEADING.exec(line)
    if (heading) {
      blocks.push(<Text bold>{inline(els, heading[2] ?? '', brush, { bold: true })}</Text>)
      continue
    }

    if (RULE.test(line)) {
      blocks.push(<Text>{paint(els, '─'.repeat(40), brush)}</Text>)
      continue
    }

    const bullet = BULLET.exec(line)
    if (bullet) {
      const indent = (bullet[1] ?? '').replace(/\t/g, '  ').length
      const marker = /\d/.test(bullet[2] ?? '') ? (bullet[2] as string) : indent >= 2 ? '◦' : '•'
      blocks.push(
        <Box flexDirection="row" paddingLeft={indent}>
          <Box flexShrink={0}>
            <Text color={hueHex(brush.hue + 180)} bold>
              {marker + ' '}
            </Text>
          </Box>
          <Box flexGrow={1} flexShrink={1}>
            <Text>{inline(els, bullet[3] ?? '', brush)}</Text>
          </Box>
        </Box>,
      )
      continue
    }

    const quote = QUOTE.exec(line)
    if (quote) {
      blocks.push(
        <Box flexDirection="row">
          <Box flexShrink={0}>
            <Text color={hueHex(brush.hue + 180)}>{'▎ '}</Text>
          </Box>
          <Box flexGrow={1} flexShrink={1}>
            <Text>{inline(els, quote[1] ?? '', brush, { italic: true })}</Text>
          </Box>
        </Box>,
      )
      continue
    }

    blocks.push(<Text>{inline(els, line, brush)}</Text>)
  }

  while (blocks.length > 0 && blank) {
    blocks.pop()
    blank = false
  }
  return <Box flexDirection="column">{blocks}</Box>
}
