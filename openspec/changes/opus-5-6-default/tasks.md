## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the file paths, names and commands. Use them as written.
- [ ] 0.3 Run tests with the `PI_*` variables of the pi-gui thread unset, for example `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_CLAUDE_EXECUTABLE -u PI_GUI_RUNTIME_CONFIG ...`, except the `Verified by` commands, which must pass as written.

## 1. Upgrade pi and the bridge (Decisions 1 and 2)

- [ ] 1.1 In `packages/pi-sdk-driver/test/bundled-claude-bridge.test.mts`, delete `PI_GUI_CLAUDE_EXECUTABLE` and `PI_GUI_PROCESS_ROLE` from `process.env` before `const bridge = bundledClaudeBridge();` (Decision 4).
- [ ] 1.2 In the same file, write "the bundled bridge offers Opus 5.6 and Sonnet 5.6 at the 5.5 context window" and "a turn on Opus 5.6 or Sonnet 5.6 asks claude for 1M context" from their scenarios in `specs/bundled-claude-bridge/spec.md`. Use the file's `setup`, `modelListBridgeModels`-style model list (filter `claude-bridge` and `anthropic`), `bridgeModels`-style `getAllModels("claude-bridge")` with `contextWindow`, `standIn`, `withPath` and `readLog`. For the turn test, run one turn per model like `runTurn` with `initialModel: { provider: "claude-bridge", modelId }`. See both fail on pi 1.8.
- [ ] 1.3 Bump the four pi lines to `^1.12.0` and the bridge to `0.13.4` (Decision 1 and 2). Port the patch as Decision 2 says, register `patches/pi-claude-bridge@0.13.4.patch` in `pnpm-workspace.yaml`, delete `patches/pi-claude-bridge@0.13.2.patch`, and run `pnpm install`. Check that `node_modules/pi-claude-bridge/src/cc-child.ts` contains `PI_GUI_CLAUDE_EXECUTABLE` and `node_modules/pi-claude-bridge/src/served-tools.ts` exists.
- [ ] 1.4 Strip pi's `<model>` section in the two tests of Decision 3. Run `pnpm build:shared && pnpm --filter @pi-gui/pi-sdk-driver test`: all pass. Run both `Verified by` commands of 1.2.

## 2. Role table (Decision 5)

- [ ] 2.1 Change `plugins/lifecycle/roles.json`. Update the expected models in `roles.test.ts`, `lifecycle-lead-model.test.ts` and `lifecycle-model-fallback.test.ts` to the 5.6 ids. Add to "a reviewer whose OpenAI model is unknown runs on Opus and says so" the asserts Decision 5 lists. Run each `Verified by` command in `specs/role-models/spec.md` and `pnpm --dir plugins/lifecycle test`.

## 3. Desktop picker (Decision 6)

- [ ] 3.1 Add the `test:core:claude-bridge-models` script to `apps/desktop/package.json`, next to the other `test:core:*` scripts. Write `apps/desktop/tests/core/claude-bridge-models.spec.ts` with the code in Decision 6. Run `pnpm --filter @pi-gui/desktop run test:core:claude-bridge-models`.

## 4. Close

- [ ] 4.1 Run `pnpm check`. Fix what this change broke.
- [ ] 4.2 Run `grep -rn "claude-opus-5-5\|claude-sonnet-5-5" plugins/lifecycle/roles.json packages/*/src apps/desktop/src`: no match.

## Review fix round 1

