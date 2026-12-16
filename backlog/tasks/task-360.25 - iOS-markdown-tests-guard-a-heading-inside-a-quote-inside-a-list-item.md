---
id: TASK-360.25
title: iOS markdown tests guard a heading inside a quote inside a list item
status: To Do
assignee: []
created_date: '2026-12-16T12:45:57Z'
labels:
  - ios
  - remote
  - tests
dependencies:
  - TASK-360.19
parent_task_id: TASK-360
priority: low
type: chore
ordinal: 526000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found by the TASK-360.19 reviewer (iOS markdown transcript, PR #165) on 2026-12-16. Review fix round 2 fixed the parser in `crates/pi-remote-core` so that a heading inside a quote inside a list item shows as a quote block, for example:

```
- Parent.

  > ## Quoted heading
```

When the big markdown test was later split into one test per topic, the test `markdown_nested_blocks_follow_their_item_or_footnote` kept a quoted paragraph and a plain heading, but lost the quoted heading. The reviewer broke this case in the parser on purpose, and all 13 markdown tests still passed. The parser is correct today; only the test guard is missing.

Both review fix rounds were used up. The user accepted the pull request as it is and asked for this backlog task, which is not part of the running workflow. The same follow-up can also remove a repeated `## ADDED Requirements` heading in that change's spec file, a cosmetic note from the same review.

Related tasks: TASK-360.19
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The nested-blocks markdown test includes a heading inside a quote inside a list item, in its input and expected output
- [ ] #2 A run with the parser broken so that heading comes out as a plain heading makes that test fail
- [ ] #3 The markdown spec states the case, and its repeated ADDED Requirements heading is removed
<!-- AC:END -->
