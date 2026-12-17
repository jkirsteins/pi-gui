# transcript-diagrams Specification

## Purpose

Defines how pi-gui shows Mermaid diagrams in transcript messages, and how it tells the model to draw diagrams as Mermaid code blocks.

## Requirements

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

### Requirement: Invalid and incomplete mermaid source shows as source

The system SHALL show a mermaid block whose source does not parse, or parses but fails to render, as its source plus one short error line, and SHALL render the rest of the message as usual. While a mermaid block's closing fence is missing, as during streaming, the system SHALL show the block as an ordinary code block with no error, and SHALL render the diagram once the closing fence arrives.

#### Scenario: Invalid mermaid shows its source and a short error

- **WHEN** a thread holds an assistant message with two closed `mermaid` blocks, followed by a paragraph "After the diagram": the first is `flowchart TD` / `A-->`, which does not parse; the second is `flowchart TD` / `A[Start] --> B[Done]` / `classDef 1 fill:red` / `class A 1`, which parses but fails to render
- **THEN** each block has `data-state="error"`, shows its whole source as the exact text of its `pre > code`, and shows one visible error element whose text is a single line that starts with "Diagram could not be rendered: " followed by a non-empty message
- **AND** the paragraph "After the diagram" shows, and the page has no element whose id starts with `dmermaid-`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-diagrams.spec.ts -g "invalid mermaid shows its source and a short error"`

#### Scenario: An open fence shows source while streaming and renders once closed

- **WHEN** a scripted model streams a reply whose first part ends inside an open `mermaid` fence (`flowchart TD` / `A[Start] -->`) and then pauses
- **THEN** the streaming message shows `pre > code` with the partial source, no `mermaid-block` element, and no text "Diagram could not be rendered"
- **WHEN** the model sends the rest (` B[Done]`, the closing fence, and a paragraph "Finished")
- **THEN** the message shows a `mermaid-block` with `data-state="diagram"` whose `svg` contains "Done", and the paragraph "Finished"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-diagrams.spec.ts -g "an open mermaid fence shows source while streaming and renders once closed"`

### Requirement: The user can see a diagram's source

The system SHALL give each rendered diagram one button that switches between the diagram and its source. The source view SHALL be an ordinary code block.

#### Scenario: The source toggle switches between diagram and source

- **WHEN** a diagram shows and the user clicks its "Show source" button
- **THEN** the block shows its source in `pre > code` and no `svg`, and the button reads "Show diagram" with `aria-pressed="true"`
- **WHEN** the user clicks "Show diagram"
- **THEN** the block shows the `svg` again and no `pre`, and the button reads "Show source" with `aria-pressed="false"`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-diagrams.spec.ts -g "the source toggle switches between diagram and source"`

### Requirement: Diagrams fit the app's theme and the message column

The system SHALL render diagrams with Mermaid's `default` theme when the app theme is light and its `dark` theme when the app theme is dark, and SHALL re-render shown diagrams when the app theme changes. A diagram SHALL keep its natural size. A diagram wider than the message column SHALL scroll sideways inside its own block, and the transcript SHALL NOT scroll sideways.

#### Scenario: Diagrams follow the light and dark theme

- **WHEN** a diagram shows in the light theme, and the user then picks "Dark" in Settings > Appearance and returns to the thread
- **THEN** the block first has `data-theme="default"` and then `data-theme="dark"`
- **AND** the computed `fill` of the diagram's first node shape differs between the two
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-diagrams.spec.ts -g "diagrams follow the light and dark theme"`

#### Scenario: A wide diagram scrolls inside the message column

- **WHEN** a thread holds an assistant message with a closed `mermaid` block `flowchart LR` that chains 30 nodes labelled "Node number 0" to "Node number 30"
- **THEN** the `svg` is wider than the message content, and the `.message__mermaid-diagram` element's right edge is inside the message content
- **AND** that element has `scrollWidth` greater than `clientWidth`, and the transcript has `scrollWidth` no greater than `clientWidth`
- **AND** a horizontal mouse wheel over that element moves its `scrollLeft` above 0
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-diagrams.spec.ts -g "a wide diagram scrolls inside the message column"`

### Requirement: Diagram source cannot override the theme or the size

Configuration inside the diagram source (YAML frontmatter or a `%%{init}%%` directive) SHALL NOT change the theme, the theme's colours or the size.

#### Scenario: Diagram config cannot change the theme or the size

- **WHEN** the app theme is dark, and a thread holds an assistant message with three closed `mermaid` blocks: a plain flowchart `A[Start] --> B[Done]`; the same flowchart with frontmatter `config: { theme: default, themeVariables: { primaryColor: "#ff0000" } }`; and the 30-node `flowchart LR` chain from the wide diagram scenario with frontmatter `config: { flowchart: { useMaxWidth: true } }`
- **THEN** all three blocks have `data-state="diagram"` and `data-theme="dark"`
- **AND** the computed `fill` of the first node shape is the same in the first and second blocks
- **AND** the third block's `svg` has a numeric `width` attribute and is wider than the message content
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-diagrams.spec.ts -g "diagram config cannot change the theme or the size"`

### Requirement: The model is told to draw diagrams in mermaid

The system SHALL add a rule to the `<rules>` section of every thread's system prompt. The rule SHALL tell the model to write diagrams as fenced code blocks with the language `mermaid`, that pi-gui renders them, and not to draw diagrams with ASCII art.

#### Scenario: The system prompt carries the mermaid rule

- **WHEN** a thread sends a message to a scripted model
- **THEN** the system message of the model's request has, between `<rules>` and `</rules>`, the line `- ` followed by the exact text of `MERMAID_DIAGRAM_GUIDELINE`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-diagrams.spec.ts -g "the system prompt tells the model to draw diagrams in mermaid"`
