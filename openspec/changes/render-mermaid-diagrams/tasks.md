# Tasks

Read design.md first. It fixes the names, markup, config and rules used below.

**Running checks inside a pi thread.** The thread inherits variables that make the app think it runs inside a pi runtime process. Unset them for every e2e check. Each Verified-by command in the spec already starts with the `env -u ...` prefix. Run them exactly as written. Commit and push after each scenario passes.

All e2e tests go in one new file, `apps/desktop/tests/core/mermaid-diagrams.spec.ts`. Seed messages the way `apps/desktop/tests/core/message-markdown.spec.ts` does: create a named thread, close the app, append messages with `appendMessagesToSessionFile`, and launch again. Use the scripted model (`startScriptedOpenAiServer`, `seedScriptedModelAgentDir`) only where a scenario needs a live reply.

## 1. Dependency and rendering

- [x] 1.1 Add `mermaid` with the exact version `12.4.1` to `apps/desktop/package.json` dependencies (`pnpm --filter @pi-gui/desktop add mermaid@12.4.1 --save-exact`). Commit the lockfile change with it.
- [x] 1.2 Write the test "a closed mermaid block renders as a diagram and other code blocks stay code" for the scenario "A mermaid block shows as a diagram next to an ordinary code block". Run it and see it fail.
- [x] 1.3 In `message-markdown.tsx`, add `remarkMermaidFences` and the `pre` override as in design.md decision 3. Add the plugin to both remark plugin lists.
- [x] 1.4 Create `apps/desktop/src/features/conversation/mermaid-block.tsx` with `MermaidBlock` as in design.md decisions 2, 4 and 5, including the theme from `useActiveTheme()`. Add the three strings to `apps/desktop/src/i18n/messages/en.ts`. Add `.message__mermaid`, `.message__mermaid-toolbar`, `.message__mermaid-diagram` and `.message__mermaid-error` styles to `apps/desktop/src/styles/timeline.css`: the toolbar sits above the content and aligns right, its button uses the app's small ghost-button look, the error line uses the muted error colour, and the diagram box follows design.md decision 6. Make the 1.2 test pass.
- [x] 1.5 Write and pass "user messages and question card tabs render mermaid too". Seed the user message with `appendMessagesToSessionFile` (role `user`). Send the confirmation with the `ask()` helper copied from `apps/desktop/tests/core/question-cards.spec.ts` (`emitTestSessionEvent` with a `hostUiRequest` of kind `confirm` and one tab), and look for the block inside the question card.
- [x] 1.6 Write and pass "mermaid source cannot inject markup into the transcript".
- [x] 1.7 Write and pass "mermaid loads only when a thread shows a diagram". Seed two threads: "Plain thread" with a markdown-only assistant message and "Diagram thread" with a closed mermaid block. In the first run select "Plain thread" last, so the second launch opens it. In the second launch, collect `window.on("request")` URLs, wait until the plain message shows, select "Diagram thread", then expect a URL whose last path part starts with `mermaid.core-` and the diagram. Because ES modules load once, a startup load of mermaid would leave no request after the switch, and the test fails.

## 2. Errors and streaming

- [x] 2.1 Write and pass "invalid mermaid shows its source and a short error".
- [x] 2.2 Write and pass "an open mermaid fence shows source while streaming and renders once closed". Use a scripted reply `{ chunks: [part1, part2], pause }` where `part1` ends inside the open fence and `pause` is a promise the test resolves after its first checks.

## 3. Source toggle, theme and size

- [x] 3.1 Write and pass "the source toggle switches between diagram and source".
- [x] 3.2 Write and pass "diagrams follow the light and dark theme". Switch the theme as `apps/desktop/tests/core/settings-appearance.spec.ts` does (Settings > Appearance > the "Dark" radio), then go back to the thread. Read the fill with `getComputedStyle` on the first `.node rect` (or the first `.node` shape) inside the block's `svg`.
- [x] 3.3 Write and pass "a wide diagram scrolls inside the message column". Measure as the wide-table test in `message-markdown.spec.ts` does, with a 1 px tolerance.

## 4. Prompt rule

- [x] 4.1 Write the test "the system prompt tells the model to draw diagrams in mermaid": a thread sends "hello" to a scripted model that answers "hi"; read the request's message with role `system` as `bundled-mcp-servers.spec.ts` does; import `MERMAID_DIAGRAM_GUIDELINE` from `apps/desktop/electron/orchestration/orchestration-runtime.ts` and assert the `<rules>` block contains `- ${MERMAID_DIAGRAM_GUIDELINE}`. Run it and see it fail.
- [x] 4.2 Add `MERMAID_DIAGRAM_GUIDELINE` and the `before_agent_start` handler to `createOrchestrationRuntimeExtension` as in design.md decision 7. Make the 4.1 test pass.

