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

## Review fix round 3

The user decided this round (past the two-round limit). They dropped the scanner of round 2: "Provide information about available servers and provide a tool that always can request mcp sign in and that's it. Let the model decide when to call it." The open finding (the `/` heuristic of `codemode-discovery.ts` misreads division and regex literals) goes away with the scanner. The contract changes: see `specs/mcp-sign-in/spec.md` in this change. Commit that spec file with the fix.

- [x] R3.1 Remove the search detection.
  - Delete `packages/pi-sdk-driver/src/codemode-discovery.ts` and `packages/pi-sdk-driver/test/codemode-discovery.test.mts`.
  - Remove `"@earendil-works/pi-codemode": "1.12.0"` from `dependencies` in `packages/pi-sdk-driver/package.json` and run `pnpm install`. Nothing else imports it.
- [x] R3.2 Driver: always declare `request_mcp_server` and add the note (requirement "The agent is told which servers need attention").
  - Test first: replace `packages/pi-sdk-driver/test/mcp-attention.test.mts` with this content. The test "request_mcp_server is always declared and a note tells the agent when the servers that need the user change" fails on the current code: the constants it imports do not exist and the tool has `defaultActive: false`.
    ```ts
    import assert from "node:assert/strict";
    import test from "node:test";
    import {
      createMcpAttentionExtension,
      MCP_ATTENTION_MESSAGE,
      NO_MCP_ATTENTION_TEXT,
      REQUEST_MCP_SERVER_TOOL,
      type McpAttentionHost,
    } from "../dist/mcp-attention.js";

    type Handler = (event: unknown, context: unknown) => Promise<unknown> | unknown;
    interface FakeTool {
      readonly name: string;
      readonly defaultActive?: boolean;
      readonly description: string;
      execute(
        id: string,
        params: unknown,
        signal: AbortSignal,
        onUpdate: unknown,
        context: unknown,
      ): Promise<{ content: { text: string }[] }>;
    }

    async function setUp(host: Partial<McpAttentionHost> = {}) {
      const handlers = new Map<string, Handler>();
      const tools = new Map<string, FakeTool>();
      const known = [{ name: "tool_search", reachesTools: () => "all" }, { name: "bash" }];
      const branch: { type: string; customType?: string; content?: unknown }[] = [];
      const pi = {
        on: (name: string, handler: Handler) => handlers.set(name, handler),
        registerTool: (tool: FakeTool) => tools.set(tool.name, tool),
        getAllTools: () => known,
      };
      const fullHost: McpAttentionHost = {
        wait: async () => ({}),
        hint: async () => undefined,
        request: async () => ({ text: "ok" }),
        ...host,
      };
      await createMcpAttentionExtension({
        workspace: { workspaceId: "w", path: "/w", displayName: "w" } as never,
        host: fullHost,
      })(pi as never);
      const context = {
        sessionManager: { getSessionId: () => "s", getBranch: () => branch },
        signal: new AbortController().signal,
      };
      return {
        handlers,
        tools,
        context,
        /** Starts a run and keeps the note it adds on the branch, as pi does. */
        startRun: async () => {
          const result = (await handlers.get("before_agent_start")!({}, context)) as
            | { message: { customType: string; content: string; display: boolean } }
            | undefined;
          if (result) branch.push({ type: "custom_message", ...result.message });
          return result?.message;
        },
      };
    }

    await test("request_mcp_server is always declared and a note tells the agent when the servers that need the user change", async () => {
      let hint: string | undefined;
      let fails = false;
      const rig = await setUp({
        hint: async () => {
          if (fails) throw new Error("main is gone");
          return hint;
        },
        request: async ({ server }) => ({ text: `answer for ${server}` }),
      });
      const tool = rig.tools.get(REQUEST_MCP_SERVER_TOOL)!;
      assert.equal(tool.defaultActive, undefined);
      assert.ok(tool.description.includes(MCP_ATTENTION_MESSAGE));
      assert.equal(rig.handlers.has("tool_result"), false);

      assert.equal(await rig.startRun(), undefined);
      hint = "LIST A";
      assert.deepEqual(await rig.startRun(), {
        customType: MCP_ATTENTION_MESSAGE,
        content: "LIST A",
        display: false,
      });
      assert.equal(await rig.startRun(), undefined);
      hint = "LIST B";
      assert.equal((await rig.startRun())?.content, "LIST B");
      hint = undefined;
      assert.equal((await rig.startRun())?.content, NO_MCP_ATTENTION_TEXT);
      assert.equal(await rig.startRun(), undefined);
      fails = true;
      assert.equal(await rig.startRun(), undefined);

      const answer = await tool.execute("id", { server: "srv" }, new AbortController().signal, undefined, rig.context);
      assert.equal(answer.content[0]!.text, "answer for srv");
    });

    await test("a call that names no server runs, a held call gets the block text", async () => {
      const seen: string[] = [];
      const rig = await setUp({
        wait: async (request) => {
          seen.push(request.toolName);
          return request.toolName === "mcp__srv__echo" ? { block: "not available" } : {};
        },
      });
      const call = (toolName: string) =>
        Promise.resolve(rig.handlers.get("tool_call")!({ toolName, input: {} }, rig.context));
      assert.equal(await call("bash"), undefined);
      assert.equal(await call("tool_search"), undefined);
      assert.deepEqual(await call("mcp__srv__echo"), { block: true, reason: "not available" });
      assert.deepEqual(seen, ["tool_search", "mcp__srv__echo"]);
    });
    ```
  - Fix: replace `packages/pi-sdk-driver/src/mcp-attention.ts` with this content. It drops `setRequestTool`, `defaultActive: false`, the `tool_result` handler and `searchesTools`, drops `more` from `McpServerRequestAnswer`, and adds the note in `before_agent_start`. The `tool_call` hold is unchanged. Do not add the new constants to `packages/pi-sdk-driver/src/index.ts`: nothing outside the driver uses them.
    ```ts
    import type {
      ExtensionAPI,
      ExtensionContext,
      ExtensionFactory,
    } from "@earendil-works/pi-coding-agent";
    import type { SessionRef, WorkspaceRef } from "@pi-gui/session-driver";

    export const REQUEST_MCP_SERVER_TOOL = "request_mcp_server";
    /** The custom message type of the note that tells the agent which MCP servers need the user. */
    export const MCP_ATTENTION_MESSAGE = "pi-gui.mcp-attention";
    export const NO_MCP_ATTENTION_TEXT = "No MCP server in this thread needs the user now.";

    export interface McpUseRequest {
      readonly sessionRef: SessionRef;
      readonly toolName: string;
      readonly input: unknown;
    }

    /** `block` is the tool result the agent gets instead of running the call. */
    export interface McpUseAnswer {
      readonly block?: string;
    }

    /** `text` is the request tool's result. */
    export interface McpServerRequestAnswer {
      readonly text: string;
    }

    /** What the extension asks the app about the thread's MCP card. */
    export interface McpAttentionHost {
      wait(request: McpUseRequest, signal: AbortSignal): Promise<McpUseAnswer>;
      hint(sessionRef: SessionRef): Promise<string | undefined>;
      request(
        request: { readonly sessionRef: SessionRef; readonly server: string },
        signal: AbortSignal,
      ): Promise<McpServerRequestAnswer>;
    }

    const STOPPED_TEXT = "The run was stopped.";

    function textOf(content: unknown): string {
      if (typeof content === "string") return content;
      if (!Array.isArray(content)) return "";
      return content
        .flatMap((part: { type?: unknown; text?: unknown }) =>
          part.type === "text" && typeof part.text === "string" ? [part.text] : [],
        )
        .join("");
    }

    /**
     * Holds a tool call that names an MCP server needing the user until the thread's card settles it,
     * tells the agent in a note which servers need the user, and offers `request_mcp_server`.
     */
    export function createMcpAttentionExtension(options: {
      readonly workspace: WorkspaceRef;
      readonly host: McpAttentionHost;
    }): ExtensionFactory {
      const { workspace, host } = options;
      return (pi: ExtensionAPI) => {
        const refOf = (context: { sessionManager: { getSessionId(): string } }): SessionRef => ({
          workspaceId: workspace.workspaceId,
          sessionId: context.sessionManager.getSessionId(),
        });

        pi.registerTool({
          name: REQUEST_MCP_SERVER_TOOL,
          label: "Request MCP server",
          description:
            "Ask the user to sign in to or reconnect an MCP server of this thread, so its tools become available. " +
            `A note of type ${MCP_ATTENTION_MESSAGE} in the conversation lists the servers that need the user, with their state and what they are for; ` +
            "the latest note is current. Call this tool when you need a tool of a listed server. " +
            "The call waits until the user signs in, reconnects or skips the server, then says which. " +
            "For a server that is not listed it returns at once with the current list.",
          parameters: {
            type: "object",
            properties: {
              server: { type: "string", description: "The MCP server's name, as the note gives it." },
            },
            required: ["server"],
            additionalProperties: false,
          } as never,
          async execute(
            _toolCallId: string,
            params: unknown,
            signal: AbortSignal | undefined,
            _onUpdate: unknown,
            context: ExtensionContext,
          ) {
            const server = String((params as { server?: unknown }).server ?? "");
            const abort = signal ?? new AbortController().signal;
            let text: string;
            try {
              text = (await host.request({ sessionRef: refOf(context), server }, abort)).text;
            } catch {
              text = abort.aborted
                ? STOPPED_TEXT
                : "The app could not ask the user about this MCP server.";
            }
            return { content: [{ type: "text" as const, text }], details: {} };
          },
        } as never);

        // A note at the start of a run, only when the list changed since the last note on this branch:
        // it joins the conversation, so the cached system prompt and tool list stay the same.
        pi.on("before_agent_start", async (_event, context) => {
          let current: string | undefined;
          try {
            current = await host.hint(refOf(context));
          } catch {
            return undefined;
          }
          let lastText: string | undefined;
          for (const entry of context.sessionManager.getBranch()) {
            if (entry.type === "custom_message" && entry.customType === MCP_ATTENTION_MESSAGE) {
              lastText = textOf(entry.content);
            }
          }
          if (current === undefined && (lastText === undefined || lastText === NO_MCP_ATTENTION_TEXT)) {
            return undefined;
          }
          const text = current ?? NO_MCP_ATTENTION_TEXT;
          if (text === lastText) return undefined;
          return { message: { customType: MCP_ATTENTION_MESSAGE, content: text, display: false } };
        });

        pi.on("tool_call", async (event, context) => {
          const tool = pi.getAllTools().find((candidate) => candidate.name === event.toolName);
          if (!event.toolName.startsWith("mcp__") && !tool?.reachesTools) return undefined;
          const signal = context.signal ?? new AbortController().signal;
          let answer: McpUseAnswer;
          try {
            answer = await host.wait(
              { sessionRef: refOf(context), toolName: event.toolName, input: event.input },
              signal,
            );
          } catch {
            return signal.aborted ? { block: true, reason: STOPPED_TEXT } : undefined;
          }
          return answer.block ? { block: true, reason: answer.block } : undefined;
        });
      };
    }
    ```
  - Prove: run the `Verified by` command of "The request tool is always declared and a note follows changes of the list".
