---
id: TASK-360.16
title: Relay accepts only attested phones and rate-limits per device (App Attest)
status: Done
assignee: []
created_date: '2026-12-14T12:41:08Z'
updated_date: '2026-12-16T12:28:19Z'
labels:
  - remote
  - relay
  - ios
  - security
dependencies:
  - TASK-360.3
  - TASK-360.8
  - TASK-360.17
references:
  - >-
    https://developer.apple.com/documentation/devicecheck/establishing-your-app-s-integrity
  - >-
    https://developer.apple.com/documentation/devicecheck/validating-apps-that-connect-to-your-server
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 457000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The hosted relay is shared by every App Store user. Anyone can open a WebSocket to it, so its abuse limits need an identity that is hard to fake. The user asked (2026-12-14) to tie abuse prevention to Apple. Sign in with Apple was rejected because it brings back user accounts (epic decision 2: no accounts), and the desktop, which opens rooms, cannot sign in. Apple App Attest (DeviceCheck framework) gives a hardware-backed key per app install, which Apple attests as a genuine copy of the app `me.kirsteins.pi` (team FN5YR78T7X) on a genuine device. It involves no account and no personal data.

Decisions: a desktop pairs with exactly one phone, and a room holds at most one desktop and one phone (user, 2026-12-14). The relay stays stateless apart from what live sockets need and what a room's Durable Object must remember to know its attested phone. It never sees plaintext.

Needs: the relay Worker (TASK-360.3) and the iOS app skeleton (TASK-360.8). Must land before the App Store release (TASK-360.14). It runs before hardening (TASK-360.13).

Part of TASK-360 (read its "Confirmed decisions" before starting).

Related tasks: TASK-360.3, TASK-360.6, TASK-360.8, TASK-360.13, TASK-360.14
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The phone creates an App Attest key and the relay verifies its attestation (certificate chain to Apple's App Attest root, app id me.kirsteins.pi, counter) before the phone can pair with a room
- [x] #2 Each later phone connection carries an App Attest assertion that the relay verifies, and a connection with a missing, invalid or replayed assertion is refused with a distinct close reason
- [x] #3 The relay forwards no frames in a room until an attested phone has paired with it, so a desktop without an attested phone gets no relaying
- [x] #4 Message-rate and connection limits count per attested device, and the limits are documented
- [x] #5 Simulator, tests and demo mode use a bypass that only a relay configured for development accepts, and the production relay refuses it
- [x] #6 The self-hosting docs explain the App Attest setting, and tests in the Workers runtime cover every criterion above with recorded attestation fixtures
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided by the user on 2026-12-14: agents deploy the relay through the Cloudflare MCP tools, uploading the bundle built by wrangler with no login. They never ask the user for `wrangler login`. `pnpm relay:deploy` (wrangler) is the documented one-command deploy for self-hosters only, and its check is a dry run.

Decided by the user on 2026-12-15 (TASK-360.6): phone handover is keyed to the pairing secret. The new phone's relay id is derived from the one-time pairing secret. While the QR code is open (at most 5 minutes), the desktop tells the relay to admit exactly that id, and the admitted phone replaces the connected one; nobody else can kick the current phone. On Revoke, the desktop tells the relay to drop the phone at once. TASK-360.6 changes the relay, the phone core and the protocol crate as needed, and redeploys the relay through the Cloudflare MCP tools.

OpenSpec change: relay-app-attest. Decided by the user 2026-12-16: record a real attestation and assertion from the user's iPhone Ji17 (UDID 00008150-0014343E0E82401C; never install on any other phone) as fixtures in this task, with development signing (team FN5YR78T7X, App Attest development environment, automatic signing, no other App IDs). Simulator uses a local development relay (pnpm --filter @pi-gui/relay dev); no second hosted relay. Hosted relay accepts both App Attest environments for team FN5YR78T7X only.

Merged in PR #164 (merge commit bbef60b5). Deployed relay bundle SHA-256 c1ee205e2c3380727a6e010de7495f13d215da4bbba19a156d06234c4730e337. Follow-ups filed: TASK-420, TASK-360.21, TASK-360.22, TASK-360.23, TASK-360.24.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #164: https://github.com/jkirsteins/pi-gui/pull/164
<!-- SECTION:FINAL_SUMMARY:END -->
