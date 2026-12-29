## Context

Backlog task TASK-360.12 adds push notifications to the iOS companion app. The epic's decisions (TASK-360) fix the shape: APNs is called by the relay Worker itself with `fetch` and an ES256 JWT, the relay stays stateless, and the desktop sends the device token with each push request. The user decided on 2026-12-18 and 2026-12-21 that phone pushes follow exactly the desktop notification rules (spec `desktop-notifications`), reusing the desktop's decision logic.

What exists today:

- `Message::PushRegistration { token }` is already in the protocol (`crates/pi-remote-protocol/src/envelope.rs`), in every version, but nobody sends or reads it.
- `NotificationManager` (`apps/desktop/electron/platform/notification-manager.ts`) decides and shows desktop notifications in one class. It imports `electron`, so no unit test can load it. Its decision is in `handleEvent`, `shouldNotify`, `claimNoticeNotification`, `requiresAttention` and `hostUiBody`, plus `notificationTarget` from `apps/desktop/contracts/workflow-cards.ts` and `isSessionActivelyViewed` from `apps/desktop/electron/conversation/session-visibility.ts`.
- The Rust bridge (`crates/pi-remote-node/src/bridge.rs`) holds the paired phone's `PhoneRecord` in `SavedPhones` and sends relay control text (`admit`, `drop`) with `send_control`. Revoke deletes the record.
- The relay (`apps/relay/src/worker.ts`) takes control text only from an authenticated desktop, in `Room.control`.
- The phone thread id is `sessionKey(ref)`, which is `<workspace id>:<session id>` (`packages/session-driver/src/identity.ts`, used in `apps/desktop/electron/remote/phone-projection.ts`).
- The iOS app's navigation follows the core's open thread (`RootView.swift`, `navigationDestination` bound to `core.view.thread`). So the core alone decides what a tap opens.

## Goals / Non-Goals

**Goals:** the confirmed understanding of 2026-12-21 and TASK-360.12 criteria #1 to #6, with #2 reworded as below.

**Non-Goals:**

- Rich notification text or a notification service extension.
- Any change to the desktop's macOS notification rules.
- Several phones per desktop (TASK-360.29). The token sits in each phone record, so more records later each get their own token.
- App Attest changes.
- Queuing a push while the desktop is not connected to the relay. Such a push is dropped.
- Forgetting a token that APNs reports as unregistered (`410`). The phone sends a fresh token on every session, which replaces it.
- Badge counts, notification grouping, collapse ids and sounds other than `default`.

## Decisions

### 1. One decision, two sinks: `ThreadNotifier`

The rules move, unchanged, from `NotificationManager` into a new Electron-free module `apps/desktop/electron/platform/thread-notifier.ts`. It imports no runtime value from `electron`.

```ts
export interface ThreadNotification {
  readonly target: SessionRef;
  readonly title: string;
  readonly body: string;
}

export interface ThreadNotifierOptions {
  readonly store: Pick<DesktopAppStore, "subscribeToSessionEvents">;
  /** Ids of sessions that must never notify (the lifecycle plugin's silence). */
  readonly isMuted: (sessionId: string) => boolean;
  /** Whether the user is looking at the thread now (focused window, selected thread). */
  readonly isActivelyViewed: (state: DesktopAppState, target: SessionRef) => boolean;
  readonly showOnDesktop: (notification: ThreadNotification) => Promise<void>;
  readonly pushToPhone: (thread: string) => void;
  readonly now?: () => number;
}

export class ThreadNotifier {
  constructor(options: ThreadNotifierOptions);
  start(): () => void;
}
```