- [x] R3.3 Main: answer at once for a server with no open row or an unknown name (requirement "The agent can ask for a server that needs attention").
  - Test first: in `apps/desktop/tests/unit/mcp-thread-cards.spec.ts` apply this diff. It fails on the current code, which returns the first sentence without the list.
    ```diff
    @@ -7,6 +7,7 @@
       type McpSessionCards,
       type McpThreadCardsHost,
     } from "../../electron/mcp/mcp-thread-cards";
    +import { NO_MCP_ATTENTION_TEXT } from "../../electron/mcp/mcp-use";
     
     const sessionA: SessionRef = { workspaceId: "w1", sessionId: "a" };
     const sessionB: SessionRef = { workspaceId: "w1", sessionId: "b" };
    @@ -597,4 +598,33 @@
       expect(resolvedOf(cards, sessionA) ?? true).toBe(true);
       const [card] = cardsIn(cards.placeInto(sessionA, [], true));
       expect(card?.resolved).toBe(true);
    +});
    +
    +test("request_mcp_server for a server with no open row or an unknown name answers at once with the current list", async () => {
    +  const { cards } = setUp({
    +    w1: {
    +      servers: [
    +        { name: "oauth", scope: "project", state: "needs-auth", toolCount: 0, usesOAuth: true },
    +        { name: "works", scope: "project", state: "connected", toolCount: 2, usesOAuth: false },
    +      ],
    +    },
    +  });
    +  cards.acceptWarning(sessionA, warning({ name: "oauth", kind: "needs-auth" }), "start");
    +  const signal = new AbortController().signal;
    +
    +  const connected = await cards.holdForRequest(sessionA, "works", signal);
    +  expect(connected.text).toMatch(
    +    /^MCP server "works" does not need sign-in or a reconnect in this thread\.\n\n/,
    +  );
    +  expect(connected.text).toContain("- oauth (needs sign-in)");
    +  expect(connected.text).toContain("request_mcp_server");
    +
    +  const unknown = await cards.holdForRequest(sessionA, "nope", signal);
    +  expect(unknown.text).toMatch(/^This thread has no MCP server named "nope"\.\n\n/);
    +  expect(unknown.text).toContain("- oauth (needs sign-in)");
    +
    +  const noCard = await cards.holdForRequest(sessionB, "works", signal);
    +  expect(noCard.text).toBe(
    +    `MCP server "works" does not need sign-in or a reconnect in this thread.\n\n${NO_MCP_ATTENTION_TEXT}`,
    +  );
     });
    ```
  - Fix: apply these diffs to `apps/desktop/electron/mcp/mcp-use.ts` and `apps/desktop/electron/mcp/mcp-thread-cards.ts`. Main keeps its own copy of the empty-list sentence, because the desktop unit runner cannot load the driver package from main code (spike: `ReferenceError: exports is not defined in ES module scope`).
    ```diff
    @@ -21,7 +21,10 @@
         : line;
     }
     
    -/** What a search result tells the agent about the servers that need the user. */
    +/** Matches the driver's note for an empty list, so the agent reads one wording. */
    +export const NO_MCP_ATTENTION_TEXT = "No MCP server in this thread needs the user now.";
    +
    +/** What the agent's note says about the servers that need the user. */
     export function mcpAttentionHint(
       servers: readonly {
         readonly name: string;
    ```
    ```diff
    @@ -14,7 +14,7 @@
     } from "../../contracts/timeline-types";
     import type { McpAttentionHost, McpServerRequestAnswer, McpUseAnswer } from "@pi-gui/pi-sdk-driver";
     import { mcpNamespace } from "./bundled-mcp-servers";
    -import { callNamesServer, mcpAttentionHint } from "./mcp-use";
    +import { callNamesServer, mcpAttentionHint, NO_MCP_ATTENTION_TEXT } from "./mcp-use";
     import type { McpSignInResult } from "./mcp-status-owner";
     import type { McpAttentionWarning } from "./mcp-attention-warning";
     
    @@ -241,33 +241,29 @@
         const session = this.sessions.get(sessionKey(sessionRef));
         const same = (name: string) =>
           mcpNamespace(name).toLowerCase() === mcpNamespace(server).toLowerCase();
    -    const more = () => (session ? this.openRows(session).length > 0 : false);
    -    if (!session) {
    -      return {
    -        text: `MCP server "${server}" does not need sign-in or a reconnect in this thread.`,
    -        more: false,
    -      };
    -    }
    -    const skipped = session.cards
    +    const skipped = session?.cards
           .flatMap((card) => card.rows)
           .find((row) => same(row.name) && row.skipped);
    -    if (skipped) return { text: skipText([skipped.name]), more: more() };
    -    const row = this.openRows(session).find((candidate) => same(candidate.name));
    -    if (!row) {
    -      return {
    -        text: `MCP server "${server}" does not need sign-in or a reconnect in this thread.`,
    -        more: more(),
    -      };
    +    if (skipped) return { text: skipText([skipped.name]) };
    +    const row = session ? this.openRows(session).find((candidate) => same(candidate.name)) : undefined;
    +    if (!session || !row) {
    +      const known = (this.host.status(sessionRef.workspaceId)?.servers ?? []).some((candidate) =>
    +        same(candidate.name),
    +      );
    +      const first = known
    +        ? `MCP server "${server}" does not need sign-in or a reconnect in this thread.`
    +        : `This thread has no MCP server named "${server}".`;
    +      return { text: `${first}\n\n${(await this.hint(sessionRef)) ?? NO_MCP_ATTENTION_TEXT}` };
         }
         const answer = await this.hold(session, [row.name], signal);
         const text = signal.aborted
           ? "The run was stopped."
           : (answer.block ??
             `MCP server "${row.name}" is connected now. Search for its tools again with tool_search.`);
    -    return { text, more: more() };
    +    return { text };
       }
     
    -  /** What a search result tells the agent about the thread's open rows. */
    +  /** What the agent's note says about the thread's open rows. */
       async hint(sessionRef: SessionRef): Promise<string | undefined> {
         const session = this.sessions.get(sessionKey(sessionRef));
         if (!session) return undefined;
    ```
  - Prove: run the `Verified by` command of "A request for a server with no open row or an unknown name answers at once", and the one of "The list names only the thread's open rows".
