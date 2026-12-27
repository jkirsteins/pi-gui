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

## Review fix round 2

- [x] R2.1 (finding 1, rule 1: demonstrated defect) A codemode script that only names `api` inside a string gets the MCP hint.
  - Reproduced: the reviewer's probe `check-codemode-nonsearch.mjs` exits 1 on the current driver. `DISCOVERY_CALL` (`\b(?:api|searchTools|describeTool|describeNamespace)\b`) matches `api` in the string `"docs/api/README.md"`. It also matches comments, regex literals and property calls such as `tools.api(...)`.
  - pi offers no better signal. The codemode result's `details.calls` lists only nested tool calls, not discovery calls (`createDiscoveryGlobals` in pi's `extensions/codemode/execute.js` adds no call rows). `@earendil-works/pi-codemode` exports no tokenizer. `acorn` is only a dev-tool dependency here and is not in the packaged app. So the driver scans the source itself, with pi's `DISCOVERY_GLOBALS` as the list of names.
  - Test first: create `packages/pi-sdk-driver/test/codemode-discovery.test.mts` with one test, "a script calls a discovery global only in its code, not in strings, comments or regex literals". It imports `callsDiscoveryGlobal` from `../dist/codemode-discovery.js` and asserts `assert.equal(callsDiscoveryGlobal(code), expected, code)` for each case of this table:
    ```ts
    const cases: [string, boolean][] = [
      ['return await api({query:"echo"});', true],
      ['return await searchTools("echo");', true],
      ["const r = await describeNamespace('x'); return r", true],
      ["return await describeTool ('github.get_me')", true],
      ["// @options: {\"timeout_ms\": 1000}\nreturn await searchTools('x')", true],
      ['return await tools.read({path:"docs/api/README.md"});', false],
      ["return await tools.read({path:'docs/searchTools(x).md'});", false],
      ["// api(x)\nreturn await tools.read({})", false],
      ["/* searchTools( */ return 1", false],
      ["return `see api(${x}) here`", false],
      ["return `${await api({query:'x'})}`", true],
      ["return `a ${ {k: 1}.k } api(`", false],
      ["return `a ${`b ${api({})}`}`", true],
      ["return await tools.api({})", false],
      ["const re = /api\\(/g; return re.test(s)", false],
      ["const re = /[/]api(/; return 1", false],
      ["const x = a / b; return await api({query: 'y'})", true],
      ["const s = 'it\\'s api('; return s", false],
      ["return /api\\(/.test(s)", false],
      ["if (await /searchTools(/.test(s)) return 1", false],
      ["const n = total / 2; return await searchTools('x')", true],
      ["const n = (a) / 2 / api; return n", false],
      ["const myapi = 1; return myapi(2)", false],
      ["const searchToolsResult = 1; return searchToolsResult", false],
    ];
    ```
  - Also in `packages/pi-sdk-driver/test/mcp-attention.test.mts`, test "the hint and the request tool appear only while a server needs attention":
    - Right after the `before_agent_start` step and its `assert.equal(rig.isActive(), false);`, add the reviewer's non-search probe: `const localRead = 'return await tools.read({path:"docs/api/README.md"});';`, then `assert.equal(await rig.result("codemode", { code: localRead }), undefined);` and `assert.equal(rig.isActive(), false);`.
    - Right after the `searchTools` step's two asserts, add the `api` control: `const lookup = await rig.result("codemode", { code: 'return await api({query:"echo"});' });` and `assert.equal(lookup?.content.at(-1)?.text, "\n\nHINT TEXT");`.
    - Spike: this test fails on the current driver (0 pass, 1 fail) and passes with the fix.
  - Fix: create `packages/pi-sdk-driver/src/codemode-discovery.ts` with exactly this content:
    ```ts
    import { DISCOVERY_GLOBALS } from "@earendil-works/pi-codemode/discovery";

    const CALL = new RegExp(`(?<![\\w$.])(?:${DISCOVERY_GLOBALS.join("|")})\\s*\\(`);
    // A `/` divides after an operand (a name, number, `)`, `]` or `}`) and starts a regex literal elsewhere,
    // also after a keyword such as `return`.
    const ENDS_OPERAND = /(?:[\w$)\]}])$/;
    const KEYWORD_BEFORE_REGEX =
      /(?<![\w$.])(?:return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await)$/;

    /** Whether a codemode script calls one of pi's discovery globals in its code, not in a string, comment or regex. */
    export function callsDiscoveryGlobal(source: string): boolean {
      return CALL.test(codeOnly(source));
    }

    function codeOnly(source: string): string {
      let out = "";
      let i = 0;
      const braces: number[] = [];
      const divides = () => {
        const before = out.trimEnd();
        return ENDS_OPERAND.test(before) && !KEYWORD_BEFORE_REGEX.test(before);
      };
      while (i < source.length) {
        const c = source[i]!;
        const next = source[i + 1];
        if (c === "/" && next === "/") {
          const end = source.indexOf("\n", i);
          i = end === -1 ? source.length : end;
          out += " ";
        } else if (c === "/" && next === "*") {
          const end = source.indexOf("*/", i + 2);
          i = end === -1 ? source.length : end + 2;
          out += " ";
        } else if (c === '"' || c === "'") {
          i = skipQuoted(source, i, c);
          out += " 0 ";
        } else if (c === "`") {
          i = skipTemplate(source, i + 1, braces);
          out += " 0 ";
        } else if (c === "/" && !divides()) {
          i = skipRegex(source, i + 1);
          out += " 0 ";
        } else if (c === "}" && braces.length > 0 && braces.at(-1) === 0) {
          braces.pop();
          i = skipTemplate(source, i + 1, braces);
          out += " 0 ";
        } else {
          if (braces.length > 0 && c === "{") braces[braces.length - 1]! += 1;
          if (braces.length > 0 && c === "}") braces[braces.length - 1]! -= 1;
          out += c;
          i += 1;
        }
      }
      return out;
    }

    function skipQuoted(source: string, start: number, quote: string): number {
      let i = start + 1;
      while (i < source.length && source[i] !== quote && source[i] !== "\n") i += source[i] === "\\" ? 2 : 1;
      return i + 1;
    }

    // Skips template text up to the closing backtick, or up to a `${`, which opens code again.
    function skipTemplate(source: string, start: number, braces: number[]): number {
      let i = start;
      while (i < source.length) {
        if (source[i] === "\\") i += 2;
        else if (source[i] === "`") return i + 1;
        else if (source[i] === "$" && source[i + 1] === "{") {
          braces.push(0);
          return i + 2;
        } else i += 1;
      }
      return i;
    }

    function skipRegex(source: string, start: number): number {
      let i = start;
      let inClass = false;
      while (i < source.length && source[i] !== "\n") {
        const c = source[i]!;
        if (c === "\\") i += 2;
        else {
          if (c === "[") inClass = true;
          else if (c === "]") inClass = false;
          else if (c === "/" && !inClass) break;
          i += 1;
        }
      }
      i += 1;
      while (i < source.length && /\w/.test(source[i]!)) i += 1;
      return i;
    }
    ```
    In `packages/pi-sdk-driver/src/mcp-attention.ts`, replace `import { DISCOVERY_GLOBALS } from "@earendil-works/pi-codemode/discovery";` with `import { callsDiscoveryGlobal } from "./codemode-discovery.js";`. Delete the `DISCOVERY_CALL` constant. In `searchesTools`, replace `DISCOVERY_CALL.test(input.code)` with `callsDiscoveryGlobal(input.code)`. Keep the `@earendil-works/pi-codemode` dependency: the new file imports from it. Fix only formatting or lint complaints (for example the non-null assertions) without changing behaviour; the table must still pass.
  - Prove: run `pnpm build:shared && node --test packages/pi-sdk-driver/test/codemode-discovery.test.mts`, then the `Verified by` command of "No hint and no request tool while no server needs attention" in `openspec/specs/mcp-sign-in/spec.md`, and the reviewer's two probes, if `/tmp/pi-gui-pr277-review.td5bL0/` still exists: `check-codemode-nonsearch.mjs` and `check-codemode-attention.mjs`, each with `node_modules/@earendil-works/pi-coding-agent`, `PI_*` unset, and the import path pointing at this worktree's `packages/pi-sdk-driver/dist/mcp-attention.js`. All exit 0 in the spike.
- [x] R2.2 (finding 2, rule 3: the check misses a failure inside the review bar) The stand-in `claude` logs `echo "$*"`, which joins its arguments with spaces, so the test cannot tell one argument `--model=claude-sonnet-5-6[1m] --effort=high` from two arguments.
  - In `standIn` in `packages/pi-sdk-driver/test/bundled-claude-bridge.test.mts`, replace the script line `echo "$*" >> "${log}"` with `printf '%s\000' "$@" >> "${log}"`. In the TypeScript template literal that is `printf '%s\\000' "$@" >> "${log}"`, so the file gets `\000`. Each argument then ends with a NUL byte. This works in macOS `sh` and in `dash` (checked: `dash -c "printf '%s\\000' --model=a 'b c'"` writes `--model=a\0b c\0`). The `assert.match` checks of the other tests still work on this log.
  - In "a turn on Opus 5.6 or Sonnet 5.6 asks claude for 1M context", replace `.split(/\s+/)` with `.split("\0")`.
  - Spike: all 7 tests of the file pass. With the reviewer's mutation (the bridge returns `${id} --effort=high` as the Sonnet 5.6 CLI id, one argument), the turn test fails.
- [x] R2.3 Run `pnpm --filter @pi-gui/pi-sdk-driver test` with `PI_*` unset, then `pnpm check`. Commit and push.

No scenario changes in this round.
