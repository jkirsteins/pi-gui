---
id: TASK-360.10
title: TestFlight build reaches the user's iPhone and dogfooding starts
status: Done
assignee: []
created_date: '2026-12-13T00:07:39Z'
updated_date: '2026-12-16T23:51:40Z'
labels:
  - remote
  - ios
  - relay
dependencies:
  - TASK-360.9
  - TASK-360.17
  - TASK-360.26
parent_task_id: TASK-360
priority: medium
type: task
ordinal: 430000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From this point the rest of the epic is driven from the phone (self-hosting goal). This needs the production relay, a desktop build with phone access on the user's Mac, and a repeatable signed iOS release path.

Needs from the user: the App Store Connect app record and bundle id, an App Store Connect API key for uploads, and signing set up on the publisher's Apple Developer account. Needs: card answering, the pairing UI and the relay.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 One command from the repository builds, signs and uploads an iOS build to TestFlight
- [ ] #2 The production relay runs at the kirsteins.me subdomain, deployed by its one command
- [ ] #3 A desktop build with phone access runs on the user's Mac
- [ ] #4 The user's iPhone, installed from TestFlight, pairs with that desktop over mobile data and can follow, steer and answer cards, as confirmed by the user in the task notes
- [ ] #5 Signing material and API keys live only in the publisher's keychain, never in the repository, and docs list each one
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided by the user on 2026-12-14: the iOS app's bundle id is `me.kirsteins.pi` (team FN5YR78T7X). TASK-360.1 registers this App ID with Push. Never register temporary App IDs.

Decided by the user on 2026-12-14: agents deploy the relay through the Cloudflare MCP tools, uploading the bundle built by wrangler with no login. They never ask the user for `wrangler login`. `pnpm relay:deploy` (wrangler) is the documented one-command deploy for self-hosters only, and its check is a dry run.

From the user on 2026-12-16: the App Store Connect API should already be usable. Reuse what the user built in ~/Projects/ragetetris rather than starting from scratch:
- tools/ios/testflight.sh: a local one-command archive and upload. It runs xcodebuild archive and -exportArchive with method app-store-connect, destination upload, team FN5YR78T7X, automatic signing and -allowProvisioningUpdates, and authenticates with the API key below.
- ASC API key 3VV9UBJX9L at ~/.appstoreconnect/private_keys/AuthKey_3VV9UBJX9L.p8, issuer 7c4a2934-306b-4167-b087-30af3e9dea1c (from ragetetris docs/STATE.md).
- API client and skill: ~/Projects/claude-toolkit/skills/appstore (SKILL.md and scripts/asc-api.swift, which handles the JWT; usage `swift asc-api.swift <path> [--method --body] --pretty`).
- Lessons from ragetetris: build upload errors show at /v1/apps/<id>/buildUploads; Info.plist needs a purpose string for every privacy API the app links (ASC error 90683); answer export compliance in the build (this app uses encryption: Noise, so document it as TASK-360.14 asks).

This epic uploads with the local command only, not Xcode Cloud (user decision: no CI in this epic). Check first whether an App Store Connect app record for me.kirsteins.pi exists (`/v1/apps?filter[bundleId]=me.kirsteins.pi`). If it does not, ask the user, because creating it may need the App Store Connect website. Keep the key outside the repo, and print no key material.

Checked by the workflow thread on 2026-12-16: the ASC API works with key 3VV9UBJX9L and the issuer above, but App Store Connect has no app record for me.kirsteins.pi yet (`/v1/apps?filter[bundleId]=me.kirsteins.pi` returns 0). The public API cannot create app records, so the user has to create it on the App Store Connect website. The workflow thread told the user.

The user created the App Store Connect app record on 2026-12-16, confirmed through the API: app id 6848133447, name "PadPi", bundle id me.kirsteins.pi, SKU pi-gui, primary locale en-US. The bundle id was already registered as "XC me kirsteins pi" with Push Notifications and App Attest. Nothing more is needed from the user before uploading.

OpenSpec change: ios-testflight-release

Decided by the user on 2026-12-16: TestFlight builds come from an on-demand Xcode Cloud workflow that the user creates in Xcode. Agents make the repo Xcode Cloud-buildable (ci_post_clone.sh for xcodegen, the pinned Rust toolchain and the BoltFFI bindings), open the project in Xcode for the user, then trigger builds through the App Store Connect API (POST /v1/ciBuildRuns) and see them into TestFlight internal testing. Info.plist carries ITSAppUsesNonExemptEncryption=YES plus ITSEncryptionExportComplianceCode once encryption declaration 76f822d9-7101-4c1a-a5a8-ca120617619a (proprietary No, third-party Yes, French store Yes, state CREATED with no code yet) has one. This replaces the local upload path. The epic's 'no CI' decision still applies to GitHub CI.

Decided by the user on 2026-12-16 (final): PadPi sets ITSAppUsesNonExemptEncryption = false, like the user's other apps (ragetetris, GymApp, KcalApp, noprocrast). No compliance code, no per-build compliance answers, and no further encryption declarations. Declaration 76f822d9-7101-4c1a-a5a8-ca120617619a is left as it is, unused. Do not ask the user about encryption again. TASK-360.14 should follow the same setting.

Dogfooding confirmed by the user on 2026-12-17: PadPi build 2 (Xcode Cloud run #2, commit b506d9aa), installed from TestFlight, paired with the desktop over mobile data; following a thread, steering it and answering a card all work.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #173: https://github.com/jkirsteins/pi-gui/pull/173
<!-- SECTION:FINAL_SUMMARY:END -->