- [x] R3.4 Desktop: the composer scenario. In `apps/desktop/tests/core/mcp-thread-card.spec.ts` apply this diff (the test is renamed to "the composer sends while the card has an open row and the model gets the server list"). It fails on the current code: the first request does not declare `request_mcp_server`.
    ```diff
    @@ -366,7 +366,7 @@
       }
     });
     
    -test("the composer sends while the card has an open row and a topic search gets the hint", async () => {
    +test("the composer sends while the card has an open row and the model gets the server list", async () => {
       test.setTimeout(120_000);
       const oauth = await startOAuthMcpServer();
       const deadPort = await reserveFreePort();
    @@ -407,12 +407,20 @@
           request.messages.some((message) => message.content === typed),
         );
         expect(asking[0]?.toolNames).toContain("tool_search");
    -    expect(asking[0]?.toolNames).not.toContain("request_mcp_server");
    -    const searchResult = asking[1]?.messages.at(-1)?.content ?? "";
    -    expect(searchResult).toContain("oauth (needs sign-in): OAuth test server.");
    -    expect(searchResult).toContain("down (failed to connect)");
    -    expect(searchResult).toContain("request_mcp_server");
    +    expect(asking[0]?.toolNames).toContain("request_mcp_server");
    +    const messages = asking[0]?.messages ?? [];
    +    const typedAt = messages.findIndex((message) => message.content === typed);
    +    const noteAt = messages.findIndex((message) =>
    +      message.content.includes("oauth (needs sign-in): OAuth test server."),
    +    );
    +    expect(noteAt).toBeGreaterThan(typedAt);
    +    expect(messages[noteAt]?.content).toContain("down (failed to connect)");
    +    expect(messages[noteAt]?.content).toContain("request_mcp_server");
    +    const searchResult = asking[1]?.messages.at(-1)?.content ?? "";
    +    expect(asking[1]?.messages.at(-1)?.role).toBe("tool");
    +    expect(searchResult).not.toContain("needs sign-in");
         expect(asking[1]?.toolNames).toContain("request_mcp_server");
    +    await expect(transcript).not.toContainText("request_mcp_server");
     
         await expect(card(window)).toHaveAttribute("data-holding", "false");
         await expect(card(window).getByTestId("mcp-card-status")).toHaveText("Not needed yet");
    ```
  - Prove: run `pnpm --dir apps/desktop run test:core:mcp-thread-card` (whole spec), `pnpm --dir apps/desktop run test:core:mcp-use-hold` (the three request scenarios keep their text and tests), and the phone scenario's `Verified by` command.
