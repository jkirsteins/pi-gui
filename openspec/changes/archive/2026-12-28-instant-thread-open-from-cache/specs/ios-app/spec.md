## ADDED Requirements

### Requirement: The app opens a thread from its cache and keeps its last message in view

The iPhone thread screen SHALL have one view identity per thread and start its composer from the view's draft. While loading it SHALL show a mark (id `transcript-loading`) and no scroll view; while refreshing, a mark (id `transcript-refreshing`). After an open, resync, reconnect and return from the background, the last message SHALL be in view with no scroll. The hooks `delayPhoneSubscribes(ms)` and `resyncPhone()` exist only in app test mode.

#### Scenario: The simulator app opens a thread from its cache and keeps the last message in view

- **WHEN** a pi-gui desktop in e2e test mode has the thread "Alpha" with 8 exchanges whose scripted replies each hold a 60-line code block, the last ending with "ALPHA-END", and the thread "Bravo" with one reply ending with "BRAVO-END", and the app on a new simulator pairs through a local relay
- **AND** the app opens Alpha, types "phone draft", goes back, opens Bravo, sends "ready" and goes back
- **THEN** after each open, without any swipe on the transcript, "ALPHA-END" or "BRAVO-END" lies inside the transcript's visible frame within 10 seconds
- **WHEN** the desktop has received "ready", sets `delayPhoneSubscribes(5000)` and renames Bravo to "Go", and the app sees the row "Go" and opens Alpha
- **THEN** within 3 seconds of the tap, while the desktop still delays the `subscribe`, "ALPHA-END" lies inside the transcript's visible frame, the composer field shows "phone draft", and the mark `transcript-refreshing` shows
- **AND** typing " more" makes the composer field show "phone draft more"
- **WHEN** the app sends that text, the desktop receives it and sets the delay to 0, calls `resyncPhone()` and renames Alpha to "Alpha resynced", and the app's title shows "Alpha resynced"
- **THEN** the last scripted reply lies inside the transcript's visible frame, without any swipe, and the mark `transcript-refreshing` is gone
- **AND** the same holds after the desktop quits and starts again and the banner shows "Online" again, and after the app goes to the background for 5 seconds and comes back
- **AND** the XCUITest run exits with code 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app opens a thread from its cache and keeps the last message in view"`

#### Scenario: A notification tap while another thread is open shows the tapped thread with its own draft

- **WHEN** a pi-gui desktop in e2e test mode has the thread "Alpha" with 8 exchanges whose scripted replies each hold a 60-line code block, the last ending with "ALPHA-END", and the thread "Bravo" with 8 such exchanges, and the app on a new iOS 26.3 simulator, launched without `PI_TEST_SEAMS`, pairs through a local relay and is allowed to send notifications
- **AND** the app opens Alpha, types "alpha draft", goes back, opens Bravo, types "bravo draft", swipes the transcript down 3 times, and goes to the background
- **AND** the desktop pushes a notification for Alpha every 5 seconds (`xcrun simctl push`, as in "a notification tap opens its thread from the background and from a cold launch"), and the app taps the banner
- **THEN** the app comes to the front with the title "Alpha" while the thread screen stays pushed (one Back button leads to the thread list)
- **AND** the composer field shows "alpha draft" and not "bravo draft"
- **AND** without any swipe, "ALPHA-END" lies inside the transcript's visible frame
- **AND** the XCUITest run exits with code 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "a notification tap while another thread is open shows the tapped thread with its own draft"`
