## Context

- The renderer draws a `mermaid` block in `MessageMarkdown` (`apps/desktop/src/features/conversation/message-markdown.tsx`). `remarkMermaidFences` (`mermaid-fences.ts`, same folder) marks each `mermaid` code node `closed` or `open`. Only closed blocks render, in `MermaidBlock` (`mermaid-block.tsx`). On an error, `firstLine` keeps only the first line of Mermaid's message.
- Question cards, the understanding card, the Done card and the approval cards show their text with `MessageMarkdown` too (`question-card.tsx`, `question-record.tsx`).
- pi, its sessions and every extension run in a runtime process: an Electron utility process (Node, no DOM). The lifecycle plugin (`plugins/lifecycle`) is compiled into that process through `apps/desktop/electron/extensions/lifecycle-builtin.ts`. It is also loadable by plain pi as a package. It has no npm dependencies.
- `mermaid` 12.4.1 is a production dependency of `apps/desktop`, so the packaged app already ships it in `node_modules`. The repo uses `node-linker=hoisted`.
- Models write diagrams on cards through these tool fields: `ask_user` `context`, `set_stage` `understanding`, `summary` and `reason`, `switch_task_kind` `reason`, `amend_contract` `reason`. The app's own card tools (`propose_epic_plan`, `update_epic_plan`) build their card text themselves and escape the model's milestone names, so a model cannot put a diagram there.

## Goals / Non-Goals

**Goals:** a model that writes a broken diagram for a card gets Mermaid's error and fixes it; a model can check a diagram before a reply; the transcript error shows where parsing failed.

**Non-Goals:** auto-repair; an automatic follow-up after a reply with a broken diagram; render-time checks; changes to how valid diagrams look, the source toggle, theming or open fences while streaming.

## Decisions

### 1. One shared module finds blocks and shortens errors (`apps/desktop/contracts/mermaid-blocks.ts`)

Move `remarkMermaidFences` unchanged from `apps/desktop/src/features/conversation/mermaid-fences.ts` to the new file `apps/desktop/contracts/mermaid-blocks.ts`, and delete the old file. Update the imports in `message-markdown.tsx` and `apps/desktop/tests/unit/mermaid-fences.spec.ts`. The renderer and the runtime process both import from contracts; electron code may not import from `src/` (`scripts/check-host-boundary.mjs`).

Add to the same file:

```ts
export interface MermaidBlock {
  readonly source: string; // the code node's value, which is what MermaidBlock gets
  readonly line: number;   // 1-based line of the opening fence in the markdown
}
export function closedMermaidBlocks(markdown: string): MermaidBlock[];
export function mermaidErrorSummary(message: string): string;
```

