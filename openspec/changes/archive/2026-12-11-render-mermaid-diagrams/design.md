## Context

- `MessageMarkdown` (`apps/desktop/src/features/conversation/message-markdown.tsx`) renders every transcript message with react-markdown 10 and remark-gfm. Its `code` component prints code as plain text. It is memoized on `text`, because the timeline re-renders on every streaming tick.
- The main window has no Content Security Policy, so inline `<style>` inside an SVG is allowed.
- `useActiveTheme()` (`apps/desktop/src/ui/active-theme.ts`) gives components the active theme, including `variant` (`"light"` or `"dark"`), and re-renders them when it changes.
- pi builds the `<rules>` list of the system prompt from `systemPromptOptions.promptGuidelines`. A `before_agent_start` handler may push into `event.systemPromptOptions.promptGuidelines`. pi re-normalizes the options from the base options on every run, so a push does not pile up across runs.
- The orchestration built-in (`createOrchestrationRuntimeExtension` in `apps/desktop/electron/orchestration/orchestration-runtime.ts`) runs in every thread's runtime process.

## Goals / Non-Goals

**Goals:**

- Closed mermaid fences render as diagrams; everything else renders as today.
- No cost at startup and no change to the renderer/main/preload boundary.
- The model is told to use mermaid for diagrams.

**Non-Goals:**

- An agent tool to render or validate diagrams.
- Other diagram languages, export, zoom, or a full-screen view.
- Mermaid themes built from the app's theme preset colours. Mermaid's own `default` and `dark` themes are enough.

## Decisions

### 1. Library: `mermaid` 12.4.1

12.4.1 is the latest release (1 December 2026). It renders flowchart, sequence, state, class and ER diagrams in Electron 37 (spike 1). Its `engines` field asks for Node 22.12 or later. That only matters for tooling, because the code runs in the renderer. CI uses Node 22. Pin the exact version `12.4.1` in `apps/desktop/package.json`, so a minor release cannot change rendering under the tests.

### 2. Lazy load with a dynamic import

`mermaid-block.tsx` loads the library with `import("mermaid")` the first time a block renders, and keeps the promise in a module-level variable. Vite splits mermaid into its own chunks. In spike 2 the entry chunk stayed 2 KB and mermaid went into about 60 lazy chunks (5.4 MB, core chunk 696 kB). The chunk names contain `mermaid` (for example `mermaid.core-<hash>.js`), so a test can see whether it was loaded.

### 3. Only closed fences render

A remark plugin, `remarkMermaidFences` (in `mermaid-fences.ts`), runs after remark-gfm. It asks the parser whether a fence was closed, instead of re-reading the raw text. It adds a mdast-util-from-markdown extension with an `exit` handler for the micromark token `codeFencedFenceSequence`. The handler runs for the opening and the closing fence sequence. `this.data.flowCodeInside` is `true` only for the closing one. The handler then records the `code` node on top of `this.stack` as closed. So the result follows micromark's own rules for containers, indents, tabs and newlines. (Review fix round 1 replaced a text-based check, which got 5 of the reviewer's 12 cases wrong. See spike 8.) For each mdast `code` node with `lang === "mermaid"`, the plugin then sets `node.data.hProperties.dataMermaid` to `"closed"` or `"open"`. mdast-util-to-hast puts `hProperties` on the `<code>` element (spike 3).

`markdownComponents()` gets a `pre` override. When the hast `pre` node's first child is a `code` element whose `properties.dataMermaid` is `"closed"`, it renders `<MermaidBlock source={...} />` with the code text without its trailing newline. Otherwise it renders `<pre>{children}</pre>` as today.

So while a message streams, an open mermaid fence is an ordinary code block. No parse runs and no error shows. When the closing fence arrives, the block becomes a diagram. Rendering waits for the closing fence, not for the end of the message, so text after the diagram can keep streaming. `MermaidBlock` is memoized on `source`, so later streaming ticks do not re-render the SVG.

Add `remarkMermaidFences` to both plugin lists in `MessageMarkdown` (`REMARK_PLUGINS` and the workspace file line list).

### 4. Render flow in `MermaidBlock`

```ts
export const MermaidBlock = memo(function MermaidBlock({ source }: { readonly source: string }): JSX.Element
```

State: `{ status: "pending" } | { status: "diagram"; svg: string } | { status: "error"; message: string }` plus `showSource: boolean`.

In an effect on `[source, theme]` (`theme` is `"dark"` when `useActiveTheme().variant === "dark"`, else `"default"`):

