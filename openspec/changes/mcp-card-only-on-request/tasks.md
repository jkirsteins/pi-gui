## 1. Remove the guess

- [x] 1.1 In `apps/desktop/tests/core/mcp-use-hold.spec.ts`, write "calls that only mention a signed-out server run at once" from its scenario. Give `setUp` the bundled servers "srv" and `other: { url, exposure: "direct" }` (`startOAuthMcpServer({ requireSignIn: false })`), and put `defaultTools: ["+codemode"]` in the test's `settings.json`. See it fail: the run is held at the first call.
- [x] 1.2 Remove the code in Decision 1's table and simplify the hold as in Decision 2. See the new test pass.
- [x] 1.3 Delete `apps/desktop/tests/unit/mcp-use.spec.ts` (it tests only `callNamesServer`) and the test "a call that names no server runs, a held call gets the block text" in `packages/pi-sdk-driver/test/mcp-attention.test.mts`. Remove `wait` from the hosts in that file, and in "request_mcp_server is always declared ..." assert that the extension has no `tool_call` handler.

## 2. Tests that started a wait by naming a server

- [x] 2.1 In `mcp-use-hold.spec.ts`, delete "a call that names a server needing sign-in waits on the card and sign in continues the run" and "skip on a waiting call tells the agent the server is unavailable"; the `request_mcp_server` tests cover both. Move the first one's last check (no waiting note after the sign-in) to "request_mcp_server waits on the card and sign in continues the run". Start "stop ends a run that waits on the card" with `requestThenEcho`. Remove `searchThenEcho` and the `request` argument of `startWaitingOnSrv`.
- [x] 2.2 In `apps/desktop/tests/unit/mcp-thread-cards.spec.ts`, replace each `holdForUse` with `holdForRequest` and the server's name. Where a test compares the answer, expect the request's text.
- [x] 2.3 In `apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`, script the model to call `request_mcp_server` for "srv", then `tool_search` with "echo", then `mcp__srv__echo`.
- [x] 2.4 In `apps/desktop/tests/production/ios-app.spec.ts`, script "the simulator app continues a helper's run without an MCP server" to call `request_mcp_server` for "srv" in place of `tool_search`. Run that test once: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app continues a helper's run without an MCP server"`.

## 3. The eval

- [x] 3.1 Write `apps/desktop/tests/unit/mcp-request-eval.spec.ts` with "the verdict fails missed and stray requests and never passes runs that did not happen" from its scenario. See it fail. Write `apps/desktop/scripts/mcp-request-eval/verdict.ts` (Decision 3).
- [x] 3.2 Write `run.mts` and the script `eval:mcp-request` (Decision 3). Try it with one model and one task first. Then run the whole eval once. If it exits 2 because of a usage limit, report it to the lead and stop. If it exits 1, report the failing runs before changing any wording.
- [x] 3.3 Add one line on the command to `apps/desktop/tests/AGENTS.md`: when to run it (after a change to the note, the tool description or the servers' descriptions), that it uses real accounts, and that CI does not run it.

## 4. Finish

- [x] 4.1 Search `apps`, `packages` and `docs` for `callNamesServer`, `holdForUse`, `mcpUse.wait`, `McpUseRequest` and `McpUseAnswer`: none is left. Run `pnpm check` and the scenario checks. Commit and push.

## Scenario checks

### mcp-sign-in

#### Only a request makes a run wait for an MCP server

- Calls that only mention a signed-out server run at once: `pnpm --dir apps/desktop run test:core:mcp-use-hold apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`
  (about 8 min)

#### Real models ask for the servers they need and for no others

- Three models ask when they need a server and stay quiet when they do not: `pnpm --dir apps/desktop run eval:mcp-request`
  (about 3 min, expensive: 57 short runs of real models on the user's Claude and ChatGPT subscriptions)
- The command does not pass on missed requests, stray requests or runs that did not happen: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-request-eval.spec.ts`
  (about 10 s)

#### The agent can ask for a server that needs attention

- The request tool waits and Sign in continues the run: `pnpm --dir apps/desktop run test:core:mcp-use-hold apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`
  (about 8 min)
- Skip answers the request tool: `pnpm --dir apps/desktop run test:core:mcp-use-hold apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`
  (about 8 min)
- Check again answers the request tool for a failed server: `pnpm --dir apps/desktop run test:core:mcp-use-hold apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`
  (about 8 min)
- Stop ends a waiting run: `pnpm --dir apps/desktop run test:core:mcp-use-hold apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`
  (about 8 min)
- A request for a server with no open row or an unknown name answers at once: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-thread-cards.spec.ts`
  (about 5 s)

#### A thread whose run waits for an MCP server needs the user

- A wait starts once, follows its row and ends with its hold: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-thread-cards.spec.ts`
  (about 5 s)
- A waiting thread has the waiting mark and its parents too: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts -g "a thread waiting for an MCP server has the waiting mark and so do its parents"`
  (about 10 s)

#### A sign-in started on the phone is finished on the Mac

- A sign-in on the phone continues the waiting run: `pnpm --dir apps/desktop run test:core:mcp-use-hold apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`
  (about 8 min)
- A bundled server signs in from the phone without the Mac's browser: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-phone-sign-in.spec.ts`
  (about 10 s)
- A phone sign-in takes over from one on the Mac and refuses a link it cannot catch: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mcp-phone-sign-in.spec.ts`
  (about 10 s)