## 5. Wrap up

- [x] 5.1 Run `pnpm check` and fix what it reports.
- [x] 5.2 Run the whole `apps/desktop/tests/core/mermaid-diagrams.spec.ts` and `apps/desktop/tests/core/message-markdown.spec.ts` with the `env -u ...` prefix.

## Review fix round 1

Source: the reviewer's first full review of PR #64 at `3a8f4a73` (`.pi/task/review-log.md`). Findings are numbered 1 to 11 in the order of that log. Run every e2e check with the `env -u ...` prefix from the top of this file. Run `pnpm --dir apps/desktop build` before e2e checks, because `test:e2e:runner` builds but a direct Playwright run does not.

The designer's probes for these fixes are in `/tmp/mermaid-fix-spike/` (`fences2.mjs` for R1.1, `pw/wheel.spec.ts` for R1.5) and `/tmp/mermaid-spike/run6.cjs`, `run7.cjs` (findings 2, 3, 4).

Tasks R1.3, R1.4 and R1.5 implement scenario wording that changed in this round: the widened "Invalid mermaid shows its source and a short error", the wheel line in "A wide diagram scrolls inside the message column", and the new requirement "Diagram source cannot override the theme or the size" with its scenario "Diagram config cannot change the theme or the size". Do them only after the lead says the user approved the changed contract.

- [x] R1.1 (finding 1) Detect the closing fence from the parser's own tokens, not from the raw text.
  1. Create `apps/desktop/src/features/conversation/mermaid-fences.ts`. Move `remarkMermaidFences` there from `message-markdown.tsx` unchanged, export it, and import it in `message-markdown.tsx`. Delete the `MermaidNode` interface and `isClosedFence` from `message-markdown.tsx`.
  2. Write `apps/desktop/tests/unit/mermaid-fences.spec.ts` with one test, "mermaid fences are closed exactly when the markdown parser closes them". Load `react-markdown`, `remark-gfm` and `react-dom/server` with `jiti`, as `tests/unit/tool-input-validation.spec.ts` loads `@earendil-works/pi-ai`. Import `remarkMermaidFences` from `../../src/features/conversation/mermaid-fences`. For each case, render `createElement(ReactMarkdown, { remarkPlugins: [remarkGfm, remarkMermaidFences] }, text)` with `renderToStaticMarkup`, collect every `data-mermaid="(open|closed)"` value in order with a regex, join them with `,`, and compare. Cases (text -> expected):
     - ```` ```mermaid\nflowchart TD\nA-->B\n``` ```` -> `closed`
     - the same lines joined with `\r\n` -> `closed`
     - the same lines joined with `\r` -> `closed`
     - `> ```mermaid\n> flowchart TD\n> A-->B\n> ``` ` -> `closed`
     - `> ```mermaid\n> flowchart TD\n> A-->B\n> > ``` ` -> `open`
     - `> > ```mermaid\n> > flowchart TD\n> > A-->B\n>\t> ``` ` -> `closed`
     - `- outer\n  - inner\n\n    ```mermaid\n    flowchart TD\n    A-->B\n    ``` ` -> `closed`
     - ```` ```mermaid\nflowchart TD\nA-->B\n    ``` ```` -> `open`
     - `- outer\n  - item\n\n    ```mermaid\n    flowchart TD\n    A-->B\n\t``` ` -> `closed`
     - `~~~mermaid\nflowchart TD\nA-->B\n~~~~` -> `closed`
     - `~~~~mermaid\nflowchart TD\nA-->B\n~~~` -> `open`
     - ```` ````mermaid\nflowchart TD\nA-->B\n``` ```` -> `open`
     - ```` ```mermaid\nflowchart TD\nA--> ```` -> `open`
     - ```` ```mermaid\n``` ```` -> `closed`
     - ```` ```mermaid\nA\n```\n\n```mermaid\nB ```` -> `closed,open`
     - `> ```mermaid\n> A-->B\n\nafter` -> `open`
     Run it with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mermaid-fences.spec.ts` and see it fail on 5 cases (CR only, the extra `>` inside a quote, the tab in a nested quote, the four-space indent at root, the tab in a list).
  3. Replace the body of `mermaid-fences.ts` with the token approach. Use these imports: `import type { Code, Root, RootContent } from "mdast"`, `import type { CompileContext, Extension } from "mdast-util-from-markdown"`, `import type { Processor } from "unified"`. The function is `export function remarkMermaidFences(this: Processor): (tree: Root) => void`. In it:
     - `const closed = new WeakSet<Code>();`
     - Build `const extension: Extension = { exit: { codeFencedFenceSequence(this: CompileContext) { ... } } }`. In the handler, return when `this.data.flowCodeInside` is not `true`; that is the opening fence. Otherwise walk `this.stack` from the top down, and add the first node with `type === "code"` to `closed`.
     - Register it the way remark-gfm does: `const data = this.data(); (data.fromMarkdownExtensions ??= []).push(extension);`
     - Return a transformer that visits every node (a small recursive function over `children`, as today). For each `code` node with `lang === "mermaid"`, set `node.data = { ...node.data, hProperties: { ...node.data?.hProperties, dataMermaid: closed.has(node) ? "closed" : "open" } }`.
     Why this works: mdast-util-from-markdown 2.0.3 has no default handler for `codeFencedFenceSequence`. Its `codeFencedFence` exit handler sets `flowCodeInside` only after the opening fence. So the handler sees `flowCodeInside === true` only for a closing fence that micromark accepted, under its own container, indent, tab and newline rules. The designer's spike `/tmp/mermaid-fix-spike/fences2.mjs` passes all 16 cases with this code.
  4. The unit test passes. `apps/desktop/tests/core/message-markdown.spec.ts` and every test in `mermaid-diagrams.spec.ts` still pass.

- [x] R1.2 (finding 4) Always remove Mermaid's temporary render element. In `MermaidBlock`'s effect in `mermaid-block.tsx`:
  1. After `await mermaid.parse(source)`, return when `cancelled` is true.
  2. Compute `const renderId = \`${idBase}-${renderCounter++}\`` and call `mermaid.render(renderId, source)` inside `try { ... } finally { document.getElementById(\`d${renderId}\`)?.remove(); }`. The outer `catch` that sets the error state stays as it is.
  The `finally` runs on success, on failure, and after an unmount, because the async function finishes even when the effect was cleaned up. On success, mermaid has already removed the element, so the call does nothing.
  Proof: the changed invalid-source test in R1.4. Its second block (`classDef 1 fill:red` / `class A 1`) passes `parse` and throws in `render` ("Failed to execute 'insertRule'"), which left `#dmermaid-...` in the page before this fix (reviewer's `render-error.spec.ts`; designer's `/tmp/mermaid-spike/run7.cjs` reproduced `#dm10`).