- `closedMermaidBlocks` runs `unified().use(remarkParse).use(remarkGfm).use(remarkMermaidFences)`, then `runSync(parse(markdown))`. It walks the tree in document order and keeps each `code` node with `lang === "mermaid"` and `data.hProperties.dataMermaid === "closed"`. `source` is `node.value`. `line` is `node.position.start.line`. These are the same plugins `MessageMarkdown` uses (react-markdown is remark-parse plus the given plugins), so the check sees the same blocks and the same source as the renderer. The renderer passes the hast text with its last newline removed, which equals `node.value`.
- `mermaidErrorSummary` splits the message on `\n`. It returns the first line. When the third line matches `/^-*\^$/` (Mermaid's caret line), it returns the first three lines joined with `\n`. It trims the end of each line. An empty first line gives `Unknown error`. Examples from Mermaid 12.4.1 (spike 1):
  - jison grammars (flowchart, sequence, state, class, er, gantt, journey): `Parse error on line 9:` / `...ounter; remember key  else later connec` / `-----------------------^` / `Expecting '()', ...`. The summary keeps the first three lines.
  - Langium grammars (pie, gitGraph, ...): `Parsing failed: ... line 2, column 8: ...`. Line and column are on the first line, so the summary is that line.
  - No diagram type: `No diagram type detected matching given configuration for text: notADiagram`. One line.

### 2. The runtime process parses in a worker thread (`apps/desktop/electron/runtime/mermaid-check.ts`)

```ts
export interface MermaidProblem {
  readonly block: number; // 1-based among the closed mermaid blocks
  readonly line: number;  // MermaidBlock.line
  readonly error: string; // mermaidErrorSummary(message)
}
export function checkMermaidMarkdown(
  markdown: string,
): Promise<{ readonly blocks: number; readonly problems: readonly MermaidProblem[] }>;
export function mermaidProblemsText(problems: readonly MermaidProblem[]): string;
```

- `checkMermaidMarkdown` calls `closedMermaidBlocks`. With no blocks it returns `{ blocks: 0, problems: [] }` and starts nothing.
- Otherwise it starts one `Worker` from `node:worker_threads` with `eval: true` and `workerData: { mermaidUrl, sources }`. `mermaidUrl` is `pathToFileURL(createRequire(__filename).resolve("mermaid")).href` (the pattern of `bundled-mcp-servers.ts`); it resolves to `mermaid/dist/mermaid.core.mjs`. The worker code is a string constant in this file. It:
  1. calls `registerHooks` from `node:module` with a `resolve` hook that maps the specifier `dompurify` to `data:text/javascript,export default {addHook(){},removeHook(){},removeHooks(){},sanitize:(s)=>String(s)}` with `shortCircuit: true`, and passes every other specifier to `next`;
  2. imports `mermaidUrl`, and calls `mermaid.initialize({ startOnLoad: false, securityLevel: "strict" })`;
  3. calls `await mermaid.parse(source)` for each source in order, and keeps `null` when it resolves or `String(error?.message ?? error)` when it throws;
  4. posts the list to the parent.
- The parent waits for the message, then calls `worker.terminate()`. A worker `error` event, or an exit before the message, rejects the promise with that error. There is no fallback: a check that cannot run fails the tool call with its error.
- `mermaidProblemsText` gives, for each problem, the line `Mermaid block <block> (its fence starts on line <line>) does not parse:` followed by the `error` lines. Problems are separated by a blank line. The text ends with a blank line and `Line numbers in an error count from the first line inside the fence.`

Why a worker:

- Mermaid's parser needs DOMPurify, and DOMPurify needs a DOM. In the runtime process, a global `window` or a changed DOMPurify would reach pi, the provider SDKs and every extension, which check for a browser. In a worker, the stub lives only in that worker's module graph, and the real `dompurify` is never loaded.
- Loading Mermaid takes about 250 ms and about 80 MB. In a worker, that does not block the runtime process's event loop and is freed when the worker ends. A check costs about 320 ms (spike 3). Only calls with a closed `mermaid` block pay it.

Why a stub is safe: Mermaid calls only `addHook` and `sanitize` while parsing, and the parse output is thrown away. On 39 diagrams of about 20 types, valid and invalid, the stub gave the same result and the same error text as Mermaid in Chrome (spike 1).

### 3. Parse only, not render

The check runs `mermaid.parse`, not `mermaid.render`. A diagram that parses but fails to render (for example `classDef 1 fill:red` with `class A 1`) passes the check and still shows as source plus an error in the transcript. A render check needs a browser window. The runtime process has none, and a hidden window per check, or a round trip to a renderer window, would add a lot of code and fail when no window is open. Render-only failures are rare. This is an accepted gap.

### 4. The app gives the check to the lifecycle plugin

- `LifecycleOptions` in `plugins/lifecycle/extensions/lifecycle.ts` gets `checkMermaid?: (markdown: string) => Promise<string | undefined>`. It returns the problem text, or `undefined` when the field has no problem.
- `lifecycleFactories(root, tools?, checkMermaid?)` in `plugins/lifecycle/src/factories.ts` and `createLifecycleBuiltin(root, tools?, checkMermaid?)` in `lifecycle-builtin.ts` pass it on.
- `buildRuntimeBuiltins` in `apps/desktop/electron/runtime/runtime-builtins.ts` passes `checkCardMarkdown` from `mermaid-check.ts`: it checks the field as the card shows it and refuses a field that leaves a block open (Decision 10).
- When plain pi loads the plugin as a package, there is no check. Terminal pi does not draw diagrams, so there is nothing to protect, and the plugin stays free of npm dependencies.

In the plugin, add one helper inside `lifecycle()`:

```ts
async function mermaidRefusal(
  tool: string,
  fields: readonly (readonly [name: string, text: string])[],
): Promise<string | undefined>
```

It skips empty texts. It calls `checkMermaid` once per remaining field, in order, with the field's raw text. When no field has a problem, or `checkMermaid` is absent, it returns `undefined`. Otherwise it returns:

```text
<tool> was refused: a Mermaid diagram does not parse, or a block such as a code fence is not closed. Nothing was shown to the user and nothing changed.

In <field>:
<problem text>

Fix it and call <tool> again.
```

with one `In <field>:` section per failing field, separated by a blank line. Each tool returns `text(refusal)` when it is defined. Where each tool calls it:

- `ask_user`: after `askError` passes, before the `ctx.hasUI` check. Field `context`.
- `set_stage` (`setStage`): right after `if (!isStage(input.stage))`, before any other check, gate, card or write. Fields `understanding`, `summary`, `reason`, each only when it is a string.
- `switch_task_kind`: right after the empty-`reason` check. Field `reason`.
- `amend_contract`: right after the empty-`reason` check. Field `reason`.

The `question` and `options` of `ask_user` are plain text on the card, not markdown, so they are not checked.

### 5. The `validate_mermaid` tool

In `apps/desktop/electron/orchestration/orchestration-runtime.ts`, export `createValidateMermaidTool(): ToolDefinition<any, object>` and register it in `createOrchestrationRuntimeExtension`, next to the Mermaid rule. It is not added to `createOrchestrationRuntimeTools`, which lists the bridge tools that `tests/unit/tool-input-validation.spec.ts` pins.

- `name: "validate_mermaid"`, `label: "Validate Mermaid"`.
- `description`: "Check that the Mermaid diagrams in some markdown parse, with the Mermaid version pi-gui renders. Pass the markdown you are about to write, with each diagram in a fenced code block with the language mermaid. It reports every diagram that does not parse, with Mermaid's error and where it failed."
- `promptSnippet`: "validate_mermaid: check that mermaid diagrams parse before you write them in a reply."
- One required parameter `markdown` (string): "Markdown that holds one or more closed ```mermaid code blocks, for example the reply you are about to write."

Why markdown and not bare Mermaid source: the tool then uses the same finder and the same report as the card tools. The same diagram gets the same error in both places, and a model can check a whole reply in one call.

Replies (`{ content: [{ type: "text", text }], details: {} }`):

- `markdown` missing or not a string: `validate_mermaid needs "markdown": the text with your mermaid code blocks.`
- no closed block: `No closed mermaid block was found. Write each diagram as a fenced code block with the language mermaid, and close the fence.`
- every block parses: `Mermaid blocks checked: <n>. All parse.`
- otherwise: `mermaidProblemsText(problems)`, a blank line, and `Fix these diagrams and check again before you write them.`

### 6. The rule in the system prompt

`MERMAID_DIAGRAM_GUIDELINE` becomes:

> When a diagram helps (flowcharts, sequence diagrams, state machines, architecture or data flow), write it as a fenced code block with the language mermaid. pi-gui renders it as a diagram. Before you write a diagram in a reply, check it with validate_mermaid and fix every error it reports. Do not draw diagrams with ASCII art.

The lifecycle's `prompts/lead.md` stays as it is. `set_stage` already refuses a broken understanding diagram with the error, and the standing rule names the tool.

### 7. The test diagram

Every scenario that names "the 12-line sequence diagram in `design.md`" uses exactly these lines (two-space and four-space indents as shown). Its line 9 is the broken line. Mermaid 12.4.1 reports exactly `Parse error on line 9:` / `...ounter; remember key  else later connec` / `-----------------------^` for it (spike 1, in Node and in Chrome).

```text
sequenceDiagram
  participant P as Phone
  participant R as Relay
  participant D as Desktop
  P->>R: pair request
  R->>D: forward
  D-->>R: approve
  alt first connection
    R->>R: verify chain, app id, counter; remember key
  else later connection
    R->>R: check key
  end
```

The fixed diagram replaces `counter; remember key` with `counter, remember key`. It parses and renders.

### 8. The transcript error (`mermaid-block.tsx`)

- Delete `firstLine`. The error state keeps `message: mermaidErrorSummary(text)`, where `text` is `error instanceof Error ? error.message : String(error)`.
- The error element stays `.message__mermaid-error` with `role="status"`, and becomes a `div`. Its first child is a `p` with `t("conversation.mermaid.renderError", { message: <first line> })`. When the summary has more lines, a `pre` with class `message__mermaid-error-where` follows, holding lines 2 and 3 joined with `\n`, with no `code` element inside. The i18n key does not change.
- CSS for `.message__mermaid-error-where`: the app's monospace font, the error text size, no margin above, `overflow-x: auto`, so a long snippet scrolls inside the block and never widens the transcript.

### 9. The e2e test for the card (`apps/desktop/tests/core/mermaid-checks.spec.ts`)

Use `startScriptedOpenAiServer` and `seedScriptedModelAgentDir`, as the system prompt test in `mermaid-diagrams.spec.ts` does, in a plain workspace from `makeWorkspace` (the lifecycle is not active there, so `ask_user` asks as an ordinary thread). The reply function looks at the last request message:

- the user prompt `ask`: a tool call `ask_user` with `question: "Is this the flow?"`, `options: ["Yes", "No"]` and the broken context;
- a `tool` message that contains `was refused`: the same call with the fixed context;
- any other `tool` message: the text `Thanks.`;
- otherwise (the title request): the text `Thread title`.

The context is `The pairing flow:`, an empty line, then the fenced diagram, so the fence starts on line 3. The test reads the refusal from the recorded request whose last message is the `tool` message with `was refused`. It answers the card with `answerCard` from `tests/helpers/question-cards.ts`.

### 10. Card fields are checked as the card shows them (review fix rounds 1 and 2)

Every card shows a field trimmed, and joins it with other markdown by a blank line: a heading line before it, or a plan diff, another field or app text after it. The plugin passes the raw field. The app's card check (`checkCardMarkdown` in `mermaid-check.ts`) trims it, reports lines of the field as sent, and refuses a field that leaves a block open at its end.

"Leaves a block open" is one general test, not a list of constructs. `openBlockAtEnd` in `contracts/mermaid-blocks.ts` parses the field, a blank line and a marker paragraph `pi-gui-end-of-field-6c1f`, with the transcript's parser. The field leaves nothing open when the last top-level node is a paragraph whose only content is the marker. Otherwise the last top-level node is the block that swallowed the marker: an open code fence, or an HTML block of CommonMark types 1 to 5 (`<!--`, `<pre`, `<script`, `<style`, `<textarea`, `<?`, `<!X`, `<![CDATA[`), which stay open past blank lines (spike 8). The check names its start line. A fence that the field's own blockquote or list item closes does not swallow the marker, so it passes.

With the trim and this test, joining fields as the cards do draws no diagram that a field check did not see (spike 8). An open plain fence is enough to break a card (spike 7), and so is an open HTML comment (round 2 finding). `validate_mermaid` keeps `checkMermaidMarkdown`: a reply is not joined with other text.

## Spikes

All in throwaway folders under `/tmp`, against the primary checkout's `node_modules` (Mermaid 12.4.1, DOMPurify 3.5.1).

1. **Parse in Node matches Chrome** (`/tmp/mmd-spike2`). 39 diagrams: valid and invalid flowchart, graph, sequence, state, class, er, gantt, pie, mindmap, journey, timeline, gitGraph, quadrant, xychart, sankey, block, packet, architecture, requirement, C4, kanban, an unknown type, an empty source, frontmatter, an `%%{init}%%` directive, a render-only failure, and the bug diagram. Four Node set-ups: the DOMPurify stub, linkedom, jsdom and happy-dom. Every set-up gave the same pass or fail and the same first three error lines as `mermaid.parse` in Google Chrome. The render-only failure (`classDef 1`) parses everywhere and fails only in Chrome's render. Without any set-up, flowchart, state, class, gantt, mindmap and journey throw `DOMPurify.addHook is not a function`.
2. **Worker and module hook in Electron with asar** (`/tmp/mmd-asar`). In an Electron 37 utility process (Node 22.21.1), with the app packed as `app.asar`: an eval worker whose `registerHooks` hook swaps `dompurify` for a stub imported an ESM package from inside the asar, with a nested dynamic import. A file worker inside the asar also worked. A bare `dompurify` import from an eval worker without the hook fails (`ERR_MODULE_NOT_FOUND`), which is why the hook is used.
3. **Real Mermaid in the worker** (`/tmp/mmd-real`). The Decision 2 worker code, in an Electron 37 utility process: 322 ms for one diagram (258 ms of it loading Mermaid), 769 ms for all 39. Every result equal to Chrome. The same code under plain Node 26.4.0: 242 ms and equal results. CI uses Node 22, which has `registerHooks` from 22.15.
4. **Block finding** (`/tmp/mmd-blocks`). `unified` + `remark-parse` + `remark-gfm` + the repo's `remarkMermaidFences` on markdown with a closed block, a block inside a blockquote, a `mermaidx` fence and an open last block returned exactly the closed block and the quoted block, with their sources without `> ` and their fence lines (3 and 9).
5. **CommonJS can load the ESM parsers**. Under Electron's Node 22.21.1 (`ELECTRON_RUN_AS_NODE`), `require("unified")`, `require("remark-parse")` and `require("remark-gfm")` work, and `createRequire(...).resolve("mermaid")` from `apps/desktop` gives `mermaid/dist/mermaid.core.mjs`. The runtime bundle is CommonJS and keeps these packages external.
6. **Trim plus no open fence (round 1, superseded by spike 8)** (`/tmp/mmd-fix1/fuzz.ts`). Its random generator was flawed: `% n` on the low bits of a power-of-two LCG repeats with a short period, so some field pairs never occurred. Spike 8 reruns it with a proper generator. Random fields built from lists, quotes, indented code, open and closed fences of several kinds, tables and HTML, joined as the cards join them (field + field, field + plan diff or app text, app text + field): with the two rules, 0 of about 6,200 composed cards drew a diagram that no field check saw. Without them, 199 of 4,000 did. The prototype in `/tmp/mmd-fix1/proto.cjs` refused the reviewer's four triggers through the real lifecycle harness and the real worker, with no card and no state change.
7. **An open plain fence is enough to break a card** (`/tmp/mmd-fix1/shift.ts`). A plan diff in `planDiff`'s four-backtick fence draws nothing alone. After a `reason` of `Two diagrams change:` and an open ```` ``` ```` fence, the joined card draws one broken diagram made of diff lines.
8. **The field leaves nothing open** (`/tmp/mmd-fix2/fuzz.ts`, `compare.ts`, `direct.ts`, `proto.cjs`). Random fields from 57 fragments: lists, quotes, indented code, tables, setext headings, footnotes, link definitions, open and closed fences of several kinds, every HTML block type with and without its end marker, `<details>` around a diagram, and a plain fence holding an HTML end marker before a `mermaid` fence (the reviewer's shape). 20,000 field pairs, each joined in 5 ways as the cards join them (about 100,000 cards), with a mulberry32 generator. Cards that drew a diagram no field check saw: 1,529 with no rule, 298 with round 1's open-fence rule, and 0 with the end-marker test. Directly, round 1's rule passes all six HTML openers paired with a later end marker (`<!--`, `<pre>`, `<?php`, `<![CDATA[`, `<script>`, `<!DOCTYPE`), and the end-marker test refuses each. On 20,000 single fields, only `code` and `html` nodes ever swallowed the marker. Through the real lifecycle harness and the real worker, the reviewer's Done card trigger is refused in `reason` at line 3 with no card and no state change, and an `ask_user` context with a fence closed by its blockquote shows the card.

## Review bar

The checks prove:

- In the real desktop app (dev build, runtime utility process, the real lifecycle `ask_user` and the real worker check): a card call with the bug diagram is refused with the field, the block, its fence line and the three error lines, and no card shows; the fixed call shows a card with a drawn diagram.
- With the real card check and the real lifecycle: a field is checked trimmed with its own line numbers, and a field that leaves a code fence (Mermaid or plain) or an HTML comment open is refused before any card, for `ask_user`, `set_stage` understanding, summary and reason, and a Plan `amend_contract` reason. An `ask_user` context whose fence is closed by its own blockquote shows the card.
- In the plugin, with a fake check: each of the six card fields is passed to the check with its exact text, a problem refuses the call with that field named, no card shows, and `state.json` does not change.
- In Node, with the real worker check: `validate_mermaid` reports only the broken closed block with its number, fence line and error, skips an open fence, says all blocks parse after the fix, and says no block was found for markdown with only an open fence.
- In the real desktop app: the transcript error for the bug diagram shows the three lines without `Expecting`, and a render-only failure still shows one line.
- The system prompt rule is the new text and names `validate_mermaid`.
- That valid diagrams still render on cards and in replies: the first card scenario, plus the unchanged scenarios of `transcript-diagrams`, which run again because `remarkMermaidFences` moves.

The checks leave out (accepted risks):

- **Render-only failures** (Decision 3). They pass the check.
- **Parse parity with Chrome beyond the spike corpus.** No check compares the worker with the renderer on every diagram type.
- **The packaged app.** No check runs the asar build. Spikes 2 and 5 show that the worker, the hook and the module loading work there.
- **The plugin under plain pi.** It has no check, by design (Decision 4).
- **`set_stage`, `switch_task_kind` and `amend_contract` with the real worker.** The plugin scenario uses a fake check; the real check is proven through `ask_user` and `validate_mermaid`, which share it.
- **Whether models call `validate_mermaid`.** Only the rule text is checked.
- **How the error lines look** (font, size, scroll), and the time a check takes.

## Risks / Trade-offs

- A check adds about 0.3 s to a card call that has a diagram. Calls without a closed `mermaid` block start no worker.
- If the worker cannot start, the card tool call fails with that error, and the model must drop or change the diagram. This is not expected: Mermaid ships with the app.
- A future Mermaid version could call more of DOMPurify while parsing. The card and `validate_mermaid` scenarios would then fail with a `... is not a function` error, so an upgrade shows it.

## Left out

- `answer_subtask_question`: its answer goes to a transcript message, like a reply, not to a card. `propose_epic_plan` and `update_epic_plan`: the app builds the card text and escapes the model's text.
- The plan file and the spec files on the design approval card: they are files, not tool text. A possible follow-up is to check them in the gate into build.
- A render check (Decision 3), auto-repair, and a follow-up message after a broken reply (out of scope by the user's decision).
- A change to `prompts/lead.md` (Decision 6).
- A fallback that shows the card unchecked when the check cannot run (Risks).
