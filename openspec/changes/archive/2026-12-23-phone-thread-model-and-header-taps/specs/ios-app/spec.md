## ADDED Requirements

### Requirement: The composer has a model picker and a thinking picker

When the core lists models or thinking levels, the composer's chips SHALL be menus of them, one row per offered entry. Each menu SHALL show the thread's current value and SHALL be disabled when the user cannot pick. With no lists, the chips stay read-only. The demo SHALL offer three models for every thread, two with the same model id under different providers, and five levels, and SHALL put a pick on the thread. Details are in design.md, decisions 4 and 5.

#### Scenario: The composer picks a model and a thinking level in the demo

- **WHEN** the app runs the demo and the user opens the running thread `demo-1`
- **THEN** `composer-model` reads "claude-bridge:claude-opus-5-5" and is disabled, and `composer-thinking` reads "medium" and is disabled
- **WHEN** the reply finishes and the Send button shows
- **THEN** `composer-model` and `composer-thinking` are enabled
- **WHEN** the user picks "Claude Sonnet 5.5" in `composer-model` and "high" in `composer-thinking`
- **THEN** `composer-model` reads "claude-bridge:claude-sonnet-5-5" and `composer-thinking` reads "high"
- **WHEN** the user opens `composer-model` again
- **THEN** the menu has exactly one "Claude Sonnet 5.5" row and one "Anthropic: Claude Sonnet 5.5" row
- **WHEN** the user picks "Anthropic: Claude Sonnet 5.5"
- **THEN** `composer-model` reads "anthropic:claude-sonnet-5-5"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testComposerPicksModelAndThinking`

### Requirement: A project header button fires only on its own tap

In the thread list, a tap on one button of a project header SHALL fire only that button. Details are in design.md, decision 6.

#### Scenario: Plus opens only the New thread sheet and play opens only the Run sheet

- **WHEN** the app runs the demo and the user taps `project-new-thread-demo-pi-gui`
- **THEN** the New thread sheet shows, and after the user taps `new-thread-cancel` and the sheet closes, `run-menu-close` does not show within 3 seconds
- **WHEN** the user taps `project-run-demo-pi-gui`
- **THEN** `run-menu-close` shows and `new-thread-cancel` does not
- **WHEN** the user taps `run-menu-close` and the Run sheet closes
- **THEN** neither `new-thread-cancel` nor `run-menu-close` shows within 3 seconds
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testProjectHeaderButtonsFireAlone`
