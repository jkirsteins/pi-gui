# Tasks

Read design.md first. It fixes the names, markup, config and rules used below.

**Running checks inside a pi thread.** The thread inherits variables that make the app think it runs inside a pi runtime process. Unset them for every e2e check. Each Verified-by command in the spec already starts with the `env -u ...` prefix. Run them exactly as written. Commit and push after each scenario passes.

All e2e tests go in one new file, `apps/desktop/tests/core/mermaid-diagrams.spec.ts`. Seed messages the way `apps/desktop/tests/core/message-markdown.spec.ts` does: create a named thread, close the app, append messages with `appendMessagesToSessionFile`, and launch again. Use the scripted model (`startScriptedOpenAiServer`, `seedScriptedModelAgentDir`) only where a scenario needs a live reply.

## 1. Dependency and rendering

- [x] 1.1 Add `mermaid` with the exact version `12.4.1` to `apps/desktop/package.json` dependencies (`pnpm --filter @pi-gui/desktop add mermaid@12.4.1 --save-exact`). Commit the lockfile change with it.
- [x] 1.2 Write the test "a closed mermaid block renders as a diagram and other code blocks stay code" for the scenario "A mermaid block shows as a diagram next to an ordinary code block". Run it and see it fail.
- [x] 1.3 In `message-markdown.tsx`, add `remarkMermaidFences` and the `pre` override as in design.md decision 3. Add the plugin to both remark plugin lists.
- [x] 1.4 Create `apps/desktop/src/features/conversation/mermaid-block.tsx` with `MermaidBlock` as in design.md decisions 2, 4 and 5, including the theme from `useActiveTheme()`. Add the three strings to `apps/desktop/src/i18n/messages/en.ts`. Add `.message__mermaid`, `.message__mermaid-toolbar`, `.message__mermaid-diagram` and `.message__mermaid-error` styles to `apps/desktop/src/styles/main.css`: the toolbar sits above the content and aligns right, its button uses the app's small ghost-button look, the error line uses the muted error colour, and the diagram box follows design.md decision 6. Make the 1.2 test pass.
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
