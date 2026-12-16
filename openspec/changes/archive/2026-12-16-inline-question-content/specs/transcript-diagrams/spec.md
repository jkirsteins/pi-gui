## MODIFIED Requirements

### Requirement: Closed mermaid code blocks render as diagrams

The system SHALL render a fenced code block with the language `mermaid` as an SVG diagram in place, in every surface that renders markdown with `MessageMarkdown`: assistant messages, user messages and the tabs of a question's record. It SHALL do so once the block's closing fence is present. It SHALL render the diagram with Mermaid's `strict` security level. Code blocks in any other language SHALL render as plain code blocks, as before.

#### Scenario: A mermaid block shows as a diagram next to an ordinary code block

- **WHEN** a thread holds an assistant message with a paragraph, a closed `mermaid` block with a flowchart from "Start" to "Done", and a closed `ts` block
- **THEN** the message shows one `mermaid-block` element with `data-state="diagram"` that contains an `svg` with the texts "Start" and "Done"
- **AND** the message shows no text "flowchart TD" and no fence characters
- **AND** the `ts` block still shows as `pre > code` with its source text
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-diagrams.spec.ts -g "a closed mermaid block renders as a diagram and other code blocks stay code"`

#### Scenario: User messages and question card tabs render mermaid too

- **WHEN** a thread holds a user message with a closed `mermaid` block (a flowchart from "Ask" to "Answer"), and a confirmation request arrives whose one tab's markdown is a closed `mermaid` block (a flowchart from "Plan" to "Ship")
- **THEN** the user message shows a `mermaid-block` with `data-state="diagram"` whose `svg` contains "Ask" and "Answer"
- **AND** the question's record in the transcript shows a `mermaid-block` with `data-state="diagram"` whose `svg` contains "Plan" and "Ship"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-diagrams.spec.ts -g "user messages and question tabs render mermaid too"`

#### Scenario: Diagram source cannot inject markup

- **WHEN** a thread holds an assistant message with a closed `mermaid` block whose node is `A["<img src=x onerror=window.__mermaidXss=1>"] --> B` and which has the line `click A call alert(1)`
- **THEN** the block shows a diagram
- **AND** the message contains no `img` element and no element with an `onerror` attribute, and `window.__mermaidXss` is undefined
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-diagrams.spec.ts -g "mermaid source cannot inject markup into the transcript"`

#### Scenario: Mermaid loads only when a diagram is shown

- **WHEN** the app starts with a thread selected that has no mermaid block, and the user then selects a second thread whose assistant message has a closed `mermaid` block
- **THEN** the window requests a file whose name starts with `mermaid.core-` only after the second thread is selected, and the diagram shows
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-diagrams.spec.ts -g "mermaid loads only when a thread shows a diagram"`