`start` subscribes to session events. For each event it runs the old decision in the old order: forget the notice memory on `sessionClosed`; map the target with `notificationTarget` for `hostUiRequest`; drop a muted target; apply the preferences (`backgroundFailure` for `runFailed`, `attentionNeeded` for `hostUiRequest`); drop a target that `isActivelyViewed` reports as viewed; for `runFailed` pick the error message; for `hostUiRequest` that `requiresAttention`, apply `claimNoticeNotification` and pick `hostUiBody`. The title is the target session's title, or `pi session`. For each pick it calls `showOnDesktop(pick)` and `pushToPhone(sessionKey(pick.target))`. `requiresAttention`, `hostUiBody`, `claimNoticeNotification` and `REPEATED_NOTICE_WINDOW_MS` move with it.

`NotificationManager` keeps the window tracking, dismissing, the permission onboarding, the log line, script run notifications and `openSession`. It loses its session-event decision. It gets a public `showThreadNotification(notification)` that checks `Notification.isSupported()` and then does what `showNotification` did. Its own `subscribeToSessionEvents` stays only to refresh `latestState` and run `reevaluateOnboardingState`.

`main.ts` builds the `ThreadNotifier` next to the manager:

- `isMuted`: `(id) => silentSessionIds.has(id)`.
- `isActivelyViewed`: `(state, target) => { const w = mainWindow; return !!w && !w.isDestroyed() && isSessionActivelyViewed(state, target, w); }`. This is the old `shouldNotify` check: no window means not viewed.
- `showOnDesktop`: `(n) => notificationManager.showThreadNotification(n)`.
- `pushToPhone`: `phonePushSink(() => remoteBridgeOwner)`.

`RemoteBridgeOwner.pushToPhone(thread)` posts `{ type: "input", input: { type: "push", content: { thread } } }` to the bridge process, like `revokePhone`. `remote-bridge-owner.ts` also exports `phonePushSink(owner: () => RemoteBridgeOwner | undefined): (thread: string) => void`, which calls `owner()?.pushToPhone(thread)`. `main.ts` passes `pushToPhone: phonePushSink(() => remoteBridgeOwner)`, so the unit test covers the same function main uses.

The grep scenario "The notification manager knows no roles or stages" now covers both files. It already fails on the base branch: the comment `// A workflow lead's card is drawn in its workflow thread...` matches `lead`. The moved comment says "A workflow subtask's card" instead.

**Window focus.** The phone reuses the whole decision, including the viewed check. When the user looks at the thread on the desktop (window focused and visible, thread selected), there is no desktop notification and no push. The user is at the desk then, so a phone buzz adds nothing. The desktop's preference switches also govern the phone. This keeps one rule with no phone-only exception.

**Notices.** The desktop rules also notify for a `warning` or `error` notice of a lead or a thread without a role. So the phone pushes for them too. The user's summary named only cards and failed runs; following the rules exactly includes notices. The reworded criterion says so.

**Reworded backlog criterion #2:** "When the desktop's notification rules pick an event of a thread (a card opens, a warning or error notice shows, or a run fails), the paired phone with notifications on gets one push within 10 seconds, also while the app is closed. A normal finish never pushes. Worker threads never push. A lead waiting for merge pushes only through its merge card."

### 2. The bridge keeps the token

`PhoneRecord` (`crates/pi-remote-node/src/io.rs`) gets `push_token: Option<String>` with `#[serde(default, skip_serializing_if = "Option::is_none")]`. The desktop's `decodeRemotePhonesFile` already passes unknown record fields through, so no TypeScript decoder change is needed.

In `on_binary`, after a frame decrypts:

- `Message::PushRegistration { token }` from the session device: when `valid_push_token(&token)` holds (64 to 200 characters, even length, only `0-9a-f`), store it in the record whose `key` is the session device, in `saved.awaiting` or `saved.phone`. Never push it to main with `received`. Return.
- This runs before the awaiting check, so an awaiting phone's token is kept and moves with its record on confirm (`confirm` already moves the whole record).