1. Load mermaid (decision 2).
2. Call `mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme, ...NO_MAX_WIDTH })`. `NO_MAX_WIDTH` sets `{ useMaxWidth: false }` for `flowchart`, `sequence`, `state`, `class`, `er`, `gantt`, `journey`, `pie`, `mindmap`, `gitGraph`, `timeline`, `requirement`, `c4`, `quadrantChart`, `xyChart`, `sankey`, `block`, `packet` and `architecture`.
   It also passes `secure` with mermaid's six default secure keys plus `theme`, `themeVariables`, `themeCSS`, `darkMode`, `useMaxWidth` and `dompurifyConfig`. Mermaid removes secure keys from frontmatter and `%%{init}%%` config at every nesting level, so a diagram cannot change the theme, the size or the sanitizer (spike 8).
3. `await mermaid.parse(source)`. On error, set `error` with the first line of the error message and stop. Parsing first avoids render work for sources that cannot draw.
4. `const { svg } = await mermaid.render(id, source)`, inside `try ... finally`. The `finally` removes `#d<id>`, the temporary element mermaid leaves in `document.body` when a render fails after a successful parse (spike 4, spike 8). `id` is `"mermaid-" + useId()` with every character outside `[A-Za-z0-9_-]` removed, plus a counter so a re-render gets a fresh id. On error, set `error` as in step 3.
5. Set `diagram`. Ignore the result when the effect was cleaned up meanwhile.

`mermaid.initialize` is global, but mermaid queues renders, and all blocks use the same theme at a time, so blocks do not fight.

The SVG goes into the DOM with `dangerouslySetInnerHTML`. Mermaid's `strict` level runs the output through DOMPurify, disables `click` handlers, and encodes HTML in labels. In spike 1, a label `<img src=x onerror=alert(1)>` and a `click A call alert(1)` line produced no `onerror` attribute and no `<script>`.

### 5. Markup and test hooks

```html
<div
  class="message__mermaid"
  data-testid="mermaid-block"
  data-state="pending|diagram|error"
  data-theme="default|dark"
>
  <div class="message__mermaid-toolbar">
    <button type="button" aria-pressed="false|true">Show source | Show diagram</button>
  </div>
  <!-- showSource or status !== "diagram": -->
  <pre><code class="language-mermaid">source</code></pre>
  <!-- status === "error": -->
  <p class="message__mermaid-error" role="status">
    Diagram could not be rendered: first line of error
  </p>
  <!-- status === "diagram" and !showSource: -->
  <div class="message__mermaid-diagram">svg</div>
</div>
```

- The toggle button shows only when `status === "diagram"`. Its label is "Show source" when the diagram shows, and "Show diagram" when the source shows. `aria-pressed` is `true` when the source shows.
- While `pending`, the block shows the source, so the content does not jump from nothing to a diagram.
- Strings go into `apps/desktop/src/i18n/messages/en.ts` as `conversation.mermaid.showSource` ("Show source"), `conversation.mermaid.showDiagram` ("Show diagram") and `conversation.mermaid.renderError` ("Diagram could not be rendered: {message}"). Use `useTranslation()`.
- Copy: no copy button. The source view is a normal code block, and the user can select it. This keeps the block to one control.

### 6. Size

The styles live in `apps/desktop/src/styles/timeline.css`, next to the other `.message__*` rules. `.message__mermaid-diagram` has `overflow-x: auto` and `max-width: 100%`. The rule `.message__mermaid-diagram svg` sets `width: auto`, `height: auto` and `max-width: none`. This overrides the base `svg` rule in `base.css`, which sizes every svg to 16 px by 16 px. The SVG keeps the pixel width and height mermaid writes (decision 4 step 2). In spike 5, `useMaxWidth: false` gave fixed `width` and `height` attributes for every tested diagram type. Without it, mermaid writes `width="100%"` and the SVG shrinks a wide diagram until it is unreadable. The existing table scroller (`.message__table-scroll`) works the same way.

### 7. The prompt rule

In `createOrchestrationRuntimeExtension`, add:

```ts
pi.on("before_agent_start", (event) => {
  event.systemPromptOptions.promptGuidelines.push(MERMAID_DIAGRAM_GUIDELINE);
});
```

```ts
export const MERMAID_DIAGRAM_GUIDELINE =
  "When a diagram helps (flowcharts, sequence diagrams, state machines, architecture or data flow), write it as a fenced code block with the language mermaid. pi-gui renders it as a diagram. Do not draw diagrams with ASCII art.";
```

