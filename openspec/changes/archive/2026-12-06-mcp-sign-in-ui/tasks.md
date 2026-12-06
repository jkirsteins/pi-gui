# Tasks

## 1. Test fixtures and scripts

- [ ] 1.1 Add `apps/desktop/tests/helpers/oauth-mcp-server.ts`, the local OAuth MCP server described in design.md (resource and auth server metadata, dynamic registration, approve or deny on authorize, PKCE token endpoint, one tool that records calls). Verify: run `pi mcp login <name>` from the bundled CLI against it with the stub browser in approve mode, then `pi mcp list --json`, from a throwaway script; the server shows `connected`.
- [ ] 1.2 Add the stub browser helper (`open` and `xdg-open` in a temp directory, approve or never mode, records URLs) and the `test:core:mcp-sign-in` and `test:prod:packaged-mcp-status` scripts in `apps/desktop/package.json`. Verify: both scripts exist and run their spec file.

## 2. Running pi's MCP CLI

- [ ] 2.1 In `packages/pi-sdk-driver`, add the function that finds the bundled pi CLI and runs `mcp <args>` with Electron's binary (`ELECTRON_RUN_AS_NODE=1`), a `cwd`, the agent dir, and an abort signal, returning stdout, stderr and the exit code. Add a node test in `packages/pi-sdk-driver/test/` that runs `mcp list --json` against a temp agent dir and parses it. Verify: `pnpm --filter @pi-gui/pi-sdk-driver test`.
- [ ] 2.2 In the main process, add the per-workspace MCP state store (read, single-flight, focus throttle, push to renderer), sign-in (URL parsing from stdout, waiting state, cancel by kill, error from stderr, kill on quit), sign-out, and `canSignOut`; add IPC channels, preload methods, and request validation with a unit test in `apps/desktop/tests/unit/ipc-request-validation.spec.ts`. Verify: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/ipc-request-validation.spec.ts` and `pnpm typecheck`.

## 3. Settings MCP section

- [ ] 3.1 Show each server's state, tool count and error, plus "Check again". Verify: scenarios "settings shows connected, needs sign-in and failed servers" and "check again shows a server that came up as connected".
- [ ] 3.2 Add Sign in with the waiting state (link, copy, Cancel), errors, and Sign out. Verify: scenarios "signing in from settings connects the server and stores the credentials", "cancelling a sign-in leaves the server needing sign-in", "a denied sign-in shows the error on the server row", "signing out removes the credentials and the server needs sign-in again", and "a thread opened before sign-in calls the server tool on its next turn".
- [ ] 3.3 Add English and zh-CN strings for all new text. Verify: `apps/desktop/tests/unit/renderer-copy.spec.ts` passes.

## 4. Sidebar badge

- [ ] 4.1 Add the badge next to Settings at the bottom of the sidebar, opening Settings on MCP servers. Refresh on startup, folder change and focus. Verify: scenarios "sidebar badge counts servers that need attention and opens MCP settings", "sidebar badge is hidden when every server is connected", and "a sign-in done outside the app shows up when the window gains focus".

## 5. Packaged app

- [ ] 5.1 Add `apps/desktop/tests/production/packaged-mcp-status.spec.ts` and make sure the bundled `cli.js` is reachable in the packaged app. Verify: `pnpm --dir apps/desktop run test:prod:packaged-mcp-status`.

## 6. Whole change

- [ ] 6.1 Run `pnpm check` and every scenario's Verified-by command; all pass. Do a real-surface check in the dev app: with the user's real `mcp.json` the badge shows 3, and Sign in opens the real Vercel authorization page and shows the waiting state, then cancel.
