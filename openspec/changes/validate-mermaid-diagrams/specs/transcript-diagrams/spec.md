## MODIFIED Requirements

### Requirement: Invalid and incomplete mermaid source shows as source

The system SHALL show a mermaid block that does not parse, or fails to render, as its source plus a short error, and render the rest of the message as usual. The short error SHALL be "Diagram could not be rendered: " and Mermaid's first error line, then, when Mermaid gives them, its snippet and caret lines in monospace, never the expected tokens. While the closing fence is missing, as during streaming, the block SHALL show as plain code with no error, and render once the fence arrives.

#### Scenario: Invalid mermaid shows its source and a short error

- **WHEN** a thread holds an assistant message with two closed `mermaid` blocks, followed by a paragraph "After the diagram": the first is the 12-line sequence diagram in `design.md` (Decision 7), which does not parse because its line 9 has `counter; remember key`; the second is `flowchart TD` / `A[Start] --> B[Done]` / `classDef 1 fill:red` / `class A 1`, which parses but fails to render
- **THEN** each block has `data-state="error"`, shows its whole source as the exact text of its `pre > code`, and shows one visible error element
- **AND** the first block's error element, with empty lines dropped, shows exactly the three lines "Diagram could not be rendered: Parse error on line 9:", "...ounter; remember key  else later connec" and "-----------------------^", and does not contain "Expecting"
- **AND** the second block's error element shows exactly one line, which starts with "Diagram could not be rendered: " followed by a non-empty message
- **AND** the paragraph "After the diagram" shows, and the page has no element whose id starts with `dmermaid-`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-diagrams.spec.ts -g "invalid mermaid shows its source and a short error"`

#### Scenario: An open fence shows source while streaming and renders once closed

- **WHEN** a scripted model streams a reply whose first part ends inside an open `mermaid` fence (`flowchart TD` / `A[Start] -->`) and then pauses
- **THEN** the streaming message shows `pre > code` with the partial source, no `mermaid-block` element, and no text "Diagram could not be rendered"
- **WHEN** the model sends the rest (` B[Done]`, the closing fence, and a paragraph "Finished")
- **THEN** the message shows a `mermaid-block` with `data-state="diagram"` whose `svg` contains "Done", and the paragraph "Finished"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-diagrams.spec.ts -g "an open mermaid fence shows source while streaming and renders once closed"`

### Requirement: The model is told to draw diagrams in mermaid

The system SHALL add a rule to the `<rules>` section of every thread's system prompt. The rule SHALL tell the model to write diagrams as fenced code blocks with the language `mermaid`, that pi-gui renders them, to check each diagram with the `validate_mermaid` tool before it writes the diagram in a reply, and not to draw diagrams with ASCII art.

#### Scenario: The system prompt carries the mermaid rule

- **WHEN** a thread sends a message to a scripted model
- **THEN** the system message of the model's request has, between `<rules>` and `</rules>`, the line `- ` followed by the exact text of `MERMAID_DIAGRAM_GUIDELINE`
- **AND** that text contains "validate_mermaid"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/mermaid-diagrams.spec.ts -g "the system prompt tells the model to draw diagrams in mermaid"`