New `BridgeInput::Push { thread: String }`. When `self.authed` and `saved.phone` has a `push_token`, call `send_control(&json!({"type":"push","token":token,"thread":thread}), out)`. Otherwise do nothing. Revoke already deletes the record. The relay's `push-result` answer falls into the existing `_ => {}` arm of `on_text`.

The bridge does not check whether the phone is connected. A connected phone in the foreground does not show the notification (iOS default without `willPresent`), and a phone that just went to the background still holds its socket for a while, so skipping pushes then would lose them.

### 3. The relay's `push` control message

`Room.control` gets a branch for `type: "push"` before the phone id check. Text from a phone never reaches `control`, so a phone cannot push.

1. Validate `token` with `^(?:[0-9a-f]{2}){32,100}$` and `thread` as a string of 1 to 200 characters. On failure answer `{"type":"push-result","status":400,"reason":"invalid"}`.
2. Spend one token of the room's push bucket (Decision 4). When it is empty answer `{"type":"push-result","status":429,"reason":"rate limited"}`.
3. Read the settings with `apnsSettings(env)` (Decision 5). When it returns undefined answer `{"type":"push-result","status":503,"reason":"not configured"}`.
4. `await sendPush(settings, token, thread)` from `apps/relay/src/push.ts`. It posts the fixed body (below) to `${origin}/3/device/${token}` with the headers of the spec. It answers `{ status, reason? }`, where `reason` is APNs' JSON `reason`. A `fetch` that throws gives `{ status: 502, reason: "unreachable" }`.
5. Answer `{"type":"push-result","status":<status>}`, plus `"reason"` when there is one.

The body is built only from constants and the thread id:

```json
{
  "aps": {
    "alert": { "title": "pi-gui", "body": "A thread needs your attention." },
    "sound": "default"
  },
  "thread": "<thread id>"
}
```

The text never comes from the request, so the relay cannot be used to send other text. The token and the thread id live only in local variables. They are not written to storage, to the socket attachment or to a log.

Apple sees the thread id. It is an opaque pair of ids, not thread content. The relay already sees which room is active. The epic's rule "the relay never receives plaintext thread content" holds.

The topic and the team id come from `attest.ts`: export `TEAM_ID = "FN5YR78T7X"` and `BUNDLE_ID = "me.kirsteins.pi"`, and build `APP_ID` from them. A fork changes them in one place, as the README already says for `APP_ID`.

**The JWT.** `push.ts` keeps one module-level cache `{ keyId, jwt, madeAt }`. It reuses the JWT while it is younger than `APNS_JWT_REUSE_MS = 1_800_000` (30 minutes) and the key id is the same. APNs accepts a token for 60 minutes and answers `TooManyProviderTokenUpdates` when a provider makes new tokens too often, so a JWT per push would fail under load. Signing follows the spike (`spikes/remote-foundation/relay/src/worker.js`, `signJwt`): `crypto.subtle.importKey("pkcs8", ...)` with ECDSA P-256 and `crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, ...)`, whose raw r||s output is what JWS needs.

### 4. The push rate limit is per room, in memory

`limits.ts` gets `PUSH_BURST = 10` and `PUSH_REFILL_MS = 60000`. `Room` gets a field `pushBucket = { tokens: PUSH_BURST, at: Date.now() }`, refilled by `(now - at) / PUSH_REFILL_MS` and capped at `PUSH_BURST`. It belongs to the Durable Object, so it is per room and a new desktop socket shares it.

It lives in memory, like the per-device message buckets. When the Durable Object hibernates or is evicted, the bucket refills. This is accepted: storing it would add a table to the room's SQLite file, which the stored-data scenario forbids, and anyone can open new rooms with new keys anyway. The limit caps one room's bursts, which is what criterion #4 asks.

The README's limits table gets both rows. The existing readme check requires one row per exported number of `limits.ts`.

### 5. APNs settings are Worker secrets

`push.ts` exports:

