## Context

The view model lists projects in the desktop's order, and `NewThreadSheet.swift` draws one row for each. The desktop already sends threads in recency order, and `phone-view.ts` sends `thread_order` when a change would break that order. So the core can work out recent projects without a protocol change.

The user chose a pop-up menu with recent projects first, over a separate screen with search and over a row of recent project buttons.

## Spike results (2026-12-30)

A prototype of the whole change ran in a clone at e92a3bbf0, in the iOS simulator against the fake desktop. All `pi-remote-core` tests and all `FakeDesktopTests` passed, with the two new tests.

| Question | Result |
| --- | --- |
| Does the core's thread order stay the recency order? | Yes, after a change that adds, removes and reorders threads. An early archive leaves the thread in `mirror.threads`, so the code must skip it with `is_archiving` |
| Can a menu show project icons? | Yes. `Image(uiImage:)` shows in color, and iOS fits the 128 px icon to the menu by itself. No resizing code is needed |
| Do icons load for a menu? | Not by themselves. The old rows loaded them through `ProjectIcon`. Projects without threads show nowhere else, so their icons must be asked for when the sheet opens |
| Can a UI test pick an entry? | Yes, by label. iOS drops the accessibility identifier of a `Toggle` in a menu, but keeps its Selected state. The identifier of the "New project..." button stays |
| Can a UI test see a menu without group titles? | Yes. The titles are texts in the menu's collection view. The test removes two projects through the header menu first. With the check of `recent` broken on purpose, the test fails because "Other projects" shows |

## Decisions

### 1. The core fixes the order when the sheet opens

`Event::OpenNewThread` calls a new `open_new_thread` in `app.rs`. It walks `mirror.threads` in order, skips threads for which `is_archiving` is true and projects that `shown_projects()` lacks, and takes the first 3 different projects as recent. The other shown projects follow in the desktop's order. It stores in `Header`:

- `new_thread_order`: the project ids in that order, or `None` before the first `OpenNewThread`.
- `new_thread_recent`: how many of them are recent.
- `new_thread_project`: the given project when it is listed, otherwise the first of the order. Without threads that is the desktop's first project.

`new_thread_view()` sorts the shown projects by their place in `new_thread_order`. `NewThreadView` gets one new field, `recent: u32`: how many of the first projects are recent, or 0 when 3 projects or fewer are shown now.

`follow_new_thread_projects()` adds each shown project that the order lacks to its end. It runs in `open_new_thread` and after every state snapshot and change, and does nothing before the first `OpenNewThread`. So later projects keep the order in which they came.

Alternative: work out the order in every view. Rejected, because entries would move under the user's finger when a thread runs.

### 2. The core asks for the icons

`follow_new_thread_projects()` returns `load_images_first` with the icon keys of the shown projects, so an icon that comes after the sheet opened loads too. That function already skips icons that are ready, loading or failed.

### 3. The sheet draws a `Menu`

`projectMenu` replaces `projectList`:

- The label is a row of at least `Theme.Touch.target` with `ProjectIcon`, the project's name on one line and the symbol `chevron.up.chevron.down` (new `Theme.Icon.menu`). Its accessibility label is "Project", its value is the project's name and its identifier is `new-thread-project`.
- With `recent` above 0 the entries are in `Section("Recent")` and `Section("Other projects")`, otherwise in one `Section` without a title.
- Each entry is a `Toggle`, which gives the native checkmark, with a `Label` of the name and the icon, or the folder symbol when there is no picture.
- "New project..." is a `Button` with `Theme.Icon.newProject`, inside the check of `newProject.available`. It does what the row does today. Menu entries have the menu's own text color, not the accent color.
- `.menuOrder(.fixed)` keeps Recent on top wherever the menu opens.
- `.disabled(newThread.pending)`: the pending start already holds its project, so the row must not change.

### 4. The fake desktop gets more projects

`fake_desktop.rs` sends the projects Alpha, Beta, Gamma, Delta and Project, in this order. Its present threads stay in Project and stay first. After them come one thread in Beta and one in Gamma. Beta and Delta have an icon; `ImageRequest` is answered with `apps/desktop/resources/icon.png` through `include_bytes!`. `StartThread` is answered with `ok` and a new thread titled "Started in <project id>", which the next snapshot lists first. The answer waits 5 seconds, so a test can see the pending start. `NewProjectOptionsRequest` is answered with one folder, `/projects`, so a test can see that the New project form asked for its locations.

`ProjectCommand` with `ProjectAction::Remove` is answered with `ok`, and the next snapshots leave out that project and its threads. The test for the plain list removes Project and Gamma from their headers, so Alpha, Beta and Delta are left. Each connection starts again with all five projects.

## Risks

- [A menu with many projects is long] → iOS scrolls it, and recent projects are on top. Search was left out by the user's choice.
- [An icon arrives while the menu is open] → the entry may show the folder symbol until the menu opens again.

## Review bar

The checks prove the order, the groups, the default project, the still order and the icon requests in the core, and one real pass through the menu in the simulator: order, checkmark, icons, "New project...", the visible name in the row, the disabled row while the start is pending, and a start in the picked project. A second pass proves the plain list without titles with 3 projects.

They leave out: how the row and the menu look (task 2.5 shows screenshots), a very long menu, long project names, VoiceOver, and an icon that arrives while the menu is open. The still order is checked in the core only, not with an open menu. A finding blocks when it breaks a scenario, shows a wrong or missing project, or starts a thread in a project the row does not show.
