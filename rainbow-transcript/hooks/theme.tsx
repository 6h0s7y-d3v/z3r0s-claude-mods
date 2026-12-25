import type { EngineInterface, Register } from 'claude-code'

/**
 * The Rainbow color theme travels with the mod as `themes/rainbow.json`.
 * Claude Code reads custom themes from its config folder, so `/rainbow-theme`
 * copies the file there; the person then picks Rainbow in `/theme`.
 */

const COMMAND = 'rainbow-theme'

async function themeTarget($: EngineInterface): Promise<string | null> {
  const config = await $.env.get('CLAUDE_CONFIG_DIR')
  if (config) return `${config}/themes/rainbow.json`
  const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
  return home ? `${home}/.claude/themes/rainbow.json` : null
}

async function isInstalled($: EngineInterface, target: string): Promise<boolean> {
  return $.fs
    .stat(target)
    .then(() => true)
    .catch(() => false)
}

export const registerTheme: Register = on => {
  on('command.run', { command: COMMAND }, async $ => {
    const target = await themeTarget($)
    if (!target) {
      return { text: 'Could not find your Claude Code config folder (no HOME or CLAUDE_CONFIG_DIR).' }
    }
    try {
      const theme = await $.fs.read(`${$.plugin.root}/themes/rainbow.json`)
      await $.fs.write(target, theme)
    } catch (err) {
      return { text: `Could not install the Rainbow theme at ${target}: ${String(err)}` }
    }
    return { text: `Rainbow theme installed at ${target}. Pick "Rainbow" in /theme to turn it on.` }
  })
}

/** Called from the session's start: registers the command, and nudges once a session until installed. */
export async function startTheme($: EngineInterface): Promise<void> {
  await $.command
    .register({ name: COMMAND, description: 'Install the Rainbow color theme, then pick it in /theme' })
    .catch(() => {})
  const target = await themeTarget($)
  if (target && !(await isInstalled($, target))) {
    $.ui.toast('rainbow-transcript: run /rainbow-theme to add the Rainbow colors')
  }
}
