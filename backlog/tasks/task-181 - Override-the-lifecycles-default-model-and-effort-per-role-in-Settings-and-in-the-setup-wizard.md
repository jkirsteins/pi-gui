---
id: TASK-181
title: >-
  Override the lifecycle's default model and effort per role in Settings and in
  the setup wizard
status: To Do
assignee: []
created_date: '2026-12-06T22:51:44Z'
labels:
  - lifecycle
  - settings
  - onboarding
dependencies:
  - TASK-180
references:
  - plugins/lifecycle/roles.json
  - plugins/lifecycle/src/roles.ts
  - plugins/lifecycle/extensions/lifecycle.ts
  - plugins/lifecycle/prompts/lead.md
priority: medium
type: feature
ordinal: 179000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the model and effort each lifecycle role runs with are fixed in plugins/lifecycle/roles.json, which ships inside the plugin (read in plugins/lifecycle/extensions/lifecycle.ts at load time). Today that is lead, implementer, reviewer, babysitter and gate, all on `claude-bridge` (Opus for lead, reviewer, babysitter and gate; Sonnet for the implementer). A user who wants a different model for a stage (for example an OpenAI model as reviewer, or a cheaper babysitter) has to edit a file inside the app, which is lost on update and impossible in a packaged app. The user wants these defaults overridable in Settings and offered as a step in the first-run setup wizard (TASK-180).

Context a future agent needs:
- Roles map to stages: the lead runs every stage, the implementer does build, the reviewer does review, the babysitter does monitor, and `gate` is the independent checker that set_stage runs. The user asked for overrides "per stage"; the role table is where that setting lives today. Settle in discuss whether per-role is enough or whether a stage needs its own setting (for example a different lead model in discuss than in build).
- The lead picks a worker's effort per brief (low, medium, high, xhigh, with a Reason line above the default; see plugins/lifecycle/prompts/lead.md). An override changes the role's default model and default effort; it must not remove that per-brief choice.
- The role table also decides which providers must be signed in. TASK-180's health check derives the required providers from it, so it must read the effective table (defaults plus overrides), and changing a role to a model whose provider is signed out must show the "please set X up" notice.
- Shipped defaults stay in roles.json; overrides are stored outside the plugin so app updates keep them. Where (pi's ~/.pi/agent/settings.json, pi-gui's own settings, or per project as well) is an open question for the design.
- A thread that is already running keeps the model it started with; overrides apply to threads started afterwards.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A Settings page lists every role from roles.json with its default model and effort, and lets the user override either one from the models and efforts available in pi
- [ ] #2 An overridden value is marked as changed and has a Reset to default control that restores the roles.json value
- [ ] #3 The setup wizard from TASK-180 has a step showing the same role list, prefilled with the defaults, which the user can accept as is or change
- [ ] #4 A worker started after an override runs with the overridden model and effort, shown by a test that starts a worker through the lifecycle's role resolution
- [ ] #5 The gate run by set_stage uses the overridden gate model and effort
- [ ] #6 Overrides are stored outside the plugin folder and survive an app restart and a change to roles.json defaults
- [ ] #7 When an override points at a provider that is not signed in, TASK-180's health check reports that provider as required and names the role that needs it
<!-- AC:END -->
