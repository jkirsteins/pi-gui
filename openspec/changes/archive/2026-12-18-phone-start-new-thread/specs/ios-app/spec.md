## ADDED Requirements

### Requirement: The phone has a New thread sheet and shows project icons

The thread list SHALL have a New thread button when a start is possible. Its sheet SHALL show a project picker, only the choices the project offers, a message field and Send, disabled for blank text. It SHALL show the desktop's error and close when the new thread opens. Picker rows and thread list project headers SHALL show the project icon, or a folder symbol when there is none or it failed.

#### Scenario: The New thread sheet offers only the project's choices, shows errors and opens the new thread

- **WHEN** the app runs the demo
- **THEN** the thread list's header icon `list-icon-demo-pi-gui` has the accessibility value "image" and `list-icon-demo-website` has "folder"
- **WHEN** the user taps `new-thread`
- **THEN** the sheet shows `picker-icon-demo-pi-gui` with the value "image" and `picker-icon-demo-website` with "folder"
- **WHEN** the user picks "website"
- **THEN** neither `new-thread-environment` nor `new-thread-kind` exists
- **WHEN** the user picks "pi-gui"
- **THEN** `new-thread-environment` shows Worktree selected and `new-thread-kind` shows Spec selected; after tapping Local, `new-thread-kind` does not exist; after tapping Worktree it exists again
- **AND** `new-thread-send` is disabled while `new-thread-field` is empty
- **WHEN** the user types "fail" and taps Send
- **THEN** `new-thread-error` reads "The demo refused this start." and the sheet stays open
- **WHEN** the user replaces the text with "Build it", taps Plan and taps Send
- **THEN** the sheet closes and the thread screen opens with the navigation title "Build it" and `composer-field`
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadSheetAndProjectIcons`