- [x] R1.3 (finding 3) Diagram config cannot override the app's policy. In `mermaid-block.tsx`, add a module constant:
  ```ts
  const SECURE_KEYS = [
    "secure", "securityLevel", "startOnLoad", "maxTextSize", "suppressErrorRendering", "maxEdges",
    "theme", "themeVariables", "themeCSS", "darkMode", "useMaxWidth", "dompurifyConfig",
  ];
  ```
  and pass `secure: SECURE_KEYS` to `mermaid.initialize`. The first six are mermaid 12.4.1's defaults (`defaultConfig.secure`). Mermaid's `sanitize` removes secure keys from frontmatter and `%%{init}%%` config at every nesting level, so `flowchart.useMaxWidth` is removed too. `dompurifyConfig` is included so a diagram cannot loosen the sanitizer. Designer's spike `/tmp/mermaid-spike/run7.cjs`, in Electron 37 with a dark theme: without the list, frontmatter `theme: default` gave fill `#ECECFF`, `%%{init: {"theme": "forest"}}%%` gave `#cde498`, and frontmatter or init `useMaxWidth: true` gave `width="100%"`. With the list: fill `#1f2020` in both cases and a fixed `width="5928"` (flowchart) and `width="450"` (sequence).
  Write the test "diagram config cannot change the theme or the size" in `mermaid-diagrams.spec.ts`, for the new scenario "Diagram config cannot change the theme or the size":
  - Seed one assistant message "Config answer" with three blocks. Block 1 is the plain `flowchart("Start", "Done")`. Block 2 is the same flowchart with the frontmatter lines `---`, `config:`, `  theme: default`, `  themeVariables:`, `    primaryColor: "#ff0000"`, `---` after the opening fence. Block 3 is the 31-node `flowchart LR` chain of the wide test, with the frontmatter `---`, `config:`, `  flowchart:`, `    useMaxWidth: true`, `---`.
  - Switch to Dark in Settings > Appearance, as the theme test does, and go back to the thread.
  - Assert that all three blocks have `data-state="diagram"` and `data-theme="dark"` and contain one `svg`.
  - Read the first node shape's computed `fill` in blocks 1 and 2 with the theme test's `nodeFill` selector, and assert they are equal and not empty.
  - Assert that block 3's `svg` has a `width` attribute matching `/^\d+(\.\d+)?$/`, and that its bounding width is greater than the row's `.message__content` `clientWidth`.
  Run it before the `SECURE_KEYS` change and see it fail on the fill and the width.

