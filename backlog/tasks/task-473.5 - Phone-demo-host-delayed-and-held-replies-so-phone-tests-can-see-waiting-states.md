---
id: TASK-473.5
title: >-
  Phone demo host: delayed and held replies, so phone tests can see waiting
  states
status: To Do
assignee: []
created_date: '2026-12-24T10:07:49Z'
labels:
  - ios
  - remote
  - testing
dependencies: []
parent_task_id: TASK-473
priority: high
type: chore
ordinal: 642000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: in demo mode (crates/pi-remote-core/src/app.rs transmit) every reply arrives in the same core update, so DemoTests run with zero latency. No phone test can see a pending, loading or empty state, and TASK-360.36 was settled by removing a timing test. The phone slices of TASK-473 need this seam for their checks.
Scope: a test-only knob (for example PI_TEST_DEMO_LATENCY_MS) and a hold-until-released seam in DemoHost; replies go through the timer effect. No product behaviour changes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With a demo latency set, a core test sees a sent command pending before its reply arrives
- [ ] #2 A held reply is delivered only after the test releases it
- [ ] #3 Without the knob, demo behaviour is unchanged
<!-- AC:END -->
