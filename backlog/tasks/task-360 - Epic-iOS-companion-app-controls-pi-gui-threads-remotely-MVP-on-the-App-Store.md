---
id: TASK-360
title: >-
  Epic: iOS companion app controls pi-gui threads remotely (MVP on the App
  Store)
status: To Do
assignee: []
created_date: '2026-12-13T00:07:16Z'
updated_date: '2026-12-23T10:07:48Z'
labels:
  - ios
  - remote
  - epic
dependencies: []
references:
  - https://github.com/redbadger/crux
  - https://github.com/jonesphillip/paje
  - https://github.com/f0rc/apns
  - https://developers.cloudflare.com/durable-objects/best-practices/websockets/
documentation:
  - docs/architecture.md
  - openspec/specs/state-pushes/spec.md
priority: medium
type: feature
ordinal: 420000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
Agents in pi-gui often stop and wait for the user (ask_user questions, design and plan approvals, amendment and merge cards) or finish while the user is away from the desk. Today the only way to answer is at the desktop, so work stalls for hours. A native iOS companion app lets the user follow threads, steer them, answer every card and start new work from anywhere, while the desktop stays the only source of truth.

## Confirmed decisions (planning interview with the user, 2026-12-13)
1. **Source of truth is the desktop.** The phone holds no authoritative state. It mirrors what the desktop projects to it and sends commands that the desktop validates as strictly as renderer IPC. While offline the phone may show its last view, marked stale and read-only.
2. **Reach from anywhere, including mobile data, through a tiny relay.** One Cloudflare Worker with one SQLite-backed Durable Object per paired desktop ("room"). Desktop and phone both open outgoing WebSockets: no open ports, no accounts, no database. The relay forwards opaque encrypted frames and reports desktop presence (online/offline). Use the WebSocket Hibernation API so idle rooms cost nothing. Add backend complexity only when there is no other way.
3. **End-to-end encryption.** Noise protocol (Rust `snow` crate). Pairing by scanning a QR code shown by the desktop (relay URL, room id, desktop public key, one-time pairing secret with short expiry). The desktop confirms each new device and can revoke it. The relay never sees plaintext. Phone access is off by default on the desktop, because a prompt sent to an agent can run code on the machine.
4. **Rust core, native UI.** The phone's logic is a Rust core built with the Crux framework (crux_core 0.20 at planning time: Swift bindings through BoltFFI, Rust-side effects through Crux middleware), chosen for testability. Screens are SwiftUI. The user's long-term goal is to reuse this Rust code for all of pi-gui and move away from Electron, so client logic must not be iOS-specific.
5. **One shared protocol crate.** A Rust crate owns wire types, the Noise handshake, framing and version negotiation. The phone uses it inside the Crux core. The desktop loads the same crate as a napi-rs Node addon in its own Electron utility process. TypeScript (and Swift) types are generated from the Rust types; no hand-written second implementation.
6. **MVP features:** pair; connection banner (online / desktop offline / reconnecting); thread list by project with status, lifecycle stage badge and needs-you mark; live streaming transcript; composer (send, steer or queue while running, Stop); answer every card (questions, quick answers, design/plan approval, amendment, merge, typed reply); start a new thread (local or worktree, Spec or Plan); push notifications when a thread needs the user or finishes.
7. **Push notifications from the relay itself.** APNs is called directly from the Worker with `fetch` and an ES256 JWT signed with WebCrypto. Worker fetch negotiates HTTP/2 with APNs; this is how the open-source projects jonesphillip/paje and f0rc/apns work (the Workers `node:http2` module is only a stub, which does not matter here). Prove it with a real sandbox push in the foundation subtask. Notification text carries no thread content. Device tokens travel from the desktop with each push request, so the relay stays stateless.
8. **Audience: every pi-gui user, through the App Store.** One shared relay hosted by the publisher, with abuse limits. The relay URL is configurable for people who self-host. App and desktop of different versions negotiate a protocol version and show a clear "update" screen when incompatible. A built-in demo mode lets App Review and screenshots work without a desktop.
9. **Own infrastructure only.** Publisher's paid Apple Developer Program membership and Cloudflare account (both exist). Relay at a subdomain of kirsteins.me (the zone is already on Cloudflare DNS), for example pi-relay.kirsteins.me. Relay, iOS app and desktop release each deploy from the repository with one command.
10. **Self-hosting (dogfooding).** Work is ordered so a TestFlight build that can follow and steer threads and answer cards reaches the user's phone early. Later subtasks are driven from the phone. The epic ends when a full pi-gui task (discuss to merged pull request) is run using only the phone.

## Out of scope for the MVP (possible later tasks)
Diff review, terminal, settings, model and thinking pickers, image/file attachments, extension views, backlog viewer, archiving threads, several desktops per phone, direct LAN/Tailscale transport, rich notification text through a notification service extension, Android or macOS clients, keeping the Mac awake.

