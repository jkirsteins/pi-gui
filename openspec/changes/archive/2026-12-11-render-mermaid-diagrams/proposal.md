## Why

A user asked the agent in pi-gui to "draw a flowchart". The agent drew ASCII art inside a plain code block. The block wrapped in the transcript and was unreadable. The transcript has no way to show a real diagram, and the model is not told that it could use one.

## What Changes

- A fenced code block with the language `mermaid` in an assistant message, a user message or a question card tab renders as an SVG diagram in place. The `mermaid` npm library renders it in the renderer process, with Mermaid's `strict` security level. The library loads lazily, the first time a message shows a diagram, so app startup does not pay for it.
- Invalid Mermaid source does not break the message. The block shows the source and a short error line.
- While a message streams and the mermaid fence is not closed yet, the block is an ordinary code block that shows the source. It becomes a diagram once the closing fence arrives. No parse errors appear while the source is incomplete.
- Each diagram has one small button that switches between the diagram and its source. The source view is a normal code block, so the user can select and copy it.
- The diagram uses Mermaid's light theme in a light app theme and its dark theme in a dark app theme, and re-renders when the user switches.
- A diagram keeps its natural size. A diagram wider than the message column scrolls sideways inside its own block. The transcript never scrolls sideways.
- pi-gui adds one rule to the system prompt of every thread: draw diagrams as `mermaid` code blocks, not as ASCII art.
- Code blocks in any other language render exactly as before.

Out of scope: a tool that lets the agent render or validate a diagram, other diagram languages (PlantUML, Graphviz), and exporting diagrams to files.

## Capabilities

### New Capabilities

- `transcript-diagrams`: Mermaid code blocks in transcript messages render as diagrams, and the model is told to use them.

### Modified Capabilities

None.

## Impact

- `apps/desktop/package.json` and `pnpm-lock.yaml`: new dependency `mermaid` (12.4.1) and its packages.
- New `apps/desktop/src/features/conversation/mermaid-fences.ts`: the remark plugin that marks each mermaid fence closed or open.
- `apps/desktop/src/features/conversation/message-markdown.tsx`: adds that plugin, and a `pre` override that renders closed fences with a new component.
- New `apps/desktop/src/features/conversation/mermaid-block.tsx`: the component that renders a diagram.
- `apps/desktop/src/styles/timeline.css`: styles for the diagram block, its toolbar and its error line. They include an override of the base `svg` rule in `base.css` (16 px by 16 px), so a diagram keeps its own size.
- `apps/desktop/src/i18n/messages/en.ts`: three new strings.
- `apps/desktop/electron/orchestration/orchestration-runtime.ts`: a `before_agent_start` handler that adds the prompt rule.
- New tests: `apps/desktop/tests/core/mermaid-diagrams.spec.ts` (Electron) and `apps/desktop/tests/unit/mermaid-fences.spec.ts` (unit).
- Affected files also include `.pi/task/review-log.md`, where this pull request records its review findings, as earlier pull requests did. It is not product behaviour and has no scenario.
- The renderer build gains about 5 MB of lazy chunks. The startup chunk does not change.
- Every surface that uses `MessageMarkdown` gets the rendering: assistant messages, user messages and question card tabs. This costs nothing extra and keeps one markdown path. A scenario covers each surface.