The orchestration built-in is the place for pi-gui's own instructions to the model, and it runs in every thread. A new built-in would show a new row in Settings and change the built-in list that several tests pin, for one line of prompt. If the user disables orchestration, the rule goes with it. That is acceptable.

## Spikes

All spikes ran outside the worktree in `/tmp/mermaid-spike`.

1. **Mermaid in Electron.** mermaid 12.4.1, bundled by Vite 6, loaded in the repo's Electron 37.10.3 (Chromium 138) through Playwright `_electron`, with `contextIsolation` and `sandbox` on. Flowchart, sequence, state, class and ER sources rendered to SVG. A flowchart render took about 420 ms including the first load. With `securityLevel: "strict"`, a label `<img src=x onerror=alert(1)>` and a `click` line gave an SVG with no `onerror` and no `<script>`. No page errors.
2. **Lazy chunks.** `vite build` of an entry that only does `await import("mermaid")`: entry chunk 2.2 KB, 62 chunk files, 5.4 MB in total, largest `elk` at 1.5 MB, core `mermaid.core-<hash>.js` at 696 kB.
3. **Closed fence detection.** react-markdown 10 + remark-gfm from the repo, rendered with `react-dom/server`. A remark plugin set `hProperties.dataMermaid`, and a `pre` override read it from `node.children[0].properties.dataMermaid`. Closed top-level fence: detected. Unclosed fence at the end of the text: `"open"`, rendered as a normal `pre > code.language-mermaid`. A `ts` block: unchanged. A closed fence inside a blockquote ends with `> ` + backticks, so the plugin must strip leading `>` and spaces from the last line (decision 3).
4. **Invalid source.** `mermaid.render` on `flowchart TD\n A-->` rejected with "Parse error on line 3: ..." and left an element `#d<id>` in `document.body`. Calling `mermaid.parse` first rejected with the same error and left nothing. A partial source (`flowchart TD\n A[Sta`) also fails to parse, which is why only closed fences render.
5. **Size and theme.** Default config: `width="100%"` and `style="max-width: 5928px"` for a 30-node left-to-right chain. With `useMaxWidth: false`: fixed `width` and `height` for flowchart, sequence, state, class and ER. Node fill is `#ECECFF` with `theme: "default"` and `#1f2020` with `theme: "dark"`.
6. **Prompt rule.** With pi-coding-agent 1.8.0, `normalizeBuildSystemPromptOptions` on the base options, a push to `promptGuidelines`, then `buildSystemPrompt`: the rule appears as the first item of `<rules>`, and the base options stay unchanged.

7. **Fence detection from parser tokens (review fix round 1).** `/tmp/mermaid-fix-spike/fences2.mjs`: the `codeFencedFenceSequence` exit handler gave the expected open or closed result for 16 cases. These cover CR, CRLF, quotes, nested quotes with tabs, lists with tabs, an over-indented fence, longer and shorter fences, two blocks, and a quote that ends early. The old text check failed 5 of the reviewer's 12.
8. **Config overrides and render failure (review fix round 1).** `/tmp/mermaid-spike/run7.cjs` in Electron 37, dark theme. With mermaid's default `secure` list, frontmatter `theme: default` gave fill `#ECECFF`, an init `theme: forest` gave `#cde498`, and `useMaxWidth: true` in frontmatter or init gave `width="100%"`. With the extended list, both fills were `#1f2020`, and the widths were fixed (5928 for the flowchart, 450 for the sequence diagram). A flowchart with `classDef 1 fill:red` passed `parse`, failed in `render`, and left `#dm10` in the body.
9. **Remote images (review finding 2, refuted).** `/tmp/mermaid-spike/run6.cjs`: a node `A@{ img: "http://127.0.0.1:4791/..." }` made a request, and a `themeCSS` `@import` did not. Markdown images in the same transcript already load remote URLs on open (react-markdown renders `![x](https://...)` as `<img>`, and main has no `webRequest` filter). So diagrams add no new exposure. A transcript-wide remote-load policy belongs in the backlog.

## Risks / Trade-offs

- The packaged app grows by about 5 MB of renderer chunks. Startup does not load them.
- `mermaid.initialize` is global state. A theme switch while a render is queued could render one block with the old theme. The effect re-runs on the theme change, so the block ends up right.
- Mermaid's `default` and `dark` themes do not match every app preset's colours. They do match light versus dark.
- A model may still answer with ASCII art. The rule makes mermaid the expected format; it cannot force it.