## Repository context
The desktop already pushes state to each window as numbered changes with catch-up after a gap (openspec/specs/state-pushes), and each window has its own view and captured session target (docs/architecture.md, window owner). A paired phone should become one more such view behind the same validation, not a parallel path.

## Order
Foundation -> protocol crate and relay -> desktop bridge -> desktop remote API and pairing UI -> Crux core -> iOS walking skeleton -> cards -> TestFlight (dogfooding starts) -> new thread and push -> hardening -> App Store -> self-hosting proof. Dependencies are recorded on each subtask.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The iOS app is live on the App Store and pairs with a released pi-gui desktop build through the hosted relay
- [ ] #2 From the phone alone the user can follow, steer, stop, answer every card in, and start pi-gui threads, while the desktop stays the source of truth
- [ ] #3 The phone shows when the desktop goes offline and reconnects by itself when it comes back, without pairing again
- [ ] #4 The relay never receives plaintext thread content
- [ ] #5 Relay, iOS app and desktop release each deploy from the repository with one command on the publisher's own accounts, with docs for self-hosting the relay
- [ ] #6 A full pi-gui task from discuss to merged pull request was run using only the phone
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Scope change by the user, 2026-12-13: no CI work in this epic (every check runs locally through documented commands) and no non-macOS builds (the desktop addon and phone access are macOS-only for now). Subtasks 360.1, .2, .3, .4, .7, .8 and .10 were updated. CI work moved to TASK-367.

Decided by the user on 2026-12-14: the iOS app's bundle id is `me.kirsteins.pi` (team FN5YR78T7X). TASK-360.1 registers this App ID with Push. Never register temporary App IDs.

Decided by the user on 2026-12-14: a desktop pairs with exactly one phone. A room holds at most one desktop and one phone, and pairing a new phone replaces and revokes the old one. Several phones per desktop is out of scope for the MVP.

Decided by the user on 2026-12-14: agents deploy the relay through the Cloudflare MCP tools, uploading the bundle built by wrangler with no login. They never ask the user for `wrangler login`. `pnpm relay:deploy` (wrangler) is the documented one-command deploy for self-hosters only, and its check is a dry run.

Decided by the user on 2026-12-15 (TASK-360.6): phone handover is keyed to the pairing secret. The new phone's relay id is derived from the one-time pairing secret. While the QR code is open (at most 5 minutes), the desktop tells the relay to admit exactly that id, and the admitted phone replaces the connected one; nobody else can kick the current phone. On Revoke, the desktop tells the relay to drop the phone at once. TASK-360.6 changes the relay, the phone core and the protocol crate as needed, and redeploys the relay through the Cloudflare MCP tools.

Decided by the user on 2026-12-17, for every future task in this epic: no end-to-end tests. Scenario checks are only focused tests on what the task changed: cargo tests, desktop unit tests, and Workers-runtime tests for the relay. No Electron e2e runs, no iOS simulator UI tests, no real-desktop or live-relay runs, and no screenshot checks. iOS visual work is checked by the user on the TestFlight build that every push to `jk` produces. If an existing e2e test fails, it is handled separately, not inside the task. Leads decline any design that needs an e2e check.

Updated by the user on 2026-12-17, replacing the 'no simulator UI tests' part of the earlier no-e2e rule: "you can use the simulator. Just don't run the entire e2e suite, and reuse simulators, instead of spawning new ones all the time". iOS screen work may be checked by one focused UI test per scenario (`ios.mjs test --only <Target/Class/test>`). Never run the whole PiUITests or DesktopE2ETests suite, as a check or by hand. `ios.mjs test` reuses one named simulator per worktree (TASK-360.32 makes this change). Logic is still checked with cargo, desktop unit and Workers-runtime tests. Where a later subtask's criteria say 'no simulator UI tests', this rule applies instead.

From the user on 2026-12-23: "We have CI checks now on latest jk so local full suites don't matter anymore." Leads and workers run only the scenario checks and focused tests for what they changed. They never run a full suite locally, and rely on the pull request's CI checks for the rest. Merge `jk` into a task branch so its pull request picks up CI.

Decided by the user on 2026-12-23: "I want all branding to be swappable later that is user facing. And things like non user facing I want to be generic so I don't need to touch them when I change names." User-facing names and brand text (app name PadPi, store text, pages) come from one place, so a rename touches only that place. Non-user-facing names (hosts, folders, identifiers, crate and target names) are generic and carry no brand. Nothing relates to upstream pi-gui (minghinmatthewlam/pi-gui, pi-gui.com). Web pages live on a generic host under kirsteins.me.
<!-- SECTION:NOTES:END -->
