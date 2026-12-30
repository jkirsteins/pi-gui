---
id: TASK-360.17
title: >-
  Relay hands the room to the newly paired phone and drops a revoked phone at
  once
status: Done
assignee: []
created_date: '2026-12-15T14:59:08Z'
updated_date: '2026-12-16T02:37:10Z'
labels:
  - remote
  - relay
  - desktop
  - ios
dependencies:
  - TASK-360.6
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 477000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A room on the relay holds one desktop and one phone (user decision, 2026-12-14). The relay refuses a second phone with 4403, and the desktop cannot tell the relay to drop a phone. So a new phone cannot pair while the old phone's app keeps its socket open, and a revoked phone keeps the room's only phone slot until it disconnects.

The user decided (2026-12-15) on a full handover keyed to the one-time pairing secret, so that only the phone holding the QR code's secret can take over the room, and nobody else can kick the current phone. TASK-360.6 grew too large, so the user split this part out of it (2026-12-15). TASK-360.6 ships pairing, confirm, revoke and the relay URL in Settings without relay changes.

Design already explored and spiked by the TASK-360.6 designer (all spikes passed):
- **Phone id:** the phone's relay id is the first 16 bytes of SHA-256("pi-remote-phone-id-v1\n" + secret).
- **Relay messages:** the desktop sends `admit` (one phone id, at most 5 minutes, kept only in the desktop socket's attachment, so nothing is stored) and `drop` (closes that phone with a new close code, 4410 "dropped"). An admitted phone replaces the connected one, other ids are still refused, and `drop` closes only the matching phone.
- **Desktop bridge:** sends admit while the QR code is open and drop on Revoke, and warns "relay out of date" on a relay without these messages.
- **Phone core:** `crates/pi-remote-core` derives its id from the secret.

Rollout: deploy the relay first. It stays compatible with old desktops, which never send admit or drop. An old phone core with a random id still pairs when the room is free. Agents deploy the hosted relay through the Cloudflare MCP tools, never with `wrangler login` (user decision). Gate checks never deploy.

Needs: TASK-360.6. TASK-360.10 (TestFlight) and TASK-360.16 (App Attest, also a relay change) wait on this task.

Part of TASK-360 (read its "Confirmed decisions" before starting).

Related tasks: TASK-360.3, TASK-360.6, TASK-360.7, TASK-360.16
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 While that pairing code's one-time secret is valid and unused (at most 5 minutes), only the phone whose relay id is derived from that secret is admitted, and it replaces a connected phone; any other phone id is still refused
- [ ] #2 Revoking the phone on the desktop closes that phone's relay socket at once with a distinct close code, and the relay stores nothing to do so
- [ ] #3 The phone core derives its relay id from the pairing secret, and an older phone core with a random id still pairs when no other phone is connected
- [ ] #4 A desktop connected to a relay without handover support shows that the relay is out of date and still pairs when the room is free; an old desktop keeps working with the new relay
- [ ] #5 Tests in the Workers runtime, cargo tests and Electron end-to-end tests cover every criterion above
- [ ] #6 The hosted relay is redeployed through the Cloudflare MCP tools and a live smoke run of admit, replace and drop against the hosted relay is recorded in the relay README
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Carried over by the TASK-360.6 designer (2026-12-15). Details of the handover design and spikes that the description does not hold.

**Relay wire changes** (spiked in a copy of apps/relay under wrangler dev 4.173.1):
- Desktop text messages, accepted only from an authenticated desktop: `{"type":"admit","phone":"<22 base64url>","ms":<n>}` (ms capped at 300000) and `{"type":"drop","phone":"<id>"}`. The admitted id and its expiry live only in the desktop socket's attachment (serializeAttachment), so they survive hibernation and are never written to Durable Object storage.
- `drop` closes the live phone socket only when its id matches, with the new close code 4410 `dropped`, and the desktop gets `phone-left`.
- An admitted id that connects while another phone is live closes the old phone with 4403 `another phone connected` (not 4409, so the old phone's core shows "in use elsewhere" instead of stopping as replaced). The desktop gets `phone-joined` and no `phone-left`.
- `phone-joined` carries `"phone":"<id>"`, and `ready` carries a `"version":2` field. A desktop that sees `ready` without `version` treats the relay as out of date (criterion #4).
- Spike results: a not-admitted id still got 4403; the admitted id replaced phone A and the desktop's next frame reached only the new phone; phone A could not come back while the admitted phone was in (4403); `drop` of another id did nothing; `drop` of the live id gave 4410 plus `phone-left`.
- Storage check: the admitted id was in no file under the persist folder's `v3/do/`. It IS in miniflare's local trace store (`v3/observability/...`) because request URLs are traced there. The existing "relay keeps no data" test already looks only under `v3/do/`; keep the new check scoped the same way, and add admit and drop to that test's session so it still proves "stores nothing".
- Not yet spiked: an admit whose `ms` has passed must no longer evict. Test it.

**Phone id:** the first 16 bytes of SHA-256("pi-remote-phone-id-v1\n" || 16-byte secret), as unpadded base64url (22 characters). Spiked with sha2 0.11. The relay learns nothing about the secret from it. The core replaces its `RandomOperation { len: 16 }` phone-id step with this derivation. The stored credentials keep the derived id for reconnects.

**Phone name in the core (moved here from TASK-360.6):** TASK-360.6 adds the optional `name` to `Hello` in the protocol crate and shows it on the desktop, tested with the Rust test phone's `--name` flag. This task makes `crates/pi-remote-core` take the device name from the shell at pairing (for example `Event::Pair { code, name: Option<String> }`) and send it in `Hello`. Spike: an old `Hello` type parses a `Hello` with `name` (serde ignores unknown fields); a 64-character name of 4-byte characters gives a 338-byte Hello.

**Bridge:** sends `admit` with the derived id when main creates a pairing, and clears it when the QR code closes. On Revoke it sends `drop` with the revoked phone's relay id, so the registry entry must keep that id: compute it from the pairing secret at pairing time. A phone core with a random id has no derivable id; for it, drop is skipped and the bridge-side revoke from TASK-360.6 still applies.

**Rollout:** 1) deploy the relay first (old desktops ignore the new `ready` and `phone-joined` fields and never send admit or drop; a desktop's other text was ignored before). 2) ship the desktop. 3) ship the phone core. No phone app has shipped yet.

**Deploy check:** extend `apps/relay/scripts/smoke.mjs` with admit, replace and drop steps, so `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me` exits non-zero when they fail. Record the run in the README's `## Deployed run`. Add 4410 to `limits.ts` and the README close-code table (the readme test checks one row per code).

OpenSpec change: relay-phone-handover

User decision 2026-12-15 (via workflow thread): criterion #1 reworded from 'while the QR code is open' to 'while that code's one-time secret is valid and unused'. Closing the QR panel by hand does not end the admit; cancelling the secret on panel close is a separate backlog task.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #156: https://github.com/jkirsteins/pi-gui/pull/156
<!-- SECTION:FINAL_SUMMARY:END -->
