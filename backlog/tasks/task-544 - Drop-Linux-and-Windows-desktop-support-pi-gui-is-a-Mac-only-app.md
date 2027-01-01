---
id: TASK-544
title: 'Drop Linux and Windows desktop support: pi-gui is a Mac-only app'
status: To Do
assignee: []
created_date: '2026-12-29T12:26:01Z'
updated_date: '2026-12-31T10:14:03Z'
labels:
  - desktop
  - ci
dependencies: []
references:
  - >-
    backlog/tasks/task-563 -
    Epic-a-headless-server-runs-your-threads-and-workers-and-you-control-it-from-the-phone.md
priority: medium
type: chore
ordinal: 760000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: the codebase carries Linux and Windows packaging, CI jobs, platform branches and open bugs, but the user does not use those systems.

The user's own words (2026-12-29): "Do we need to keep Linux and windows around? I only care about macOS. Maybe it simplifies our codebase if we drop support ?" The answer on the card in TASK-473.29 was "Yes, as a separate task".

What TASK-473.29 found (rough counts, by text search on jk 8589fd971):
- Files only for Linux or Windows, about 800 lines: .agents/skills/testing-windows-desktop/SKILL.md, apps/desktop/resources/linux/after-remove.sh, and in apps/desktop/scripts: electron-builder-nsis-fix.test.mjs, package-windows.mjs, verify-linux-release.sh and its test, verify-windows-release.ps1.
- About 66 lines in 30 non-test files mention win32 or linux. Not all can go: some also select the Mac path.
- CI and release: desktop-package-linux and desktop-package-windows in .github/workflows/ci.yml, the Linux and Windows parts of release.yml, and windows-release-diagnostic.yml. All three workflows are disabled on the fork. openspec/specs/fork-ci/spec.md says the inherited workflow files stay unchanged, so that spec must change if they are edited or removed.

Constraints to check in discuss:
- Fork CI (.github/workflows/fork-ci.yml) runs on Ubuntu. Scripts, tests and tools that it uses must still run on Linux, although the app no longer supports it.
- This is a fork. Removing shared lines can cause conflicts when upstream changes are merged (last upstream merge found: 2026-12-05). Weigh removing whole files against editing shared code.
- The phone app is out of scope.
- Decided by the user on 2026-12-31 (epic TASK-563): the host that runs threads will also run headless on Linux servers, not only on Macs. Dropping the Linux desktop app still stands, but keep what that host needs on Linux, or leave it for TASK-563: child process cleanup on Linux (keep TASK-401 open for it), Linux builds of the Rust crates the host uses, and the tools the host bundles.

Tasks that this decision may make unnecessary; check each before closing it: TASK-543 (Linux AppImage build), TASK-401 (Linux process cleanup), TASK-400 (Windows process cleanup), TASK-179 (Windows .cmd shims). TASK-35 asks for Linux Core test shards on pull requests; that is about CI machines, not Linux support.

Related tasks: TASK-473.29, TASK-543, TASK-401, TASK-400, TASK-179, TASK-35
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The repository has no packaging, release or package CI path for Linux or Windows
- [ ] #2 App code that serves only Linux or Windows is removed, and the Mac app packages and passes its checks as before
- [ ] #3 Fork CI still passes on its Ubuntu machines
<!-- AC:END -->
