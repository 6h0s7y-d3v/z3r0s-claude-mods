import { expect, test } from 'claude-code/testing'

const BASE = { plugin: 'rainbow-transcript', surface: 'terminal', viewport: { columns: 100, rows: 40 } } as const

test('the spinner word is drawn letter by letter in rainbow, with elapsed time', async ($, on) => {
  on('clock.now', () => ({ value: 5000 }) as never)
  const ui = await $.ui.mount({
    ...BASE,
    component: 'Spinner',
    requestId: 'main',
    props: { word: 'Sauteing', message: null, suffix: '…', mode: 'responding' },
  })
  const texts = await ui.findAll({ type: 'Text' })
  const all = texts.map(t => t.text).join('')
  expect(all).toContain('Sauteing…')
  expect(all).toMatch(/\(\d+s · esc to interrupt\)/)
  const letters = texts.filter(t => t.text.length === 1 && /[a-z]/i.test(t.text))
  expect(new Set(letters.map(t => t.props.color)).size).toBeGreaterThan(5)
  await ui.unmount()
})

test('a message overrides the word', async ($, on) => {
  on('clock.now', () => ({ value: 5000 }) as never)
  const ui = await $.ui.mount({
    ...BASE,
    component: 'Spinner',
    requestId: 'main2',
    props: { word: 'Sauteing', message: 'Compacting', suffix: '…', mode: 'requesting' },
  })
  const all = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('')
  expect(all).toContain('Compacting…')
  expect(all).not.toContain('Sauteing')
  await ui.unmount()
})

test('the welcome banner draws block letters and the session facts', async $ => {
  const ui = await $.ui.mount({
    ...BASE,
    component: 'Welcome',
    requestId: 'welcome',
    props: { version: '2.1.358', model: 'Opus 5.5', plan: 'Claude Max', cwd: '~/projects', agent: null, isLive: true },
  })
  const all = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('')
  expect(all).toContain('█')
  for (const s of ['v2.1.358', 'Opus 5.5', 'Claude Max', '~/projects']) {
    expect(all).toContain(s)
  }
  await ui.unmount()
})

test('a narrow terminal gets a one-line title', async $ => {
  const ui = await $.ui.mount({
    ...BASE,
    viewport: { columns: 50, rows: 30 },
    component: 'Welcome',
    requestId: 'welcome2',
    props: { version: '2.1.358', model: 'Opus 5.5', plan: 'Claude Max', cwd: '', agent: null, isLive: true },
  })
  const all = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('')
  expect(all).not.toContain('█')
  expect(all).toContain('Claude Code')
  await ui.unmount()
})