- [x] R1.4 (findings 4 and 7) Strengthen "invalid mermaid shows its source and a short error" to the new scenario wording:
  - Seed two blocks before "After the diagram": block 1 is `flowchart TD` / `A-->`; block 2 is `flowchart TD` / `A[Start] --> B[Done]` / `classDef 1 fill:red` / `class A 1`.
  - For each block, assert `data-state="error"`, and `toHaveText` on `pre > code` with its exact source lines joined with `\n`.
  - For each block, assert that `.message__mermaid-error` has count 1 and is visible. Its text must match `/^Diagram could not be rendered: \S/`. Its `innerText` must contain no `\n`.
  - Keep the "After the diagram" check and `[id^="dmermaid-"]` count 0.

- [x] R1.5 (finding 10) In "a wide diagram scrolls inside the message column", after the existing geometry poll:
  1. Call `scroller.scrollIntoViewIfNeeded()` and `scroller.hover()`, where `scroller` is the row's `.message__mermaid-diagram` locator.
  2. Call `window.mouse.wheel(300, 0)`.
  3. `expect.poll(() => scroller.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)`.
  Designer's spike `/tmp/mermaid-fix-spike/pw/wheel.spec.ts`, on the built app: the wheel scrolled the block. After setting `overflow-x: hidden` on it, the same wheel left `scrollLeft` at 0.

- [x] R1.6 (finding 5) In "mermaid source cannot inject markup into the transcript", after the `data-state` check, assert that `block.locator("svg")` has count 1, and that `block.locator("svg .node")` has count 2 (nodes A and B).

- [x] R1.7 (finding 6) Rewrite the request capture in "mermaid loads only when a thread shows a diagram":
  1. After `launchSeeded` returns, attach `window.on("request", (request) => urls.push(request.url()))`.
  2. Then call `await window.reload()`, `await window.waitForFunction(() => Boolean(window.piApp))` and `await waitForWorkspaceByPath(window, workspacePath)`. The reload starts a fresh navigation, so the listener sees every request from `index.html` on, including the module graph.
  3. Assert that `urls` contains a URL ending in `/index.html`. This proves the capture covers the navigation.
  4. Wait until "Plain answer" is visible. Then take `const atSelection = urls.length` immediately before `selectSession(window, "Diagram thread")`.
  5. After the selection, assert that the block's `svg` contains "Lazy" and "Loaded". Then assert that `urls.slice(0, atSelection).some(isMermaidChunk)` is false and `urls.slice(atSelection).some(isMermaidChunk)` is true.
  Designer's spike on the built app: the reload captured `index.html`, `index-*.js` and `index-*.css`, no mermaid chunk before the selection, and `mermaid.core-*.js` after it.

- [x] R1.8 (finding 8) In "an open mermaid fence shows source while streaming and renders once closed", replace the `toContainText("A[Start] -->")` check with `toHaveText("flowchart TD\n  A[Start] -->")` on `row.locator("pre > code")`, before calling `resume()`.

- [x] R1.9 (finding 9) In "the source toggle switches between diagram and source", replace `toContainText("flowchart TD")` with `toHaveText("flowchart TD\n  A[Start] --> B[Done]")` on `block.locator("pre > code")`.

- [x] R1.10 (finding 11) In "the system prompt tells the model to draw diagrams in mermaid", replace the `toContain` check. Split `rules` on `\n`, then trim each line and drop empty lines. Assert that the resulting array contains the exact element `` `- ${MERMAID_DIAGRAM_GUIDELINE}` `` with `expect(lines).toContain(...)`, which compares array elements with `===`. Then assert that no other line contains `MERMAID_DIAGRAM_GUIDELINE` as a substring: `lines.filter((line) => line.includes(MERMAID_DIAGRAM_GUIDELINE))` has length 1.

- [x] R1.11 Run `pnpm check`, the unit test from R1.1, and the whole `apps/desktop/tests/core/mermaid-diagrams.spec.ts` and `apps/desktop/tests/core/message-markdown.spec.ts`. Commit and push.

Refuted:

- Finding 2 (Mermaid image shapes can make a network request) is refuted as a blocker for this change. The request is real: `/tmp/mermaid-spike/run6.cjs` saw `A@{ img: "http://127.0.0.1:4791/..." }` fetch from the local server in Electron. But it adds no new exposure. The same transcript already loads remote images on open. `MessageMarkdown` passes markdown images through: react-markdown 10 renders `![x](https://evil.example/track.png)` as `<img src="https://evil.example/track.png">`, and nothing in main blocks renderer requests (`webRequest` is not used in `apps/desktop/electron`). The contract asks for no script or markup injection (Scenario "Diagram source cannot inject markup"). A request is neither. Blocking remote loads in the transcript is a separate, transcript-wide policy, for markdown images and diagrams alike. It belongs in the backlog, not in this change.
