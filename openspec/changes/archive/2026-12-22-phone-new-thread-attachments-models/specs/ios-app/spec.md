## ADDED Requirements

### Requirement: The New thread sheet has attachments, a model picker and a thinking picker

The New thread sheet SHALL tell the core the chosen project, and SHALL have the composer's attach menu and chips, a model picker and a thinking picker. Each picker starts on "Default" and names the default. Send SHALL work with an attachment and no text, and pass only what the user picked. The demo SHALL offer two models, and a demo start SHALL put the picked model and level, else the defaults, on the new thread. Details are in design.md, decision 5.

#### Scenario: The sheet shows attachments and sends the picked model and thinking level

- **WHEN** the app runs the demo with `PI_TEST_NEW_THREAD` set to "attachments" and the user taps `new-thread`
- **THEN** `new-thread-attach` is enabled, `attachment-1` reads "photo.jpg" and `attachment-2` contains "notes.txt", and `new-thread-send` is enabled while `new-thread-field` is empty
- **WHEN** the app runs the demo without that setting, the user taps `new-thread` and picks "pi-gui"
- **THEN** `new-thread-model` reads "Default (Claude Opus 5.5)" and `new-thread-thinking` reads "Default (medium)"
- **WHEN** the user picks "Claude Sonnet 5.5" in `new-thread-model` and "high" in `new-thread-thinking`, types "Use sonnet" and taps Send
- **THEN** the thread screen opens with the navigation title "Use sonnet", `composer-model` reads "claude-bridge:claude-sonnet-5-5" and `composer-thinking` reads "high"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadAttachmentsModelAndThinking`
