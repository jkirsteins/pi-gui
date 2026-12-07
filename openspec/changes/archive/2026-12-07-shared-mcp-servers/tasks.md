# Tasks

## 1. The hub, tested in-process

- [x] 1.1 Write `apps/desktop/tests/helpers/pid-mcp-server.mjs` (design 11): a stdio MCP server with `whoami` (returns its pid), `crash` (exits before answering), instructions, one resource, and an extra tool when `PID_MCP_EXTRA_TOOL=1`.
- [x] 1.2 Write `apps/desktop/tests/unit/mcp-hub.spec.ts` first, with a fake clock and the fixture, naming every unit test exactly as the `mcp-hub.spec.ts` scenarios in `specs/shared-mcp-servers/spec.md`. Drive the hub with `pi-mcp`'s `McpClient` over `StreamableHttpTransport`, as pi does. Verify the tests fail.
- [x] 1.3 Add `@earendil-works/pi-mcp` at the version pi uses (1.8.0) to `apps/desktop/package.json` dependencies and to `requiredPackages` in `apps/desktop/scripts/assert-packaged-runtime-deps.mjs`.
- [x] 1.4 Add `apps/desktop/electron/mcp/hub/mcp-hub.ts` with `createMcpHub(options)` (design 1, 2, 6, 7, 8, 9):
  - `127.0.0.1` only, token check before routing (401), unknown route or session id 404, no CORS headers;
  - `initialize`, `ping` and `tools/list` from saved answers in `servers.json`, keyed by name and fingerprint; `GET` event stream per session;
  - one copy per route on first use through `McpClient` and `StdioTransport`, shared by concurrent first uses, with the request cancelled when the session drops it;
  - a list-reading copy when no answers are saved, stopped after saving;
  - `tools/list_changed` to every connected session of a server whose list changed;
  - `sweepIdle()` with the injected clock and `MCP_SERVER_IDLE_MS = 600_000`, never stopping a copy with a request in flight; `expireIdle()`; `stop(name)`;
  - the app's executable replaced by `process.execPath`;
  - waiting requests of an exited copy failed with `MCP server "<name>" exited before it answered`;
  - an `onCopies` callback on every start and stop.
    Verify every `mcp-hub.spec.ts` scenario command passes.

## 2. Main's side and the driver

- [x] 2.1 Write `apps/desktop/tests/unit/shared-mcp-servers.spec.ts` first with "scope keys group sessions by app, project and thread" and "main accepts only the backlog offer". Verify they fail.
- [x] 2.2 Add `apps/desktop/electron/mcp/hub/mcp-hub-entry.ts` (the `parentPort` wrapper of design 1) as a second input, `mcp-hub`, in `apps/desktop/electron.vite.config.mjs`. Verify `pnpm --dir apps/desktop build` emits `out/main/mcp-hub.js`.
- [x] 2.3 Add `apps/desktop/electron/mcp/shared-mcp-servers.ts` (design 2, 3, 5, 8, 9, 10, 11): token, start and restart of the hub utility process with the kept port and a 1-second delay, the route table and `scopeKey()`, `sharedMcpServer(request)` for bundled servers and offers (design 4, 5), `statusConfig(name)`, `stop(name)`, the mirror of copies, kill on quit, and the test hooks `mcpServers()`, `expireIdleMcpServers()` and `mcpHub()` under `PI_APP_TEST_MODE` only. Verify both `shared-mcp-servers.spec.ts` scenario commands pass.
- [x] 2.4 In `apps/desktop/electron/mcp/bundled-mcp-servers.ts`, add `scope` to definitions (`chrome-devtools`: `thread`), let test definitions set it (default `thread`), and strip it before the config reaches pi. Verify the existing unit tests "the bundled list names the four servers" and "test mode replaces the list with the test's servers" still pass, extended to check the scope.
- [x] 2.5 Write `packages/pi-sdk-driver/test/bundled-mcp-extension.test.mts` with "an offer on the event bus is accepted with the address main gives and left alone when main declines". Then add the driver option `sharedMcpServer` and change `bundledMcpExtension` (design 4, 5): entries with a `url` still register in the factory; for entries with a `scope` it asks `sharedMcpServer({ name, session })` in `session_start` and registers the address; its event-bus listener passes `pi-gui:shared-mcp-server` offers to `sharedMcpServer({ name, offer })` and calls `accept` before it returns. Verify the scenario command passes and `pnpm --filter "@pi-gui/pi-sdk-driver..." run test` passes.
- [x] 2.6 Wire it in `main.ts` and `apps/desktop/electron/application/app-store.ts`: start the shared servers before the store opens sessions, pass `sharedMcpServer` to the driver, point `readBundledMcpStatus` for local servers at the status route, and send `stop(name)` from `setBundledMcpServerEnabled` when a server is switched off. Verify `pnpm --dir apps/desktop typecheck` and `pnpm check:architecture` pass.

