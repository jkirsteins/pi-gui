---
id: TASK-281.18
title: 'Composer: an older failed send can overwrite a newer rejected draft'
status: To Do
assignee: []
created_date: '2026-12-12T04:36:31Z'
updated_date: '2026-12-13T17:21:54Z'
labels:
  - desktop
  - renderer
  - composer
dependencies: []
references:
  - apps/desktop/src/features/conversation/hooks/use-session-composer.tsx
  - https://github.com/jkirsteins/pi-gui/pull/100
parent_task_id: TASK-281
priority: low
type: bug
ordinal: 378000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #100 (TASK-204.6, migrate-composer-actions), filed as a NOTE. It was not introduced by that PR: the same probe fails on the merge base.

Steps: send message A, then, while A is still pending, type and send B, which clears the composer. A fails and its rollback puts "first attempt" back into the empty textarea. Then B is rejected. B's rollback sees a non-empty composer, treats A's text as fresh user input, and does not restore B. The composer ends with "first attempt" and B's text ("second attempt") is lost.

The cause is the "only restore if the user did not type meanwhile" rule in use-session-composer.tsx (composerDraftRef.current === ""). It cannot tell an older send's rollback apart from real typing. The reviewer's Electron probe got "first attempt" instead of "second attempt" on both the reviewed head and the merge base (races.log, base-race.log in the reviewer's scratch folder).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When an older send fails and a newer send is then rejected, the composer shows the newer send's text and nothing the user typed is lost
- [ ] #2 A core e2e test reproduces the sequence and fails on the current code
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:21:54Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-281.17, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
