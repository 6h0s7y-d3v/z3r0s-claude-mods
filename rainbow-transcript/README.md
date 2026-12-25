# rainbow-transcript

A very colorful, rainbow-everything terminal for Claude Code.

- **Rainbow replies**: every letter of Claude's replies in a flowing rainbow, a rainbow stripe down the left of each message, and code blocks in rainbow-framed boxes.
- **A pixel ghost** glides across the spinner line while Claude works, its eyes looking where it is heading, trailing thought bubbles, letters, sparks or speed lines depending on what it is doing. It naps above the prompt when idle and wakes when you type.
- **The ghost acts out your session**:
  - it slows and floats lower as the context fills;
  - it sweats at 85% and flashes red while dragging a chain at 90%;
  - it squishes flat while compacting, then pops back with sparkles;
  - it gets drowsy when your quota is nearly used, and spins when the quota resets;
  - it sits under a raincloud when the API has trouble;
  - it waves when a background task finishes;
  - it tosses a coin for every $5 spent;
  - it taps an hourglass before the prompt cache cools;
  - it stacks papers when you have uncommitted changes;
  - it gets scared when a command fails and peeks into permission prompts.
- **A rainbow status line** shows your folder, git branch, model, clock, context %, quota % and cost. Context and quota turn amber, then red, then flash as they fill. It is drawn only when your settings name no `statusLine` command of your own.
- **The Rainbow color theme**: run `/rainbow-theme` once to install it, then pick **Rainbow** in `/theme`.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install rainbow-transcript --marketplace 6h0s7y-d3v/z3r0s-claude-mods
```

Answer `y` to add the marketplace, then pick a scope (user scope turns it on in every session). Then run `/rainbow-theme` and choose **Rainbow** in `/theme`.

From a shell:

```
claude plugin install rainbow-transcript --marketplace 6h0s7y-d3v/z3r0s-claude-mods
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `6h0s7y-d3v/z3r0s-claude-mods`, then Add plugin.

## Needs

- The Claude Code **terminal**. Other surfaces keep their normal look.
- A terminal with **truecolor** and a font with half-block characters (`▀ ▄`), which most modern terminals have.

MIT licensed.
