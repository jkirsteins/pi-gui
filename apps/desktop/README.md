# Desktop App

Codex-style Electron shell for `pi`, with Playwright E2E coverage organized by test lane.

macOS is the primary desktop UI verification target. Pull-request CI runs the Core suite on Linux under Xvfb and pushes to `main` run it on macOS; Windows CI validates packaging only. The Linux run does not establish native macOS behavior.

## Setup

On macOS the desktop build also builds a Rust addon for the remote bridge, so it needs Rust (`rustup`, with `cargo` in `~/.cargo/bin`). The build adds the `aarch64-apple-darwin` and `x86_64-apple-darwin` targets itself and stops with a message when `cargo` is missing. Other platforms skip the addon.

Install workspace dependencies once:

```bash
corepack enable
pnpm install
```

Build the desktop app:

```bash
pnpm --filter @pi-gui/desktop build
```

Run the app in development:

```bash
pnpm --filter @pi-gui/desktop dev
```

`dev` now runs through `electron-vite`, so renderer edits hot-update in place and Electron `main` / `preload` changes trigger the appropriate reload or restart behavior automatically. The desktop dev launcher also rebuilds the shared workspace packages up front and keeps them in watch mode so Node-side package changes can be picked up without manual rebuilds.

Run the built app locally without packaging:

```bash
pnpm --filter @pi-gui/desktop preview
```

Package a Linux AppImage locally:

```bash
pnpm --filter @pi-gui/desktop run package:linux
```

Package Windows installers locally:

```bash
pnpm --filter @pi-gui/desktop run package:win
```

Unpacked Windows build (faster iteration):

```bash
pnpm --filter @pi-gui/desktop run package:win:dir
```

On Windows, `package:win*` routes through `scripts/package-windows.mjs`, which prefers the ASCII repo-local `tools/pnpm.cmd` shim and redirects `ELECTRON_BUILDER_CACHE` / `LOCALAPPDATA` into `.cache/` under the repo. This avoids electron-builder failures when `pnpm` lives under a non-ASCII `%USERPROFILE%` or when Developer Mode / elevation is unavailable for winCodeSign symlink extraction. Linux and Windows packaging retry GitHub 502/503/504 downloads of Electron and electron-builder binaries (including winCodeSign) up to three times. Cached binaries stay in `ELECTRON_BUILDER_CACHE` (default `.cache/electron-builder` in the repo). CI runners do not keep that cache across jobs, so the retry covers a 504 on a cold runner. Set `ELECTRON_MIRROR` if Electron downloads are flaky in your region.

## Bundled MCP servers and skills

pi-gui adds these to every thread without any `mcp.json` or skills folder of the user's:

- MCP servers (`electron/mcp/bundled-mcp-servers.ts`): `vercel` (asks for `openid offline_access`, so its sign-in renews itself), `cloudflare`, `openrouter`, and `chrome-devtools`, Google's `chrome-devtools-mcp` pinned in `package.json`, unpacked from the asar and run by the app's own executable as Node, with a headless Chrome and a throwaway profile. Each is registered with `pi.registerMcpServer()` and found with `tool_search`. An `mcp.json` server of the same name replaces it. Settings > MCP servers marks them as bundled, signs in and out of them in-process with pi's own MCP classes, and has a switch for each, saved in `ui-state.json`.
- The Datadog `dd-*` skills: at each start, pi-gui runs `pup skills install --type skill` from the PATH threads get into `<userData>/pup-skills` and loads that folder after the user's own skills. Without a working `pup`, a sidebar badge opens Settings > Skills, which says how to install it.

The terminal `pi` CLI sees neither. In test mode the bundled server list is empty unless a test sets `PI_APP_TEST_BUNDLED_MCP_SERVERS`, and the pup step is skipped unless it sets `PI_APP_TEST_PUP=1`.

The `live` lane mixes deterministic runtime integration with opt-in real-provider tests. Real-provider tests require usable provider authentication; deterministic extension tests can run without it.

## Test Lanes

Use the smallest lane that matches the changed surface.

- `core`
  Background-friendly Electron UI coverage. This is the default lane for renderer, sidebar, composer, persistence, settings, skills, and worktree UI behavior.

  ```bash
  pnpm --filter @pi-gui/desktop run test:e2e
  pnpm --filter @pi-gui/desktop run test:e2e:core
  ```

