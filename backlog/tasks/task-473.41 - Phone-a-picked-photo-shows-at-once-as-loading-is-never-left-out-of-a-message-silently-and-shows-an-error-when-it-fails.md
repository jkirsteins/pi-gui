---
id: TASK-473.41
title: >-
  Phone: a picked photo shows at once as loading, is never left out of a message
  silently, and shows an error when it fails
status: To Do
assignee: []
created_date: '2026-12-31T17:43:27Z'
labels:
  - ios
  - ux
  - composer
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/337
  - apps/ios/Pi/Views/ComposerAttachments.swift
  - crates/pi-remote-core/src/uploads.rs
parent_task_id: TASK-473
priority: medium
type: bug
ordinal: 814000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: when the user picks a photo on the phone, from Photo Library or from the row of recent photos (PR #337), the app loads it first. Nothing on screen shows that, and Send stays available for text that is already typed. So a message can go out without its photo and the user is not told.

Found by the implementer and the reviewer of PR #337 (change phone-recent-photos), not reported by the user. The user's words for that change were "show some last known pics that I could tap immediately".

Measured: in 1 of 10 repeat taps on a simulator, on a very overloaded Mac, the attachment took 10.2 s to show. Usually it took about 0.2 s. How long it takes on a real phone, for example for a photo that is only in iCloud, was not measured.

Read in the code, not reproduced:
- Send while the photo loads: the message goes without the photo, and the photo lands in the next draft of the same thread.
- Open another thread while it loads: the photo is dropped.
- Cancel or send the New thread sheet while it loads: the photo can land in the next New thread draft.
- A photo that cannot be loaded or converted is skipped with no error.

The behaviour is older than PR #337. The recent photos row makes it easier to notice, because its panel closes at once.

Related tasks: TASK-473.23 (attachment chips once the app has the attachment), TASK-473.24 (attachments in a message that is already sent). Neither covers the time before the photo is loaded.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 While a picked photo loads, the composer and the New thread sheet show it as loading
- [ ] #2 A message sent while a picked photo loads never goes out without that photo unless the user can see that it is left out
- [ ] #3 A photo picked in one thread or in a cancelled New thread sheet never lands in another draft
- [ ] #4 A picked photo that cannot be loaded or converted shows a visible error
<!-- AC:END -->