```ts
export interface ApnsSettings {
  origin: string;
  keyId: string;
  keyDer: Uint8Array;
}
export function apnsSettings(env: {
  APNS_KEY?: string;
  APNS_KEY_ID?: string;
  APNS_ENVIRONMENT?: string;
  APNS_ORIGIN?: string;
}): ApnsSettings | undefined;
```

`APNS_KEY` is the `.p8` file's PEM text or just its base64 body: drop lines that start with `-----`, drop all whitespace, decode standard base64. `APNS_ENVIRONMENT` `production` gives `https://api.push.apple.com`, `sandbox` gives `https://api.sandbox.push.apple.com`, anything else gives undefined. `APNS_ORIGIN`, when set, replaces the origin; only tests set it. A missing or undecodable key, or a missing key id, gives undefined. `push.ts` imports nothing from `cloudflare:workers`, so the Node test imports it directly, as `relay.test.mjs` imports `src/limits.ts`.

All three settings are secrets (`secret_text`), not `vars`. `wrangler deploy` keeps a script's secrets, but it replaces plain vars with the config's, and the config must keep no `vars` (spec `relay`, deploy scenario). The key id and the environment are not secret; storing them as secrets is only a way to keep them out of the config.

### 6. The phone core

`Event` (`crates/pi-remote-core/src/effects.rs`) gets two shell events:

```rust
/// The shell got an APNs device token, as lowercase hex.
PushToken { token: String },
/// The user tapped a notification for a thread.
NotificationOpened { thread: String },
```

`Model` gets `push_token: Option<String>` and `tapped: Option<String>`.

- `PushToken`: store it. When `self.demo.is_none()` and a session is open, `transmit(Message::PushRegistration { token })`. In `on_reply`, after the session opens and before `subscribe`, send it the same way when `push_token` is set.
- `NotificationOpened`: in state `Starting`, store it in `tapped`. Otherwise, when `self.creds.is_some()` and not in demo, call `self.open_thread(thread)`. Otherwise ignore it.
- `Loaded` with credentials: when `tapped` is set, call `self.mirror.open_thread(Some(thread))` before `connect()`, so the first `subscribe` names it. `Loaded` without credentials: clear `tapped`.