- [x] R3.5 Run `pnpm --filter @pi-gui/pi-sdk-driver test` with `PI_*` unset, `pnpm test:desktop-unit`, then `pnpm check`. Commit (with `openspec/changes/opus-5-6-default/`) and push.

## Review fix round 4

The user approved this round. All four findings are accepted. Two scenarios change their text and checks (see `specs/mcp-sign-in/spec.md` in this change): "The request tool is always declared and a note follows changes of the list" and "A request for a server with no open row or an unknown name answers at once". Commit the spec file with the fix.

- [x] R4.1 (finding 1, rule 1) `request_mcp_server` is not declared with `codemode.mode: "only"`. pi hides every `direct` tool in that mode. Reproduced with the reviewer's `check-mcp-declarations-round3.mjs`: mode `only` declared only `codemode`. pi's own `ToolExposure` docs say `model-only` means "declared to the model while active, never callable. Use it for orchestrating or interactive tools", which fits a tool that waits on the user.
  - Test first: in `packages/pi-sdk-driver/test/mcp-attention.test.mts` apply the test diff below. It adds `exposure` to `FakeTool`, asserts `tool.exposure === "model-only"`, and adds the reviewer's probe as the test "a pi session declares request_mcp_server to the model in codemode mode on and only": a real pi session with the codemode extension and this extension, against a local OpenAI-style endpoint, in modes `on` and `only`. Spike: without the fix, both tests fail.
  - Fix: in `packages/pi-sdk-driver/src/mcp-attention.ts`, add `exposure: "model-only",` to the `request_mcp_server` registration (diff below).
    ```diff
    @@ -66,6 +66,7 @@
         pi.registerTool({
           name: REQUEST_MCP_SERVER_TOOL,
           label: "Request MCP server",
    +      exposure: "model-only",
           description:
             "Ask the user to sign in to or reconnect an MCP server of this thread, so its tools become available. " +
             `A note of type ${MCP_ATTENTION_MESSAGE} in the conversation lists the servers that need the user, with their state and what they are for; ` +
    ```
