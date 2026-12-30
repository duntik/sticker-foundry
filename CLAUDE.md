# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**Sticker Foundry** turns images into die-cut stickers, lays them out on roll stock, and prints and kiss-cuts them on a **UniNet iColor 250 / Primera LX610**. It replaces Intel-only vendor software that stops working when Rosetta is removed. It's an Electron, React and TypeScript app, GPL-3.0-or-later, by Meezer, LLC (`com.meezer.stickerfoundry`).

Read these before non-trivial work:

- `docs/ARCHITECTURE.md`: how the pieces fit together (core boundary, IPC, sticker pipeline, layout, projects, job sending).
- `docs/PROTOCOL.md`: the printer job format, page limits and the calibration model.
- `docs/AI_AGENTS.md`: the MCP server and its tools.
- `docs/BUILDING.md`: packaging, the ad-hoc dmg and notarization.
- `CONTRIBUTING.md`: PR expectations and the printer-safety rules.

## Commands

```sh
npm run dev              # electron-vite dev with HMR
npm test                 # vitest unit tests (test/**/*.test.ts)
npx vitest run test/core/pack.test.ts         # one test file
npx vitest run -t "findQueues"                # tests matching a name
npm run typecheck        # node + web tsconfigs
npm run lint
npm run build            # typecheck + electron-vite build → out/
npm run e2e              # build, then Playwright against out/main/index.js (serial, 1 worker)
npx playwright test -g "no printer"           # one e2e test (needs a current `npm run build`)
npm run dist:adhoc       # ad-hoc signed arm64 dmg (installs via Privacy & Security → Open Anyway)
npm run dist             # Developer ID signed + notarized dmg
npm run dist:win         # Windows x64 installer (run on Windows)
```

Hardware CLIs (`src/cli/`, run with tsx). They only write job files unless given `--send` (`src/cli/sendGate.ts`): `npm run icolor-cut -- --rect x,y,w,h`, `npm run send-sample`, `npm run icolor-regtest -- --length-in 2`. `npm run icolor-queues` lists the Windows queues and never sends.

Prettier: no semicolons, single quotes, width 100, no trailing commas.

## Rules that aren't obvious from the code

- `src/core/` must not import `electron`, `fs`, `child_process` or `usb`. It runs in the renderer, a Web Worker, main and the CLIs.
- A new IPC call touches four places: `src/shared/api.ts` (`IcolorApi`, `IPC`), `src/preload/index.ts`, `src/main/ipc.ts` and the handler.
- Every text the user sees goes through `t()` from `src/core/i18n`, with its key in **all** the language files there (`docs/TRANSLATING.md`; a test checks). Call it while rendering or handling, never at module level, or it won't follow a language switch. CLI output, logs and internal checks stay English.
- `src/main/mcp.ts` runs under plain Node: nothing it imports may import `electron`, and nothing may write to stdout but the MCP transport.
- AI agent tools (`src/shared/agentTools.ts`) never set knife or calibration values and never send a job; `request_print` waits for the user's click.
- Project schema changes go through `migrate()` in `src/core/project/schema.ts`.
- "Unsaved" is the reference comparison `project !== savedProject`; snapshots are immutable.
- Running with no printer is a supported state. The e2e suite covers it with `launch({ CUPS_SERVER: '/nonexistent/cups.sock', ICOLOR_QUEUE: 'no such queue' })`.
- Print through `src/main/printing.ts`, never `cups.ts` or `winspool.ts` directly.
- Call `/usr/bin/lp` and `/usr/bin/lpstat` by absolute path.
- `lp` splits `-o` values on spaces, so driver option values must stay on the allow-lists in `src/core/printer/device.ts`.

## Hardware safety

- **Anything that moves the printer (print, cut, cut-off) runs only after asking the user**, who has to be at the printer with stock loaded. Running a CLI without `--send` (it only writes files) is fine without asking.
- Device bytes come only from what's documented in `docs/PROTOCOL.md` and observed from the vendor software's own jobs. Never guess bytes.
- Never commit vendor files (drivers, ICC profiles, colour tables) or raw captures from vendor software.
- Hand-run CLIs log through `src/cli/log.ts`: cyan step, green ok, yellow warn, red error. They end with `log.summary([...])`, a plain-text block for pasting back.

## Conventions

- Commits have a subject and a body only, with no AI attribution trailer.
- User-facing copy is plain language and says what to do next.
