import { expect, test } from 'claude-code/testing'

const BASE = { plugin: 'rainbow-transcript', viewport: { columns: 100, rows: 40 } } as const

const REPLY = [
  '## Done',
  '',
  'The **theme** is in `~/.claude/themes` and [docs](https://example.com) say so.',
  '',
  '- first item',
  '  - nested *item*',
  '1. numbered',
  '> a quote',
  '',
  '| Name | Value |',
  '|---|---|',
  '| ctx | 42% |',
  '',
  '```python',
  'print(1)',
  '```',
  'after',
].join('\n')

async function mountReply($: any, text: string, id = 'msg_1') {
  return $.ui.mount({
    ...BASE,
    surface: 'terminal',
    component: 'AssistantMessage',
    requestId: id,
    props: { text, isFirstOfReply: true },
  })
}

test('reply text is drawn in many colors and keeps every word', async $ => {
  const ui = await mountReply($, REPLY)
  const texts = await ui.findAll({ type: 'Text' })
  const colors = new Set(texts.map((t: any) => t.props.color).filter(Boolean))
  expect(colors.size).toBeGreaterThan(20)
  const all = texts.map((t: any) => t.text).join('')
  for (const word of ['Done', 'theme', '~/.claude/themes', 'docs', 'first item', 'nested', 'numbered', 'a quote', 'ctx', '42%', 'after']) {
    expect(all).toContain(word)
  }
  // markdown marks are gone, styling is kept
  expect(all).not.toContain('**')
  expect(all).not.toContain('](')
  const bold = texts.filter((t: any) => t.props.bold).map((t: any) => t.text).join('')
  expect(bold).toContain('theme')
  expect(bold).toContain('Done')
  await ui.unmount()
})

test('code fences become a rainbow frame with a Code element', async $ => {
  const ui = await mountReply($, REPLY)
  const code = await ui.find({ type: 'Code' })
  expect(code?.props.source).toBe('print(1)')
  expect(code?.props.language).toBe('python')
  expect(JSON.stringify(await ui.drawn())).toContain('"borderStyle":"round"')
  await ui.unmount()
})

test('tables get box borders and aligned cells', async $ => {
  const ui = await mountReply($, REPLY)
  const all = (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join('')
  expect(all).toContain('┌')
  expect(all).toContain('┼')
  expect(all).toContain('┘')
  await ui.unmount()
})

test('the stripe is still down the left', async $ => {
  const ui = await mountReply($, 'hi')
  expect(JSON.stringify(await ui.drawn())).toContain('▌')
  await ui.unmount()
})

test('a long reply draws quickly', async $ => {
  const long = Array.from({ length: 60 }, (_, i) => `Line ${i} with **some bold** and \`code\` and more words to color here.`).join('\n')
  const started = Date.now()
  const ui = await mountReply($, long, 'msg_long')
  expect(Date.now() - started).toBeLessThan(1500)
  await ui.unmount()
})

test('an unclosed fence while streaming still draws', async $ => {
  const ui = await mountReply($, 'text\n```js\nconst a = 1', 'msg_stream')
  expect((await ui.find({ type: 'Code' }))?.props.source).toBe('const a = 1')
  await ui.unmount()
})

test('tool rows and user messages are striped', async $ => {
  for (const [component, props] of [
    ['UserMessage', { text: 'hi' }],
    ['ToolUse', {}],
  ] as const) {
    const ui: any = await $.ui.mount({ ...BASE, surface: 'terminal', component, requestId: 'x_' + component, props } as never)
    expect(JSON.stringify(await ui.drawn())).toContain('▌')
    await ui.unmount()
  }
})

test('desktop is left alone', async $ => {
  const ui = await $.ui.mount({
    ...BASE,
    surface: 'desktop',
    component: 'AssistantMessage',
    requestId: 'msg_2',
    props: { text: 'plain', isFirstOfReply: true },
  })
  expect(JSON.stringify(await ui.drawn())).not.toContain('▌')
  await ui.unmount()
})
