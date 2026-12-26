## ADDED Requirements

### Requirement: Thread rows archive with a swipe or a long press

Each thread row whose `can_archive` is true SHALL have a trailing swipe action "Archive", with full swipe on, and a long press context menu item "Archive". Both SHALL send `ArchiveThread` for the row. The list's existing confirmation dialog SHALL show the core's confirmation, send `ConfirmAction` from its destructive button and `CancelConfirm` from Cancel.

#### Scenario: Swipe and long press archive rows, and a thread that is not done asks first

- **WHEN** the app runs the demo, the user swipes left on the finished row "Publish the changelog" and taps its "Archive" button
- **THEN** no dialog opens and the row leaves the list
- **AND** when the user long presses the row "Update dependencies" and taps "Archive" in the menu, a dialog shows `Archive "Update dependencies"? It is not done.`; after Cancel the row is still in the list
- **AND** when the user swipes left on "Update dependencies", taps "Archive" and then the dialog's "Archive", the row leaves the list
- **AND** when the user does a full swipe (a fast drag from 95% to -30% of the row's width) on the finished row "Ship the docs", the row leaves the list with no dialog
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testThreadRowsArchiveBySwipeAndLongPress`