- `live`
  Runtime integration coverage, including local extension fixtures and opt-in real-provider tests. Inspect the selected spec and report skips: a green lane without real requests does not prove a provider conversation.

  ```bash
  pnpm --filter @pi-gui/desktop run test:e2e:live
  ```

- `native`
  macOS OS-surface coverage such as folder pickers, image pickers, and real clipboard paste. This lane is foreground-only and can take focus.

  ```bash
  pnpm --filter @pi-gui/desktop run test:e2e:native
  ```

- `production`
  Opt-in higher-fidelity smokes that stay out of the default fast lanes. Use these for real-auth `live` checks, packaged `.app` launch, and real macOS open-panel coverage.

  ```bash
  pnpm --filter @pi-gui/desktop run test:core:auth-contract
  pnpm --filter @pi-gui/desktop run test:prod:packaged-smoke
  pnpm --filter @pi-gui/desktop run test:prod:applications-relaunch
  pnpm --filter @pi-gui/desktop run test:prod:release-zip-smoke
  pnpm --filter @pi-gui/desktop run test:prod:open-folder-real
  ```

Run core, live, and native together (production, dev, and demo are separate):

```bash
pnpm --filter @pi-gui/desktop run test:e2e:all
```

## Measuring lag

The lag probe records where the UI loses time: event-loop blocks in Electron main and in each renderer, the named work that ran during each block, slow frames, slow key presses and clicks, and the machine load at the time. It is off unless `PI_GUI_LAG_PROBE=1` is set, and it costs at most 1% of main-thread time.

Measure a normal working session (quit pi-gui first; `open` only activates an app that is already running):

```sh
open -a pi-gui --env PI_GUI_LAG_PROBE=1
# work as usual, then quit pi-gui
pnpm --dir apps/desktop run lag-report -- --latest --out lag-report.md
```

Recordings are written to `~/Library/Application Support/pi/lag-probe/` (one JSONL file per run, the newest 20 are kept). `lag-report` also takes recording files or workload output folders; several runs get one row each and medians. The report lists `Probe overhead` and marks it `OVER BUDGET` above 1%. The report of one recording has a Startup section that gives each startup milestone's time from process start and the blocks before the window was shown. Main times runtime messages as `runtime.receive:<kind>` and records garbage collection pauses as `gc:<kind>`, and the report has a garbage collection line for main. Main times invoke reply encoding as `ipc.encode:<channel>` and the full state copy as `state.copy`. Incoming message decoding is not tagged, because Electron gives no hook for it.

For a repeatable measurement, run the scripted workload. It uses a local scripted model (no provider, no cost), refuses to start on a busy machine unless `--force` is given (the report is then marked noisy), runs 3 times by default and writes `run-<n>/` folders and one `report.md`:

```sh
pnpm --dir apps/desktop run perf:lag-workload -- --force --runs 3 --size full --label before-task-147
```

`--size smoke` is a short run for checks. The output folder defaults to `apps/desktop/lag-results/<timestamp>-<label>/`; pass `--out <folder>` to choose it. Each run keeps its Playwright output in `run-<n>/playwright/`. `--extension <path>` (repeatable) copies a pi extension into each run's temporary agent folder, and `apps/desktop/scripts/lag-probe/extensions/block-on-new-thread.ts` is a test extension that blocks each thread start for `PI_GUI_BLOCK_EXTENSION_MS` ms (default 1000).

`lag-compare` compares two workload output folders (or run folders or recordings): `pnpm --dir apps/desktop run lag-compare -- <before folder> <after folder> --out compare.md`. To print the comparison to standard output, add `--silent` so pnpm prints no banner: `pnpm --silent --dir apps/desktop run lag-compare -- <before folder> <after folder>`. It gives the per-tag, untagged, total and slow interaction changes for main and the renderer, uses the median of each side's runs, and says when a side was noisy.

## Marketing media

The root commands own published marketing outputs:

- `pnpm marketing:media` records the README and pi-gui.com media in
  `apps/website/public/media/`: the hero video and poster, and light and dark stills of the thread
  list, review, terminal and command palette. It runs
  [`scripts/product-media/capture.media.ts`](scripts/product-media/capture.media.ts), which drives
  a real agent run on Linux in its own 2x Xvfb display and records it with ffmpeg. The run
  needs `PI_GUI_MARKETING_PROVIDER`, `PI_GUI_MARKETING_MODEL` and `PI_APP_REAL_AUTH_SOURCE_DIR` (the
  pi agent directory holding `auth.json`); only the selected provider's saved credentials are
  copied, into a private temporary directory, and that copy is deleted afterwards. If pi refreshes an OAuth
  token during the run, the refreshed token is not written back, so a provider that rotates refresh
  tokens may ask you to sign in again; an API key avoids that. Install Inter and
  JetBrains Mono first so Linux captures match the macOS fonts.
