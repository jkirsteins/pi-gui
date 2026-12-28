## MODIFIED Requirements

### Requirement: The app pairs with and follows a real desktop through a local relay

The app SHALL keep its credentials in the Keychain. It SHALL report foreground and every network path update after the first to the core. A debug build with `PI_TEST_SEAMS=1` SHALL show a "Simulate network change" button that does the same. Its socket effect SHALL report every close once, with the WebSocket close code or 1006, and a failed send as a close. The composer SHALL accept text while the view is stale. The transcript SHALL end with the waiting messages, with label and Cancel.

#### Scenario: The simulator app pairs, follows a thread and reconnects

- **WHEN** a pi-gui desktop in e2e test mode, with the scripted model and a thread "Alpha", turns phone access on with a local relay, the test gets a pairing payload through the test hook, and the app on a new simulator gets the payload, types it into the "Pairing code" field and taps Pair
- **THEN** the desktop shows "Allow this phone?", and after the test clicks Allow the app shows the thread "Alpha" and the status "Online" (the list's subtitle, or the banner when it shows)
- **WHEN** the app opens "Alpha" and sends "from my phone"
- **THEN** the desktop transcript of Alpha shows "from my phone" and "Scripted reply"
- **WHEN** the desktop quits, and the app's banner shows "Desktop offline"
- **THEN** the app sends "cancel me" and "while offline", both show at the end of the transcript with "Sends when connected", and after a tap on Cancel "cancel me" is gone
- **WHEN** the desktop starts again with the same profile
- **THEN** the banner shows "Online" without pairing again, "Sends when connected" is gone, and the new desktop's transcript of Alpha shows "while offline" once and never "cancel me"
- **WHEN** the app is terminated and launched again
- **THEN** it shows the thread "Alpha" and the status "Online" without the "Pairing code" field, and the message "after relaunch" sent from the app shows in the desktop transcript
- **WHEN** the test stops the relay
- **THEN** the banner shows "Reconnecting (attempt 5)"; the app then goes to the background and comes back, and within 4 seconds the banner shows "Reconnecting (attempt 6)", which the backoff alone shows only 8 seconds or more after attempt 5
- **AND** the test then taps "Simulate network change" (the app runs with `PI_TEST_SEAMS=1`), and within 4 seconds the banner shows "Reconnecting (attempt 7)", which the backoff alone shows only 15 seconds or more after attempt 6
- **AND** the XCUITest run exits with code 0 and the simulator is deleted
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app pairs, follows a thread and reconnects"`

#### Scenario: A failed send is reported as one close

- **WHEN** the app's socket code is connected to a local WebSocket server in the test, its send function is replaced by one that completes with an error, and the core's effect sends, in two runs, a text and a binary frame
- **THEN** the reported events are opened and then closed with code 1006, and the server sees the connection end
- **WHEN** the server then drops the connection, so that the pending `receive` fails too
- **THEN** nothing more is reported
- **WHEN**, separately, with the real send function, the server closes with code 4409 while the app sends text frames
- **THEN** the events are opened and then closed once, with code 4409
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/SocketsTests/testAFailedSendReportsOneClose`

## ADDED Requirements

### Requirement: Waiting messages have their own Keychain entry

The app SHALL keep the core's waiting messages in a Keychain entry of their own, in the app's own keychain group and not in the group shared with the notification extension, readable after the first unlock and on this device only. A save SHALL replace the value in one step, so a crash leaves the old or the new value. A failed read or write SHALL be reported to the core as failed; only a missing entry is reported as no value. No operation on this entry SHALL change the pairing entry.

#### Scenario: Saving, loading and deleting waiting messages leaves the pairing entry unchanged

- **WHEN** a debug build launches with `PI_TEST_SEAMS=1` and the pairing of `sealed-notice.json`, and the pairing is in the shared group
- **THEN** the debug label `test-pairing-entry` shows the group, the modification date and the SHA-256 of the pairing entry, and `test-waiting-entry` reads "none"
- **WHEN** the app launches again with `PI_TEST_WAITING_MESSAGES` set to two waiting messages of that pairing, which the app saves with its real Keychain code before the core starts
- **THEN** `banner-detail` reads "2 messages send when connected.", and `test-waiting-entry` shows a group that ends with `me.kirsteins.pi` and the accessibility class "after first unlock, this device only"
- **WHEN** the app launches again with one waiting message, and then again without the variable
- **THEN** `banner-detail` reads "1 message sends when connected." both times, and the creation date in `test-waiting-entry` is still that of the first save, which shows that the save replaced the value and did not delete the entry
- **WHEN** the app launches again with two waiting messages and `PI_TEST_WAITING_GROUP` set to a keychain group the app may not use, so that the Keychain returns an error
- **THEN** the debug label `test-waiting-store`, which shows what the Keychain code answered, reads "save failed, load failed"
- **WHEN** the app launches again with an empty `PI_TEST_WAITING_MESSAGES`, which deletes the entry with the real Keychain code
- **THEN** `test-waiting-entry` reads "none", `test-waiting-store` reads "delete done, load no value", and the banner says "Connecting" or "Reconnecting", not "Not paired"
- **AND** `test-pairing-entry` has the same text after every launch
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PairingTests/testWaitingMessagesLeaveThePairingUnchanged`