- [x] R4.2 (finding 4, rule 3) The note test checked only the content of the "LIST B" and empty-list notes. The same test diff makes both a `deepEqual` on the whole message (`customType`, `content`, `display: false`). Spike: with the empty-list note mutated to `display: true`, the test fails.
  - Test diff for R4.1 and R4.2:
    ```diff
    @@ -1,4 +1,16 @@
     import assert from "node:assert/strict";
    +import { createServer } from "node:http";
    +import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
    +import type { AddressInfo } from "node:net";
    +import { tmpdir } from "node:os";
    +import { join } from "node:path";
    +import {
    +  createAgentSession,
    +  createCodemodeExtension,
    +  DefaultResourceLoader,
    +  SessionManager,
    +  SettingsManager,
    +} from "@earendil-works/pi-coding-agent";
     import test from "node:test";
     import {
       createMcpAttentionExtension,
    @@ -12,6 +24,7 @@
     interface FakeTool {
       readonly name: string;
       readonly defaultActive?: boolean;
    +  readonly exposure?: string;
       readonly description: string;
       execute(
         id: string,
    @@ -72,6 +85,7 @@
       });
       const tool = rig.tools.get(REQUEST_MCP_SERVER_TOOL)!;
       assert.equal(tool.defaultActive, undefined);
    +  assert.equal(tool.exposure, "model-only");
       assert.ok(tool.description.includes(MCP_ATTENTION_MESSAGE));
       assert.equal(rig.handlers.has("tool_result"), false);
     
    @@ -84,9 +98,17 @@
       });
       assert.equal(await rig.startRun(), undefined);
       hint = "LIST B";
    -  assert.equal((await rig.startRun())?.content, "LIST B");
    +  assert.deepEqual(await rig.startRun(), {
    +    customType: MCP_ATTENTION_MESSAGE,
    +    content: "LIST B",
    +    display: false,
    +  });
       hint = undefined;
    -  assert.equal((await rig.startRun())?.content, NO_MCP_ATTENTION_TEXT);
    +  assert.deepEqual(await rig.startRun(), {
    +    customType: MCP_ATTENTION_MESSAGE,
    +    content: NO_MCP_ATTENTION_TEXT,
    +    display: false,
    +  });
       assert.equal(await rig.startRun(), undefined);
       fails = true;
       assert.equal(await rig.startRun(), undefined);
    @@ -116,3 +138,85 @@
       assert.deepEqual(await call("mcp__srv__echo"), { block: true, reason: "not available" });
       assert.deepEqual(seen, ["tool_search", "mcp__srv__echo"]);
     });
    +
    +await test("a pi session declares request_mcp_server to the model in codemode mode on and only", async () => {
    +  const requests: { tools?: { function: { name: string } }[]; messages: unknown[] }[] = [];
    +  const server = createServer((request, response) => {
    +    let body = "";
    +    request.on("data", (chunk: Buffer) => (body += chunk.toString()));
    +    request.on("end", () => {
    +      requests.push(JSON.parse(body) as (typeof requests)[number]);
    +      const chunk = (delta: object, finishReason: string | null) =>
    +        `data: ${JSON.stringify({ id: "r", model: "fixture", object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: finishReason }] })}\n\n`;
    +      response.writeHead(200, { "Content-Type": "text/event-stream" });
    +      response.end(chunk({ role: "assistant", content: "ok" }, null) + chunk({}, "stop") + "data: [DONE]\n\n");
    +    });
    +  });
    +  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    +  const port = (server.address() as AddressInfo).port;
    +  try {
    +    for (const mode of ["on", "only"] as const) {
    +      const root = await mkdtemp(join(tmpdir(), "mcp-attention-declared-"));
    +      const cwd = join(root, "work");
    +      const agentDir = join(root, "agent");
    +      await mkdir(cwd);
    +      await mkdir(agentDir);
    +      await writeFile(join(agentDir, "auth.json"), "{}");
    +      await writeFile(
    +        join(agentDir, "models.json"),
    +        JSON.stringify({
    +          providers: {
    +            fixture: {
    +              api: "openai-completions",
    +              baseUrl: `http://127.0.0.1:${port}/v1`,
    +              apiKey: "unused",
    +              models: [{ id: "fixture" }],
    +            },
    +          },
    +        }),
    +      );
    +      const settingsManager = SettingsManager.inMemory({
    +        defaultProvider: "fixture",
    +        defaultModel: "fixture",
    +        codemode: { mode },
    +        defaultTools: ["+codemode"],
    +        retry: { enabled: false },
    +      } as never);
    +      const attention = createMcpAttentionExtension({
    +        workspace: { workspaceId: "w", path: cwd, displayName: "w" } as never,
    +        host: {
    +          hint: async () => "- oauth (needs sign-in)",
    +          request: async () => ({ text: "unused" }),
    +          wait: async () => ({}),
    +        },
    +      });
    +      const resourceLoader = new DefaultResourceLoader({
    +        cwd,
    +        agentDir,
    +        settingsManager,
    +        extensionFactories: [createCodemodeExtension(), attention],
    +      });
    +      await resourceLoader.reload();
    +      const { session } = await createAgentSession({
    +        cwd,
    +        agentDir,
    +        settingsManager,
    +        resourceLoader,
    +        sessionManager: SessionManager.inMemory(),
    +      });
    +      try {
    +        await session.bindExtensions({});
    +        await session.prompt("hello");
    +        const payload = requests.at(-1)!;
    +        const tools = (payload.tools ?? []).map((tool) => tool.function.name);
    +        assert.ok(tools.includes(REQUEST_MCP_SERVER_TOOL), `mode ${mode} declares it: ${tools.join(",")}`);
    +        assert.ok(JSON.stringify(payload.messages).includes("oauth (needs sign-in)"), mode);
    +      } finally {
    +        session.dispose();
    +      }
    +    }
    +  } finally {
    +    server.closeAllConnections();
    +    await new Promise<void>((resolve) => server.close(() => resolve()));
    +  }
    +});
    ```
- [x] R4.3 (finding 2, rule 1: a skipped server's answer lacks the current list) and (finding 3, rule 1: before the folder's first status read, a configured server was called unknown). Reproduced with the reviewer's `review-mcp-skipped-round3.spec.ts`: both cases fail on the current code.
  - Simpler design: drop the known or unknown lookup in `holdForRequest`. `host.status()` may not be loaded yet, so it cannot prove a name is unknown. Every request without an open row now answers with one sentence plus the current list. That sentence is the skip text for a skipped row, and `MCP server "<name>" does not need sign-in or a reconnect in this thread.` otherwise.
  - Test first: in `apps/desktop/tests/unit/mcp-thread-cards.spec.ts` apply the diff below. The existing test now expects the "does not need sign-in" sentence for the unknown name "nope". Two tests from the reviewer's probes are added: "request_mcp_server for a skipped server says it is not available and gives the current list", and "request_mcp_server gives the same answer before and after the folder's server list is read" (with the real `McpStatusOwner` and a listing that resolves later). Spike: all three fail on the current code.
    ```diff
    @@ -8,6 +8,7 @@
       type McpThreadCardsHost,
     } from "../../electron/mcp/mcp-thread-cards";
     import { NO_MCP_ATTENTION_TEXT } from "../../electron/mcp/mcp-use";
    +import { McpStatusOwner } from "../../electron/mcp/mcp-status-owner";
     
     const sessionA: SessionRef = { workspaceId: "w1", sessionId: "a" };
     const sessionB: SessionRef = { workspaceId: "w1", sessionId: "b" };
    @@ -620,11 +621,68 @@
       expect(connected.text).toContain("request_mcp_server");
     
       const unknown = await cards.holdForRequest(sessionA, "nope", signal);
    -  expect(unknown.text).toMatch(/^This thread has no MCP server named "nope"\.\n\n/);
    +  expect(unknown.text).toMatch(
    +    /^MCP server "nope" does not need sign-in or a reconnect in this thread\.\n\n/,
    +  );
       expect(unknown.text).toContain("- oauth (needs sign-in)");
     
       const noCard = await cards.holdForRequest(sessionB, "works", signal);
       expect(noCard.text).toBe(
         `MCP server "works" does not need sign-in or a reconnect in this thread.\n\n${NO_MCP_ATTENTION_TEXT}`,
    +  );
    +});
    +
    +test("request_mcp_server for a skipped server says it is not available and gives the current list", async () => {
    +  const { cards } = setUp();
    +  cards.acceptWarning(
    +    sessionA,
    +    warning({ name: "gone", kind: "needs-auth" }, { name: "oauth", kind: "needs-auth" }),
    +    "start",
    +  );
    +  await cards.run(sessionA, "gone", "skip");
    +  const result = await cards.holdForRequest(sessionA, "gone", new AbortController().signal);
    +  expect(result.text).toContain('MCP server "gone" is not available in this thread');
    +  expect(result.text).toContain("- oauth (needs sign-in)");
    +  expect(result.text).not.toContain("- gone");
    +});
    +
    +test("request_mcp_server gives the same answer before and after the folder's server list is read", async () => {
    +  const listing = Promise.withResolvers<{ stdout: string; stderr: string; exitCode: number }>();
    +  const owner = new McpStatusOwner(
    +    {
    +      runMcp: () => listing.promise,
    +      hasEnabledServers: () => true,
    +      oauthServers: () => [],
    +      publish: () => undefined,
    +      now: () => 1,
    +    },
    +    { staleAfterMs: 30_000 },
       );
    +  const cards = new McpThreadCards(
    +    {
    +      status: (workspaceId) => owner.get(workspaceId),
    +      refresh: (workspaceId, mode) => owner.refresh(workspaceId, mode),
    +      signIn: () => undefined,
    +      cancelSignIn: () => undefined,
    +      runCommand: async () => undefined,
    +      publish: () => undefined,
    +      descriptions: async () => new Map(),
    +      now: () => "2026-01-01T00:00:00.000Z",
    +    },
    +    new Map(),
    +  );
    +  const signal = new AbortController().signal;
    +  const expected = `MCP server "works" does not need sign-in or a reconnect in this thread.\n\n${NO_MCP_ATTENTION_TEXT}`;
    +  expect((await cards.holdForRequest(sessionA, "works", signal)).text).toBe(expected);
    +  listing.resolve({
    +    stdout: JSON.stringify({
    +      servers: [{ name: "works", scope: "project", state: "connected", enabled: true, tools: ["echo"] }],
    +      errors: [],
    +    }),
    +    stderr: "",
    +    exitCode: 0,
    +  });
    +  await owner.refresh(sessionA.workspaceId, "folder-shown");
    +  expect((await cards.holdForRequest(sessionA, "works", signal)).text).toBe(expected);
    +  owner.dispose();
     });
    ```
  - Fix: in `apps/desktop/electron/mcp/mcp-thread-cards.ts`:
    ```diff
    @@ -244,17 +244,14 @@
         const skipped = session?.cards
           .flatMap((card) => card.rows)
           .find((row) => same(row.name) && row.skipped);
    -    if (skipped) return { text: skipText([skipped.name]) };
         const row = session
           ? this.openRows(session).find((candidate) => same(candidate.name))
           : undefined;
         if (!session || !row) {
    -      const known = (this.host.status(sessionRef.workspaceId)?.servers ?? []).some((candidate) =>
    -        same(candidate.name),
    -      );
    -      const first = known
    -        ? `MCP server "${server}" does not need sign-in or a reconnect in this thread.`
    -        : `This thread has no MCP server named "${server}".`;
    +      // The folder's server list may not be read yet, so an unknown name gets the same answer.
    +      const first = skipped
    +        ? skipText([skipped.name])
    +        : `MCP server "${server}" does not need sign-in or a reconnect in this thread.`;
           return { text: `${first}\n\n${(await this.hint(sessionRef)) ?? NO_MCP_ATTENTION_TEXT}` };
         }
         const answer = await this.hold(session, [row.name], signal);
    ```
- [x] R4.4 Run the `Verified by` commands of the two changed scenarios, `pnpm --filter @pi-gui/pi-sdk-driver test` with `PI_*` unset, `pnpm --dir apps/desktop run test:core:mcp-thread-card`, `pnpm --dir apps/desktop run test:core:mcp-use-hold`, then `pnpm check`. Commit (with `openspec/changes/opus-5-6-default/`) and push.

## Review fix round 4, amendment check

- [x] A4.1 Make the unknown-name check exact. The scenario "A request for a server with no open row or an unknown name answers at once" was reworded (see `specs/mcp-sign-in/spec.md` in this change). Its `Verified by` command is unchanged. Product code does not change. In `apps/desktop/tests/unit/mcp-thread-cards.spec.ts`, apply this diff. It makes three changes:
  - In "request_mcp_server for a server with no open row or an unknown name answers at once with the current list", it asserts that the answer for "nope" equals the answer for "works" with the name swapped, and that neither answer contains the word "connected" or "no MCP server named".
  - In "request_mcp_server gives the same answer before and after the folder's server list is read", it makes `expected` a function of the name.
  - In the same test, it also asks for "nope" before and after the read.
  - Spike: all tests pass on the current code. On the round 3 code (`git show 6c2a0ba8a:apps/desktop/electron/mcp/mcp-thread-cards.ts`), these two tests and the skipped-server test fail.
    ```diff
    @@ -625,6 +625,11 @@
         /^MCP server "nope" does not need sign-in or a reconnect in this thread\.\n\n/,
       );
       expect(unknown.text).toContain("- oauth (needs sign-in)");
    +  expect(unknown.text).toBe(connected.text.replace('MCP server "works"', 'MCP server "nope"'));
    +  for (const text of [connected.text, unknown.text]) {
    +    expect(text).not.toMatch(/\bconnected\b/);
    +    expect(text).not.toContain("no MCP server named");
    +  }
     
       const noCard = await cards.holdForRequest(sessionB, "works", signal);
       expect(noCard.text).toBe(
    @@ -672,8 +677,10 @@
         new Map(),
       );
       const signal = new AbortController().signal;
    -  const expected = `MCP server "works" does not need sign-in or a reconnect in this thread.\n\n${NO_MCP_ATTENTION_TEXT}`;
    -  expect((await cards.holdForRequest(sessionA, "works", signal)).text).toBe(expected);
    +  const expected = (name: string) =>
    +    `MCP server "${name}" does not need sign-in or a reconnect in this thread.\n\n${NO_MCP_ATTENTION_TEXT}`;
    +  expect((await cards.holdForRequest(sessionA, "works", signal)).text).toBe(expected("works"));
    +  expect((await cards.holdForRequest(sessionA, "nope", signal)).text).toBe(expected("nope"));
       listing.resolve({
         stdout: JSON.stringify({
           servers: [
    @@ -685,6 +692,7 @@
         exitCode: 0,
       });
       await owner.refresh(sessionA.workspaceId, "folder-shown");
    -  expect((await cards.holdForRequest(sessionA, "works", signal)).text).toBe(expected);
    +  expect((await cards.holdForRequest(sessionA, "works", signal)).text).toBe(expected("works"));
    +  expect((await cards.holdForRequest(sessionA, "nope", signal)).text).toBe(expected("nope"));
       owner.dispose();
     });
    ```
- [x] A4.2 Run the scenario's `Verified by` command and `pnpm check`. Commit (with `openspec/changes/opus-5-6-default/`) and push.