## 3. The lifecycle offer

- [x] 3.1 Write `plugins/lifecycle/test/backlog-mcp.test.ts` with the fake-`pi` harness the other lifecycle tests use and the three tests named in the spec: "the backlog server goes through the shared MCP hub when the offer is accepted", "without an accepted offer the backlog server is registered as the local command" and "a failed hub address falls back to the local backlog command". Verify they fail.
- [x] 3.2 Change `registerBacklog` in `plugins/lifecycle/extensions/lifecycle.ts` to emit the offer first (design 5) and register the local command only when nobody accepts or the address fails. Do not import anything from pi-gui. Verify the three scenario commands pass, and `node --test "plugins/lifecycle/test/**/*.test.ts"` passes.

## 4. Real-surface proof

- [x] 4.1 Add the script `test:core:shared-mcp` to `apps/desktop/package.json`: `pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/shared-mcp-servers.spec.ts`.
- [x] 4.2 Write `apps/desktop/tests/core/shared-mcp-servers.spec.ts` with every core test named in the spec. Use the scripted OpenAI server, the pid fixture with `app` and `project` scope through `PI_APP_TEST_BUNDLED_MCP_SERVERS`, and the real bundled `chrome-devtools` for the browser and Dock tests. Read copies and the hub with the test hooks, never with sleeps. The Dock test reads `lsappinfo` and is skipped only on platforms other than macOS, which have no Dock. Verify each `test:core:shared-mcp` scenario command passes.
- [ ] 4.3 Verify the existing scenarios listed in the spec still pass with their commands: the four `test:core:bundled-mcp` ones, the `test:core:mcp-thread-card` one, and `test:prod:packaged-mcp-status`, which also proves the hub entry and `pi-mcp` load from the packaged app. Then verify `pnpm --dir apps/desktop run verify:packaged-runtime-deps` passes.

## 5. Docs and integration

- [x] 5.1 Add an "MCP hub" row to the owner table in `docs/architecture.md` (responsibility: pi-gui's local MCP servers once per scope; interface: a loopback address with an access token per route, routes defined only by main) and a short paragraph on scopes, the saved answers in `mcp-hub/servers.json`, and that `mcp.json` and remote servers are unchanged. Verify `pnpm format:check` passes.
- [x] 5.2 Run `openspec validate shared-mcp-servers --strict`, `pnpm check` and the full core suite `pnpm --dir apps/desktop run test:e2e:core`. Fix every failure. Then run every scenario command of this change once more and confirm each exits 0.
- [x] 5.3 Run the desktop flows from `.agents/skills/verify-pi-gui/SKILL.md` on the real Electron surface with a real provider: send, stream, threads, tools, stop, drafts and restart. Then open several threads in one project with the lifecycle on, use the backlog and the browser from two of them, and record in the pull request: the number of `backlog mcp start` and `chrome-devtools-mcp` processes under the app, the hub process, and that the Dock shows no extra icon.
