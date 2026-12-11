## ADDED Requirements

### Requirement: A text prompt keeps what the user typed

The system SHALL keep the text the user typed into an open text prompt until the user submits or cancels it, whatever state updates arrive meanwhile, including updates of the same thread's extension status and the answer to another card. Each text prompt SHALL start from its own initial value, also when it is shown right after another one.

#### Scenario: Typed text survives an update of the same thread

- **WHEN** a project extension's command opens two text prompts in a thread, "Which region?" and then "Which zone?", the user types "eu" into "Which region?", and then the thread's extension status "Barrier 1" arrives through the main-process test hook and shows in the thread's extension status line
- **THEN** the "Which region?" text box still holds "eu"
- **AND** after the user clicks Submit, "Which zone?" shows with an empty text box, and after the user types "z1" and clicks Submit, the extension's log shows the answers "eu" and "z1"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "typed text in a text prompt survives an update of the same thread"`