- `pnpm marketing:capture` writes the three Remotion inputs in
  `video/public/captures/`. The parallel-session capture starts two threads with initial prompts and
  requires both sessions to report `running` before recording or publishing the clip. The command
  submits real prompts, so it fails unless
  `PI_GUI_MARKETING_ALLOW_PROVIDER_ENV=1`, `PI_GUI_MARKETING_PROVIDER`, and
  `PI_GUI_MARKETING_MODEL` explicitly select the provider environment to use.
- `pnpm marketing:render` consumes those clips and renders `video/out/pi-showcase.mp4`.

[`scripts/marketing-assets.json`](../../scripts/marketing-assets.json) is the producer-to-consumer
manifest. Preserve existing media and capture evidence. For a proof run, set
`PI_GUI_MARKETING_STAGE_DIR` to an empty directory so capture commands write the same output tree
there without replacing tracked media. The product media capture scrubs ambient provider
credentials and retains its profile, workspaces and raw recording under
`.artifacts/marketing/product-media/`.
Showcase capture writes an empty auth file, does not copy ambient credentials, and retains its
synthetic profiles and frames under `.artifacts/marketing/showcase-captures/`.

For the macOS Core run on `main`, use:

```bash
pnpm --filter @pi-gui/desktop run test:e2e:ci:mac
```

Linux CI also validates packaging via:

```bash
pnpm --filter @pi-gui/desktop run package:linux
pnpm --dir apps/desktop run verify:packaged-runtime-deps:linux
```

Windows release CI validates packaging via:

```bash
pnpm --filter @pi-gui/desktop run package:win:dir
pnpm --dir apps/desktop run verify:packaged-runtime-deps:windows
```

## What A Passing Check Proves

`pnpm check` at the repository root proves the static/unit baseline described in [CI baseline](../../docs/ci-baseline.md), not Electron, provider, or native behavior. Core Electron specs can use fixtures and injected events. Report fixture-backed Electron, deterministic runtime integration, real-provider conversation, native OS, and packaged-artifact evidence separately.

For a visible send/stream/tool/restart journey without injected assistant events, use the checked-in [verify-pi-gui skill](../../.agents/skills/verify-pi-gui/SKILL.md). Its no-provider settings smoke proves navigation and preference persistence only. Missing auth blocks conversation proof; skipped specs are not passes.

## Focus And Foreground Rules

- `core` and most `live` scripts set `PI_APP_TEST_MODE=background` for you. Agents normally should not set that env var manually.
- `native` scripts set `PI_APP_TEST_MODE=foreground` for you and may steal focus.
- If a native test fails, rerun it with a clean foreground window before assuming the product is broken.
- Picker tests rely on macOS Accessibility/UI scripting. If folder or image picker automation cannot type into the dialog, check system Accessibility permissions first.
- `production` open-panel coverage also relies on macOS Accessibility/UI scripting and should be run with the app kept frontmost.

## Playwright Vs Computer Use

Prefer the repo lanes first. They are deterministic, scriptable, and the right source of truth for normal development and CI.

- Use `core` when the behavior lives inside the Electron window and should stay background-friendly.
- Use `live` for runtime integration; select and enable real-provider specs when the behavior depends on an actual model run.
- Use `native` or `production` when the surface is a real macOS dialog, picker, clipboard path, installed `.app`, or packaged release artifact.

Use manual Computer Use smoke only as a complement, not a replacement.

- The reason to use Computer Use is product confidence, not determinism. It is useful when you want to see the real installed app behave correctly while minimizing disruption to the laptop.
- Keep Playwright as the primary regression signal. Computer Use should not replace lane coverage for `core`, `live`, `native`, or `production`, and it should not become a hidden repo dependency.
- Treat real open-folder and native file-picker checks in Computer Use as best-effort smoke coverage unless the workflow is explicitly being validated there.

## Targeted Commands

Use a targeted script while iterating.
Rerun the matching lane before closing for `core` and `live`.
For `native`, rerun the targeted native spec by default and expand to `test:e2e:native` only when the change touches shared native helpers, multiple native specs, or lane-wide native behavior.

