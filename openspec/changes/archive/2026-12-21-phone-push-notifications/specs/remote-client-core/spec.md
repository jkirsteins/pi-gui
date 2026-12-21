## ADDED Requirements

### Requirement: The core sends the phone's push token to the desktop on every session

The shell SHALL pass each APNs device token it gets to the core with the event `PushToken { token }`, as lowercase hex. The core SHALL keep the latest token in memory. It SHALL send `push_registration` with the token at once when a session with the desktop is open, and again each time a new session opens. It SHALL send nothing in demo mode.

#### Scenario: The token goes to the desktop at once and again on each new session, and never in the demo

- **WHEN** a paired core gets `PushToken` with token T1 before its session opens, then its session opens, then it gets `PushToken` with token T2, then the desktop goes offline and comes back and a new session opens
- **THEN** the fake desktop reads `push_registration` with T1 once after the first session opens, then `push_registration` with T2, then `push_registration` with T2 once after the new session opens
- **WHEN** a core that was never paired starts the demo and gets `PushToken` with token T1
- **THEN** the demo host gets no `push_registration`, and the core asks the shell for no socket operation
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core push the_push_token_goes_to_the_desktop_on_every_session_and_never_in_the_demo`

### Requirement: A tapped notification opens its thread

The shell SHALL pass a tapped notification's `thread` value to the core with the event `NotificationOpened { thread }`. When the core has credentials, it SHALL open that thread as `OpenThread` does. While the core is still starting, it SHALL keep the thread and open it once the stored credentials load, before the first `subscribe`. Without credentials, or in demo mode, the core SHALL ignore the event.

#### Scenario: A tap opens its thread on a cold launch and while another thread is open

- **WHEN** a core with stored credentials gets `NotificationOpened` for thread `w1:s1` before `Start`, then starts, loads its credentials and opens a session with a desktop whose snapshot lists threads `w1:s1` and `w2:s2`
- **THEN** the first `subscribe` the desktop reads names thread `w1:s1`, and the view's open thread is `w1:s1`
- **WHEN** the core then gets `NotificationOpened` for thread `w2:s2`
- **THEN** the desktop reads `subscribe` for thread `w2:s2`, and the view's open thread is `w2:s2`
- **WHEN** a core with no stored credentials gets `NotificationOpened` for thread `w1:s1`, starts and loads nothing
- **THEN** the view shows the pairing screen and has no open thread
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core push a_tap_opens_its_thread_on_a_cold_launch_and_while_another_thread_is_open`
