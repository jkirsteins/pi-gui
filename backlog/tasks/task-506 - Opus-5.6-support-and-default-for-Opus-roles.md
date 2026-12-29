---
id: TASK-506
title: Opus 5.6 support and default for Opus roles
status: Done
assignee: []
created_date: '2026-12-27T04:40:56Z'
updated_date: '2026-12-27T12:31:21Z'
labels: []
dependencies: []
priority: medium
ordinal: 712000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
What: make Claude Opus 5.6 available in pi-gui and the default wherever Opus 5.5 is a default today.

Why: pi 1.8.0 (pi-ai catalog) does not know claude-opus-5-6, so the Claude bridge does not list it. Opus 5.6 first appears in pi-ai 1.11.0; pi-coding-agent 1.12.0 pins pi-ai 1.12.0.

Scope (OpenSpec change opus-5-6-default):
- Upgrade @earendil-works/pi-ai and pi-coding-agent 1.8.0 -> 1.12.0.
- Upgrade bundled pi-claude-bridge 0.13.2 -> 0.13.4 (lists claude-opus-5-6 as measured 1M context); carry patches/pi-claude-bridge@0.13.2.patch over.
- plugins/lifecycle/roles.json: lead, designer, gate and reviewer fallback -> claude-bridge/claude-opus-5-6. Update matching specs.
Out of scope: Sonnet 5.6, historic specs and archived tasks, the user's own pi defaultModel.

Related tasks: TASK-470.9, TASK-423
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The bundled Claude bridge lists claude-opus-5-6 in a session and in the model list
- [ ] #2 The role table resolves lead, designer, gate and the reviewer fallback to claude-bridge/claude-opus-5-6
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: opus-5-6-default
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #277: https://github.com/jkirsteins/pi-gui/pull/277
<!-- SECTION:FINAL_SUMMARY:END -->
