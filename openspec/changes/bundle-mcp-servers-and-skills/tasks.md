# Tasks

Write each scenario's named test first, see it fail, then make it pass. Commit and push after each scenario that passes.

## 1. Test scripts and helpers

- [x] 1.1 Add `test:core:bundled-mcp` and `test:core:bundled-skills` scripts to `apps/desktop/package.json`, shaped like `test:core:mcp-sign-in`, running `apps/desktop/tests/core/bundled-mcp-servers.spec.ts` and `apps/desktop/tests/core/bundled-skills.spec.ts`
- [x] 1.2 Extend `apps/desktop/tests/helpers/oauth-mcp-server.ts` (without changing current behaviour for existing tests) with options to: issue a refresh token only when the requested scope includes `offline_access`, accept the `refresh_token` grant, expire an access token on demand, and count refresh-token requests

## 2. Bundled MCP server list and registration

- [x] 2.1 Add `chrome-devtools-mcp@1.15.0` (exact) to `apps/desktop` dependencies; add its folder to `asarUnpack` in `electron-builder.yml`
- [x] 2.2 Create `apps/desktop/electron/mcp/bundled-mcp-servers.ts` with the four entries (design D2), including the test-mode replacement through `PI_APP_TEST_BUNDLED_MCP_SERVERS`; unit test `apps/desktop/tests/unit/bundled-mcp-servers.spec.ts` ("the bundled list names the four servers")
- [x] 2.3 Add the `bundled-mcp` built-in extension in `packages/pi-sdk-driver` that registers the switched-on servers with `pi.registerMcpServer`, and wire it into both `session-supervisor.ts` and `runtime-supervisor.ts` through their options
- [x] 2.4 Core test "a thread calls a bundled server tool without an mcp.json"
- [x] 2.5 Core test "an mcp.json server with a bundled server's name replaces it"

## 3. Settings, badge, sign-in, sign-out, refresh

- [x] 3.1 Add `packages/pi-sdk-driver/src/bundled-mcp.ts` with in-process status read, sign-in (with cancel) and sign-out built on pi's runtime module (design D3)
- [x] 3.2 Merge bundled rows into `McpStatusOwner` (origin field, name-clash drop, routing of Sign in / Cancel / Sign out); extend `McpServerStatus` in `contracts/ipc.ts`; cover the merge and routing in `apps/desktop/tests/unit/mcp-status-owner.spec.ts`
- [x] 3.3 Mark bundled rows in `settings-mcp-section.tsx` (with `en` and `zh-CN` strings)
- [x] 3.4 Core tests "a bundled server that needs sign-in shows in settings and the badge", "signing in to a bundled server connects it and stores the credentials", "signing out of a bundled server removes its credentials"
- [x] 3.5 Core test "a bundled server renews an expired access token without a new sign-in"

## 4. Switch

- [x] 4.1 Store the per-server switch in pi-gui user data (default on); IPC to read and set it; switch control on bundled rows
- [x] 4.2 On change: re-read MCP status and reload open threads the way an `mcp.json` change does
- [x] 4.3 Core tests "switching a bundled server off hides it from threads and the badge" and "a switched off bundled server stays off after a restart"

## 5. Chrome DevTools

- [x] 5.1 Core test "a thread reads a local page through the bundled chrome devtools server" (real entry via `PI_APP_TEST_BUNDLED_MCP_SERVERS`, local HTTP page, scripted model)
- [ ] 5.2 Packaged test "packaged app connects the bundled chrome devtools server" in `apps/desktop/tests/production/packaged-mcp-status.spec.ts`, asserting first that the system-only PATH has no `node`, `npm` or `npx`

## 6. Datadog skills from pup

- [ ] 6.1 Add a test helper that puts a stand-in `pup` on PATH which, for `skills install --dir <dir> --type skill`, writes given `SKILL.md` files or exits with given stderr
- [ ] 6.2 At startup, before the first session: find `pup` on the thread PATH, empty `<userData>/pup-skills`, run `pup skills install --dir ... --type skill --yes` with a timeout, keep the state `ok` / `missing` / `failed`; skipped in test mode unless `PI_APP_TEST_PUP=1` (design D6)
- [ ] 6.3 Pass `<userData>/pup-skills` as `additionalSkillPaths` in both supervisors
- [ ] 6.4 Publish the pup state over IPC; sidebar `pup-attention-badge` next to the MCP badge opening Settings > Skills; `pup-skills-notice` in Settings > Skills (with `en` and `zh-CN` strings)
- [ ] 6.5 Core tests in `apps/desktop/tests/core/bundled-skills.spec.ts`: "skills installed by pup show up in settings", "the datadog skills follow the installed pup after a restart", "without pup the sidebar warns and settings says how to install it", "a failing pup install shows its error in the notice", "no pup warning when pup installs the skills", "a user's skill with a pup skill's name replaces it"

## 7. Wrap-up

- [ ] 7.1 Run the repository baseline checks from `docs/ci-baseline.md` (typecheck, lint, existing MCP and skills tests) and make sure existing core tests are unaffected by the bundled list (empty in test mode) and the pup step (skipped in test mode)
- [ ] 7.2 Verify on the real Electron app per `.agents/skills/verify-pi-gui/SKILL.md`: Settings shows the four bundled servers and a thread uses Chrome DevTools
- [ ] 7.3 Mention the bundled servers and skills in `apps/desktop/README.md`