The generated Swift and TypeScript types are regenerated (`ios.mjs generate` and the core's typegen test).

### 7. The iOS shell

The testable part is a new file `apps/ios/Pi/Shell/PushRouting.swift`. It imports only `Foundation` and `PiRemoteTypes` (no `UIKit`, no `UserNotifications`), so it is also compiled into `PiUITests`, as `AttachmentReader.swift` already is. `PiUITests` gets `- package: PiRemoteTypes` in its `project.yml` dependencies. `PiRemoteTypes` is the pure-Swift generated package; it holds `Event`, `ScreenView` and `ConnectionView`, all `Equatable` (spike 6).

```swift
enum PushRouting {
    /// `.pushToken(token:)` with the device token as lowercase hex, two digits per byte.
    static func tokenEvent(_ token: Data) -> Event
    /// `.notificationOpened(thread:)` for a user info whose `thread` is a string, else nil.
    static func tapEvent(userInfo: [AnyHashable: Any]) -> Event?
    /// True on the thread list with a connection other than `.demo`, unless PI_TEST_SEAMS is "1".
    static func shouldAskPermission(screen: ScreenView, connection: ConnectionView, environment: [String: String]) -> Bool
}

/// Holds events until a sink is attached, then passes each on in order.
@MainActor final class PushEventBuffer {
    func send(_ event: Event)
    func attach(_ sink: @escaping (Event) -> Void)
}

/// The two system calls, behind a protocol so a test can record them.
@MainActor protocol PushCenter {
    func requestAuthorization() async -> Bool
    func registerForRemoteNotifications()
}

/// Asks once per launch when `shouldAskPermission` first holds; registers only after a yes.
@MainActor final class PushRegistrar {
    init(center: PushCenter, environment: [String: String])
    func viewChanged(screen: ScreenView, connection: ConnectionView) async
}
```

`PiUITests/PushRoutingTests.swift` has two tests, `testTokenAndTapBecomeCoreEventsInOrderAfterAttach` and `testPermissionIsAskedOnceWhenPairedAndRegistrationFollowsOnlyAYes`, with an array as the sink and a recording fake `PushCenter`.

New file `apps/ios/Pi/Shell/PushNotifications.swift` holds only system code:

- `SystemPushCenter: PushCenter`: `requestAuthorization` calls `UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])` and returns its `Bool` (false on error). `registerForRemoteNotifications` calls `UIApplication.shared.registerForRemoteNotifications()`.
- `final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate` with a `PushEventBuffer`:
  - `application(_:didFinishLaunchingWithOptions:)`: set `UNUserNotificationCenter.current().delegate = self`.
  - `application(_:didRegisterForRemoteNotificationsWithDeviceToken:)`: `buffer.send(PushRouting.tokenEvent(deviceToken))`.
  - `userNotificationCenter(_:didReceive:withCompletionHandler:)`: when `PushRouting.tapEvent(userInfo: response.notification.request.content.userInfo)` gives an event, `buffer.send(event)`.
  - `willPresent` is not implemented, so a notification that arrives while the app is in the foreground is not shown.
  - `attach(_ core: CoreShell)` calls `buffer.attach { core.send($0) }`.

`PiApp` adds `@UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate`. The root's `.onAppear` sends `.start` and then calls `delegate.attach(core)`. The tap event may come before `.start`; the core keeps it (Decision 6).

`RootView` owns one `PushRegistrar(center: SystemPushCenter(), environment: ProcessInfo.processInfo.environment)` and calls `viewChanged(screen:connection:)` in `.task(id:)` keyed on the screen and the connection. iOS shows the prompt only the first time; later calls return the stored answer. `PI_TEST_SEAMS=1` keeps the system alert out of the desktop end-to-end UI tests.

`Pi.entitlements` gets `aps-environment` `development` and `PiRelease.entitlements` gets `aps-environment` `production`. `ios.mjs signing` checks both keys.

**TestFlight signing (checked, see Spikes).** TestFlight builds come only from Xcode Cloud with automatic signing and cloud-managed profiles ("iOS Team Store Provisioning Profile: me.kirsteins.pi"). The App ID `me.kirsteins.pi` already has the `PUSH_NOTIFICATIONS` capability. So Xcode Cloud's managed profile can carry `aps-environment`, and no profile or certificate needs a manual change. Simulator builds are signed with `-` and no team, as for the App Attest entitlement today.

### 8. Rollout (not acceptance criteria)

These are one-time operational steps after every scenario passes, not acceptance criteria, because the epic forbids live-relay runs as checks. The implementer redeploys `pi-relay` through the Cloudflare MCP tools, as earlier relay tasks did: build the bundle with `pnpm relay:deploy --dry-run --outdir <tmp>`, upload `worker.js` with the one `ROOM` binding, no vars and no migration, and `keep_bindings: ["secret_text"]` in the upload metadata so the secrets survive. `APNS_KEY_ID` (`A73TG8U67Y`) and `APNS_ENVIRONMENT` (`production`, because TestFlight builds use the production APNs environment) are not sensitive and go through the MCP secrets endpoint.

**The key.** Spike 3 shows that every value an agent passes through a tool call is written to the agent's session file, and spike 4 shows that the Cloudflare connection cannot create API tokens. The user accepts that the key passes once through the agent's session file (lead's answer, 2026-12-21, option (c)). So the implementer sets `APNS_KEY` in one codemode script: `tools.bash` reads the key from the login keychain into a variable, and `tools.mcp__cloudflare__execute` puts it with `PUT /accounts/{account_id}/workers/scripts/pi-relay/secrets` as `secret_text`. The script returns only `success` and the secret name. The key is never written to the repository, a doc, a committed file, a scratch file or a printed log line. The implementer then checks through the MCP secrets list that `APNS_KEY` exists, without its value (the API never returns it).

**Smoke run.** `apps/relay/scripts/smoke.mjs` gets a `--push` flag. With it, after the existing steps, the desktop sends `push` with a random 64-character hex token and thread `smoke:push`, expects `{"type":"push-result","status":400,"reason":"BadDeviceToken"}`, and prints `push reached APNs`. `BadDeviceToken` proves that APNs accepted the JWT and the topic in the chosen environment; a bad key gives `403 InvalidProviderToken`. No notification can be delivered to a random token. The deploy test's local smoke run does not pass `--push`, because the local relay has no APNs settings.

The README's `## Deployed run` gets a dated entry with the bundle's SHA-256, the steps, the secret names (never values) and the smoke output, as the existing check requires.

## Spikes

1. **The App ID has Push, and Xcode Cloud manages the profiles.** A read-only App Store Connect call (`GET /v1/bundleIds?filter[identifier]=me.kirsteins.pi&include=bundleIdCapabilities,profiles`, with the API key in `~/.appstoreconnect`) on 2026-12-21 returned the bundle id `5TQGMK9358` with the capabilities `IN_APP_PURCHASE`, `PUSH_NOTIFICATIONS` and `APP_ATTEST`, and active `IOS_APP_STORE` and `IOS_APP_ADHOC` profiles "iOS Team Store Provisioning Profile: me.kirsteins.pi", made by Xcode Cloud. Result: adding `aps-environment` needs no manual signing change.
2. **The keychain key works against both APNs hosts.** A Node script read the key from the login keychain into memory (never into a file), signed an ES256 JWT (`kid` `A73TG8U67Y`, `iss` `FN5YR78T7X`) and posted with HTTP/2 to `/3/device/<random 64 hex>` with topic `me.kirsteins.pi`. `api.push.apple.com` answered `400 {"reason":"BadDeviceToken"}`, and `api.sandbox.push.apple.com` answered the same. Result: key, key id, team and topic are accepted in production, and a random token is a safe live smoke check. Worker `fetch` reaching APNs over HTTP/2 was already proven in `docs/remote-architecture.md` section (d).
3. **Tool calls are logged.** A codemode script made a random marker with one bash call, passed it to a second bash call inside the script and returned only its length. The marker was then found in the agent's session file (`$PI_SESSION_FILE`). Result: no agent may pass the APNs key through any tool call.
4. **The Cloudflare connection cannot create API tokens.** `GET /user/tokens` and `GET /accounts/<id>/tokens` through the MCP `execute` tool answered `403` (code 9109). `GET /accounts/<id>/workers/scripts/pi-relay/secrets` answered `200` with no secrets. Result: a local script cannot get a short-lived token to upload the key itself.
5. **The core's Swift types can be used in `PiUITests`.** `cargo run --locked -p pi-remote-core --bin codegen --features facet_typegen -- /tmp/push-spike/gen` wrote the pure-Swift package `PiRemoteTypes`. Its `PiRemoteTypes.swift` declares `indirect public enum Event: Hashable, Equatable`, and also `ScreenView` (`starting`, `pairing(busy:)`, `threads`) and `ConnectionView` (with `demo`), both `Equatable`. It holds no Rust binary. Result: `PushRouting` can return real `Event` values, and the test can compare them.
6. **Existing check state.** `sh -c '! grep -n -w -i -E "lead|...|stage" apps/desktop/electron/platform/notification-manager.ts'` exits 1 today because of the comment on line 152. Decision 1 rewords it.

## Risks / Trade-offs

- A push is lost when the desktop is not connected to the relay at that moment, or when the relay's push bucket is empty. Accepted for the MVP.
- The push bucket resets when the room's Durable Object hibernates. Accepted (Decision 4).
- Moving the rules out of `NotificationManager` could change desktop notifications. The move keeps the order and the code of each step. The new unit scenario checks the desktop sink and the phone sink on the same events. The existing end-to-end checks of `desktop-notifications` are not run in this epic (user rule of 2026-12-17).
- Apple sees the thread id with each push. It is an opaque id, not content.

## Size

The change has 13 scenarios. Keep it as one change. A push is usable only when every part is in place: the phone must send its token, the desktop bridge must keep it, the desktop must decide and send the push, the relay must sign it for APNs, and the app must have the entitlement and open the tapped thread. Any slice made of fewer parts is a layer, and the user can test nothing new with it on TestFlight. The scenarios are small and focused: 3 relay tests in one file, 1 bridge test, 2 core tests in one file, 2 desktop unit tests in one file, the 2 unchanged-in-substance scenarios of the modified "lifecycle plugin owns the notification policy" requirement (its existing plugin test and the widened grep), and 3 iOS checks (2 focused tests in one file and the signing command). None of them is an end-to-end run. Three of the 13 only exist because the design check asked for the wiring to be proven (the bridge-process push input, the iOS event mapping and the permission decision).

## Review bar

The scenario checks prove:

- Relay: the `push` message's validation, that neither the token nor the thread id reaches the runtime's log output (on success and on an APNs error), the signed APNs request (headers, JWT header, claims and signature, reuse of one JWT), the exact generic body, the `push-result` answers for success, invalid and rate limited, that a phone cannot push, that no token is stored, the per-room limit across desktop sockets, and the mapping of `APNS_ENVIRONMENT` and missing settings in `apnsSettings`. All against a mock APNs server in the local Workers runtime.
- Bridge: token storage for the awaiting and the confirmed phone, the token format check, the `push` control text, that `push_registration` never reaches main, and that revoke forgets the token.
- Core: the token is sent on each session and never in the demo; a tap opens its thread on a cold launch and while another thread is open, and is ignored without credentials.
- Desktop: `ThreadNotifier` sends the phone exactly the picks it sends the desktop sink, with the same targets, for finished runs, info and warning notices, failures, dialogs, muted threads, viewed threads, workflow cards and the preference switch.
- iOS: the entitlement files and signing settings; `PushRouting`: the token and tap mapped to the exact core events, nil for a missing or non-string thread, and events held until attach and then passed on in order; `PushRegistrar`: when permission is asked, that it is asked once, and that registration follows only a yes.
- Desktop wiring: `phonePushSink` and `RemoteBridgeOwner.pushToPhone` post the `push` input to the bridge process, and do nothing when no bridge runs.

Not proven by a check (accepted risk):

- The `503 not configured` answer at runtime (only `apnsSettings` returning undefined is checked), the `502 unreachable` answer, the JWT renewal after 30 minutes, and the bridge sending no `push` while its relay connection is not authenticated.
- Real delivery to an iPhone, the 10-second latency, and the notification's look. The user checks these on the TestFlight build.
- The bare iOS system calls in `PushNotifications.swift`: `SystemPushCenter`'s two calls, that iOS calls the `AppDelegate` methods, the delegate assignment, and `RootView` calling `viewChanged`. They are only compiled; the user checks them on the TestFlight build.
- The two lines in `main.ts` that build and start the `ThreadNotifier`, and `NotificationManager.showThreadNotification` (no unit test can load Electron).
- The rollout: the hosted relay's secrets, deploy, smoke run and README record. They are one-time operational steps after the scenarios pass, not acceptance criteria, because the epic forbids live-relay checks. The existing offline scenario "The deploy command and config are right and build without a login" (spec `relay`) still checks the dry-run bundle and that `wrangler.jsonc` has no `vars`.

## Open Questions

None. The question of how the APNs key becomes a Worker secret was answered by the lead on 2026-12-21: option (c), the key passes once through the agent's session file, as the user accepted when choosing the deploy.
