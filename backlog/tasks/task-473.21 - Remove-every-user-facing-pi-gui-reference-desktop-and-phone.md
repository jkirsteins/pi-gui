---
id: TASK-473.21
title: Remove every user-facing "pi-gui" reference (desktop and phone)
status: Done
assignee: []
created_date: '2026-12-26T03:54:01Z'
updated_date: '2026-12-26T15:49:03Z'
labels:
  - desktop
  - ios
  - ui
dependencies: []
parent_task_id: TASK-473
priority: medium
type: chore
ordinal: 674000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user asked, as part of TASK-473, to remove any UI-facing reference to "pi-gui". Scope: every string a user can see in the desktop app and the phone app (window titles, menus, settings, empty states, notifications, dialogs, error messages, pairing screens, tooltips, accessibility labels, i18n catalogs). Replace with neutral wording that does not name the product, or with the product name the user chooses if one is decided (see TASK-102 rebrand) - the lead asks the user if wording is unclear. Not in scope: code identifiers, package names, file paths, logs, internal docs, bundle ids and anything only developers see. Related tasks: TASK-102 (rebrand the fork as an independent project).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 No user-visible string in the desktop or phone app contains "pi-gui"
- [ ] #2 A check fails when a user-visible string containing "pi-gui" is added (for example a scan of the i18n catalogs and Swift string literals)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: remove-pi-gui-ui-strings
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #269: https://github.com/jkirsteins/pi-gui/pull/269
<!-- SECTION:FINAL_SUMMARY:END -->