```bash
pnpm --filter @pi-gui/desktop run test:core:worktrees
pnpm --filter @pi-gui/desktop run test:core:persistence
pnpm --filter @pi-gui/desktop run test:live:tool-calls
pnpm --filter @pi-gui/desktop run test:core:clipboard-paste
pnpm --filter @pi-gui/desktop run test:native:open-folder
pnpm --filter @pi-gui/desktop run test:core:attach-image
pnpm --filter @pi-gui/desktop run test:core:auth-contract
pnpm --filter @pi-gui/desktop run test:core:mcp-sign-in
pnpm --filter @pi-gui/desktop run test:core:bundled-mcp
pnpm --filter @pi-gui/desktop run test:core:bundled-skills
pnpm --filter @pi-gui/desktop run test:prod:packaged-smoke
pnpm --filter @pi-gui/desktop run test:prod:packaged-mcp-status
pnpm --filter @pi-gui/desktop run test:prod:applications-relaunch
pnpm --filter @pi-gui/desktop run test:prod:release-zip-smoke
pnpm --filter @pi-gui/desktop run test:prod:open-folder-real
```

For real-auth `live` specs, opt in explicitly:

```bash
PI_APP_REAL_AUTH=1 PI_APP_REAL_AUTH_SOURCE_DIR=/absolute/path/to/agent \
  pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/live/submit-run.spec.ts

PI_APP_REAL_AUTH=1 PI_APP_REAL_AUTH_SOURCE_DIR=/absolute/path/to/agent \
  pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/live/tool-calls.spec.ts
```

For dev-loop verification, use:

```bash
pnpm --filter @pi-gui/desktop run test:dev:reload
```

That spec launches the app in development mode, edits isolated probe modules for renderer/Electron/shared-package wiring, and proves the running window picks up the changes.

## Test Conventions

- Shared helpers live in [`tests/helpers/electron-app.ts`](./tests/helpers/electron-app.ts). Extend them instead of adding another Electron harness.
- Prefer real clicks, typing, keyboard shortcuts, and visible assertions.
- Avoid direct IPC shortcuts for visible behavior unless the user surface does not exist yet. If you must use one, document why the surface gap exists.
- `pasteTinyPng()` drives the renderer paste handler directly and is appropriate for background-safe coverage.
- `pasteTinyPngViaClipboard()` writes an image to the Electron clipboard and sends the platform paste shortcut through main with `webContents.sendInputEvent`, so main's `before-input-event` handles it. It runs in background core coverage. Playwright `press` does not reach that handler.
- `tests/production/real-auth-contract.spec.ts` proves the default non-real-auth path still seeds a temporary fake-auth agent dir and keeps real-auth coverage opt-in.
- `tests/production/packaged-smoke.spec.ts` proves the packaged `.app` bundle launches and can start a thread through the real UI.
- `tests/core/mcp-sign-in.spec.ts` runs a local OAuth MCP server and a stub browser (`open` and `xdg-open` scripts first on PATH) against the real app: Settings state, Sign in, Cancel, Sign out and the sidebar badge, with no network.
- `tests/core/bundled-mcp-servers.spec.ts` covers the bundled MCP servers against local OAuth servers, a scripted model and the real Chrome DevTools server: threads, the `mcp.json` override, Settings, sign-in, sign-out, token refresh and the switch.
- `tests/core/bundled-skills.spec.ts` puts a stand-in `pup` on PATH (`tests/helpers/stub-pup.ts`), or none, and checks the Datadog skills, the pup badge and the Settings notice.
- `tests/production/packaged-mcp-status.spec.ts` proves the packaged app reads MCP server state through its bundled pi, with no `pi` on the PATH, and runs the bundled Chrome DevTools server with no `node`, `npm` or `npx` on it.
- `tests/production/applications-relaunch.spec.ts` proves an installed copy under `/Applications` launches and relaunches with persisted state.
- `tests/production/release-zip-smoke.spec.ts` proves the packaged release ZIP can be extracted to a temp download-style path and launched through the real UI before publish.
- `tests/production/open-folder-real.spec.ts` proves the real macOS open panel can add a workspace through the empty-state button.

## Lane Map

- `tests/core`: deterministic in-window behavior
- `tests/live`: deterministic runtime integration and opt-in real-provider behavior
- `tests/native`: macOS OS-surface behavior
- `tests/production`: opt-in higher-fidelity smokes kept out of the default lane globs

Future agents should start by reading this file, `apps/desktop/tests/AGENTS.md`, and the scripts in `apps/desktop/package.json`.
