---
id: TASK-360.34
title: Attach images and files from the phone's composer, like the desktop composer
status: Done
assignee: []
created_date: '2026-12-16T23:38:05Z'
updated_date: '2026-12-18T03:22:29Z'
labels:
  - ios
  - remote
  - desktop
dependencies:
  - TASK-360.32
  - TASK-360.33
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 548000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user asked on 2026-12-17 for feature parity between the phone's composer and the desktop composer: attach images and files to a message from the iOS app. The original epic MVP left attachments out (TASK-360 "Out of scope for the MVP"). The user has now asked for them.

On the desktop, the composer takes image attachments (with type, byte, file-size and pixel checks: `SUPPORTED_COMPOSER_IMAGE_TYPES`, `assertComposerImageBytes` and related) and file attachments (`ComposerFileAttachment`). See `apps/desktop/src/features/conversation/composer-attachments.ts`, `composer-surface.tsx` and `image-attachment-thumb.tsx`. The phone should offer the same, through native iOS pickers: the photo library, the camera, and the Files app.

What it needs:
- **iOS:** attach from Photos, the camera and Files, show thumbnails and file chips in the composer like the desktop, remove an attachment before sending, and send with text in one action, including steer or queue while a thread runs.
- **Protocol and desktop:** attachment bytes go from the phone to the desktop over the encrypted channel. It has a 64 KB message limit, so they go in chunks. The desktop checks each attachment with the same limits and types as its own composer, and an invalid one returns an error with no side effects. The message then lands in the thread exactly as if attached on the desktop, marked as sent from the phone.
- **Phone core:** transfer state and progress live in the Rust core (`crates/pi-remote-core`), shown in the composer with the activity style of TASK-360.32.

Builds on TASK-360.32 (composer polish) and TASK-360.33 (transcript images, which brings image transfer from desktop to phone). The iOS guardrails of TASK-360.20 apply. If this grows past one reviewable pull request, for example images first and files second, the lead tells the workflow thread before building.

Part of TASK-360 (read its "Confirmed decisions" before starting).

Related tasks: TASK-360.5, TASK-360.11, TASK-360.32, TASK-360.33
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 From the iOS composer the user can attach images from Photos or the camera and files from the Files app, see them as thumbnails or chips, remove them, and send them with or without text, also as steer or queue while a thread runs
- [ ] #2 Attachments reach the desktop over the encrypted channel in chunks within the message limit, and the message lands in the thread with the same attachments as if added in the desktop composer, marked as sent from the phone
- [ ] #3 The desktop validates phone attachments with the same types and size and pixel limits as its own composer, and an invalid attachment returns a clear error on the phone with no side effects
- [ ] #4 Upload progress and failures show in the phone composer
- [ ] #5 Focused tests cover every criterion above: cargo tests for the core's transfer, and desktop unit tests for chunk handling and validation. No end-to-end or simulator UI tests
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided by the user on 2026-12-17, for every future task in this epic: no end-to-end tests. Scenario checks are only focused tests on what the task changed: cargo tests, desktop unit tests, and Workers-runtime tests for the relay. No Electron e2e runs, no iOS simulator UI tests, no real-desktop or live-relay runs, and no screenshot checks. iOS visual work is checked by the user on the TestFlight build that every push to `jk` produces. If an existing e2e test fails, it is handled separately, not inside the task. Leads decline any design that needs an e2e check.

OpenSpec change: phone-composer-attachments. Decided 2026-12-17: phone files saved under pi-gui app data remote-uploads/<thread>/, 25 MB per file, sanitized non-colliding names; images use desktop composer limits, HEIC converted to JPEG on phone; uploads paced under relay rate limit; cleanup of old uploads out of scope (to be filed).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
PR #192 merged. The iOS composer attaches images (Photos, camera; HEIC -> JPEG) and files (Files app, up to 25 MB) and sends them with send, steer or queue. Protocol v3 adds paced, chunked uploads (upload_start/chunk/ack/result); the core tracks progress and holds image requests during uploads. The desktop checks images with the composer's own limits, stages files and moves them to app data remote-uploads/<thread>/ with safe unique names only when the message is sent, and submits through the window's path marked from the phone. Follow-ups: TASK-360.41 (upload cleanup), TASK-360.43 (README direction).
<!-- SECTION:FINAL_SUMMARY:END -->