- [x] R1.1 (finding 1, rule 1: demonstrated defect) MCP sign-in hint after a searching `codemode` script on pi 1.12.
  - Cause: pi 1.12's `codemode` tool has `reachesTools: () => []` (pi CHANGELOG: "The `codemode` tool's `reachesTools` returns no tools"). pi 1.8 returned `"all"` for a script that used a discovery global. `tool_result` in `packages/pi-sdk-driver/src/mcp-attention.ts` adds the hint and activates `request_mcp_server` only when `reachesTools` returns `"all"`, so a searching script gets neither.
  - Test first: in `packages/pi-sdk-driver/test/mcp-attention.test.mts`, in `setUp`, replace the fake `codemode` entry of `known` with pi's real codemode tool. Get it with `createCodemodeExtension` from `@earendil-works/pi-coding-agent`: call `await createCodemodeExtension()(pi)` with an object whose `registerTool` pushes the tool to an array and whose other members are no-op functions (a `Proxy` whose `get` returns `() => undefined` for every key but `registerTool` works), then take the tool named `codemode`. Keep the `tool_search` and `bash` entries. Run `pnpm build:shared && node --test --test-name-pattern "the hint and the request tool appear only while a server needs attention" packages/pi-sdk-driver/test/mcp-attention.test.mts`. It fails at the `searchTools` script step, because the real tool returns `[]`.
  - Fix: add `"@earendil-works/pi-codemode": "1.12.0"` to `dependencies` in `packages/pi-sdk-driver/package.json` (the exact version pi-coding-agent 1.12.0 pins) and run `pnpm install`. In `mcp-attention.ts` add `import { DISCOVERY_GLOBALS } from "@earendil-works/pi-codemode/discovery";`. Add at the end of the file:
    ```ts
    const DISCOVERY_CALL = new RegExp(`\\b(?:${DISCOVERY_GLOBALS.join("|")})\\b`);

    // pi's codemode tool reports no reach since 1.12, so a searching script is found by its source.
    function searchesTools(
      tool: { reachesTools?: (input: Record<string, unknown>) => "all" | readonly string[] } | undefined,
      toolName: string,
      input: Record<string, unknown>,
    ): boolean {
      if (tool?.reachesTools?.(input) === "all") return true;
      return toolName === "codemode" && typeof input.code === "string" && DISCOVERY_CALL.test(input.code);
    }
    ```
    In the `tool_result` handler replace `if (tool?.reachesTools?.(event.input) !== "all") {` with `if (!searchesTools(tool, event.toolName, event.input)) {`. Leave the `tool_call` handler as it is: pi's codemode tool still has a `reachesTools` function. If TypeScript rejects the type of `event.input`, cast it with `as Record<string, unknown>` at the call.
  - Prove: the test above passes. The scenario "No hint and no request tool while no server needs attention" in `openspec/specs/mcp-sign-in/spec.md` keeps its text and `Verified by` command. Then run `pnpm --filter @pi-gui/pi-sdk-driver test`.
- [x] R1.2 (finding 2, rule 3: the check misses a failure inside the review bar) In "the bundled bridge offers Opus 5.6 and Sonnet 5.6 at the 5.5 context window" in `packages/pi-sdk-driver/test/bundled-claude-bridge.test.mts`, replace the three `assert.equal` lines on `windowOf` with one loop over `["claude-opus-5-6", "claude-sonnet-5-6", "claude-opus-5-5", "claude-sonnet-5-5"]` that asserts `assert.equal(windowOf(id), 1_000_000, id)`. Today the test passes when both Sonnet models register 200000, because it only compares them with each other. The scenario already says 1000000.
- [x] R1.3 (finding 3, rule 3: the check misses a failure inside the review bar) In "a turn on Opus 5.6 or Sonnet 5.6 asks claude for 1M context" in the same file, replace the `includes` substring check with an exact argument check: `assert.ok((await readLog(log)).split(/\s+/).includes(`--model=${modelId}[1m]`), modelId);`. The stand-in logs its arguments joined by spaces, so this compares whole arguments. Today `--model=claude-sonnet-5-6[1m]-typo` passes, because it contains the expected text.
- [x] R1.4 Run both `Verified by` commands of `specs/bundled-claude-bridge/spec.md` that name `bundled-claude-bridge.test.mts`, commit, and push.
