## Context

The desktop Backlog view reads tasks through `BacklogOwner` (`apps/desktop/electron/platform/backlog/backlog-owner.ts`):

- `listRepositories({ counts })`: the primary workspaces, each with `hasBacklog`.
- `getTasks(repositoryId)`: `backlog task list --json` and `backlog config get statuses`, parsed to `BacklogTaskList` (`statuses`, `tasks`). It throws for an unknown repository.
- `getTask(repositoryId, taskId)`: `backlog task view <id> --json`, parsed to `BacklogTaskDetail`.
- `watch(subscriberId, repositoryId | null)`: a recursive `fs.watch` of the repository's backlog folders, debounced 300 ms, that calls `onChanged(subscriberId, repositoryId)`.

The renderer computes the list from the raw tasks (`apps/desktop/src/features/backlog/backlog-view.tsx`):

```ts
searched = hideDone(applyFilters(filterTasks(tasks, query), active, tasks, statuses), statuses, showDone)
groups = groupTasks(searched, grouping, statuses, sort, tasks)
```

All functions are in `backlog-view-model.ts`. The detail (`backlog-detail.tsx`) takes its properties from the list summary and its sections from `getTask`. It reads the task again whenever the list reloads.

A phone project id is the sidebar folder id (`phone-projection.ts`, `projectThreads`). For a primary folder this is the workspace id, which is also the backlog repository id. A thread in a linked worktree has its primary folder as `project_id`. So `ThreadSummary.project_id` names the backlog repository of every thread whose task the user can open.

The phone core is a Crux app. The iOS app holds no logic; it draws the core's view model. The core already renders markdown to `BlockView` (`crates/pi-remote-core/src/markdown.rs`), and iOS draws blocks with `BlocksView` (`apps/ios/Pi/Views/ReplyView.swift`).

## Goals / Non-Goals

**Goals:** the confirmed understanding. A read-only backlog on the phone: a project picker of projects with a backlog, search, the five sorts, the six groupings, every desktop filter (type with epic, priority, label, milestone, ready/blocked) with its chips and "Clear all", the "show done" toggle, a task detail with every section the desktop shows, a thread row's task ID that opens its task, and live refresh of the open list and detail.

**Non-Goals:**

- Creating or editing tasks. No Start thread, New thread or Open thread button.
- Any change to the desktop Backlog view. The file move in decision 2 changes no behaviour.
- The board layout.
- The desktop detail's Threads section.
- Row extras of the desktop list: type, parent, subtask count, criteria count, stage badge and relative time. The detail shows type, parent, subtasks and criteria.
- Task counts in the project picker.
- Remembering the phone's sort, grouping, filters and "show done" across app launches. They last while the app runs, like a desktop window without saved prefs.
- Loading images or drawing Mermaid diagrams in task text. The desktop does neither.

## Decisions

### 1. Where the list logic runs: ported to the Rust core

The desktop sends the raw task list. The phone core sorts, filters and groups it with a Rust port of `backlog-view-model.ts`.

Why, compared with computing the list on the desktop for each query:

- It mirrors the desktop's own split: main serves raw tasks, the client computes the view. The desktop renderer is a client like the phone.
- Search, sort and filter are instant. They need no relay round trip per keystroke, and typing never nears the relay's 50 messages per second limit.
- The desktop holds no per-phone query state, cache or result paging.
- The architecture asks for client logic in the shared Rust core (docs/remote-architecture.md, decision 4).

The cost is a second implementation. A shared fixture guards it (decision 7): a desktop unit test computes the expected lists with the desktop functions, and a Rust test checks that the core gives the same lists.

Two places where the port must match JavaScript, both settled by sending desktop-computed values:

- Manual order. `compareManual` uses `ordinal`, which can be any number. The desktop sends `rank`, the task's index in `sortTasks(tasks, "manual")`. The core's manual comparator compares `rank`. Every sort's tie-breaker is the manual order, so the core uses `rank` there too.
- Dates. `Date.parse` rules are not ported. The desktop sends `created`, the Unix seconds of `Date.parse(createdAt)`, and `updated`, the Unix seconds of `Date.parse(updatedAt ?? createdAt)`. A date that does not parse, is negative or does not fit `u32` is left out. The core treats a missing value as the earliest time.

`localeCompare` is ported as `compare_text` (decision 5). The spike shows it matches Node's `localeCompare` for every ASCII string.

### 2. Protocol version 10

`crates/pi-remote-protocol/src/lib.rs`: `SUPPORTED_VERSIONS` becomes `{ min: 1, max: 10 }`. Add after `ARCHIVE_SINCE_VERSION`:

```rust
/// The first protocol version that has the backlog messages.
pub const BACKLOG_SINCE_VERSION: u16 = 10;
```

`src/envelope.rs`, new types (derives as `ScriptList`; every doc line ends with "Needs protocol version 10." on the type):

```rust
pub struct BacklogProject { pub id: String, pub name: String }

pub enum BacklogProblemKind { CliMissing, CliError, Schema, NotFound } // snake_case

pub struct BacklogProblem { pub kind: BacklogProblemKind, pub message: String }

pub struct BacklogTask {
    pub id: String,
    pub title: String,
    pub status: String,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub priority: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub task_type: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")] pub labels: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub milestone: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")] pub dependencies: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub parent: Option<String>,
    #[serde(default, skip_serializing_if = "is_false")] pub ready: bool,
    pub rank: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub created: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub updated: Option<u32>,
}

pub struct BacklogList {
    pub project: String,
    pub revision: u32,
    pub start: u32,
    pub total: u32,
    #[serde(default, skip_serializing_if = "Vec::is_empty")] pub statuses: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")] pub tasks: Vec<BacklogTask>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub problem: Option<BacklogProblem>,
}

pub struct BacklogCriterion { pub text: String, #[serde(default, skip_serializing_if = "is_false")] pub checked: bool }

pub struct BacklogComment {
    pub body: String,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub author: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub created: Option<String>,
}

pub struct BacklogTaskDetail {
    pub project: String,
    pub task: String,
    // created, updated, description, plan, notes, summary: Option<String>, skipped when None
    // criteria: Vec<BacklogCriterion>, comments: Vec<BacklogComment>, references: Vec<String>, skipped when empty
    // problem: Option<BacklogProblem>, skipped when None
}
```

Field meanings:

- `BacklogTask.priority` is lower case, as the desktop parses it. `ready` is Backlog.md's `isReady`. `rank`, `created` and `updated` are in decision 1.
- `BacklogList` is one page of a project's list. `revision` counts up per read of the list for this phone. `start` is the index of the page's first task. `total` is the number of tasks in the list. Every page with tasks carries `statuses`. A page with `problem` has no tasks, no statuses and `total` 0 (Review fix round 2).
- `BacklogTaskDetail.created` and `updated` are the dates as the CLI prints them. `description`, `plan` (implementation plan), `notes` (implementation notes) and `summary` (final summary) are markdown.

New `Message` variants after `ThreadModelOptions`:

```rust
/// Asks for the projects that have a backlog. Needs protocol version 10.
BacklogProjectsRequest,
/// The projects that have a backlog, in the desktop Backlog picker's order. Needs protocol version 10.
BacklogProjects { #[serde(default, skip_serializing_if = "Vec::is_empty")] projects: Vec<BacklogProject> },
/// Watches one project's backlog; no project stops the watch. Needs protocol version 10.
BacklogWatch { #[serde(default, skip_serializing_if = "Option::is_none")] project: Option<String> },
/// One page of the watched project's task list. Needs protocol version 10.
BacklogList(BacklogList),
/// Asks for the text of one task. Needs protocol version 10.
BacklogTaskRequest { project: String, task: String },
/// The text of one task, or why the desktop cannot read it. Needs protocol version 10.
BacklogTaskDetail(BacklogTaskDetail),
```

A spike showed serde writes the unit variant as `{"type":"backlog_projects_request"}` and reads `{"type":"backlog_watch","content":{}}` as no project. `ThreadAction::Stop` already uses a unit variant in an adjacently tagged enum, so typeshare handles it.

The ten documented JSON strings, in this order:

```json
{"type":"backlog_projects_request"}
{"type":"backlog_projects","content":{"projects":[{"id":"W1","name":"pi-gui"}]}}
{"type":"backlog_projects","content":{}}
{"type":"backlog_watch","content":{"project":"W1"}}
{"type":"backlog_watch","content":{}}
{"type":"backlog_list","content":{"project":"W1","revision":2,"start":0,"total":2,"statuses":["To Do","Done"],"tasks":[{"id":"TASK-1","title":"One","status":"To Do","priority":"high","task_type":"bug","labels":["ios"],"milestone":"v1","dependencies":["TASK-2"],"parent":"TASK-9","ready":true,"rank":1,"created":1765000000,"updated":1765000100},{"id":"TASK-2","title":"Two","status":"Done","rank":0}]}}
{"type":"backlog_list","content":{"project":"W1","revision":3,"start":0,"total":0,"problem":{"kind":"cli_missing","message":"Backlog.md CLI not found."}}}
{"type":"backlog_task_request","content":{"project":"W1","task":"TASK-1"}}
{"type":"backlog_task_detail","content":{"project":"W1","task":"TASK-1","created":"2026-12-09T17:21:04Z","updated":"2026-12-10T10:04:52Z","description":"Do **it**.","criteria":[{"text":"Works","checked":true},{"text":"Tested"}],"plan":"1. Step","notes":"Noted","summary":"Done","comments":[{"body":"Looks good","author":"pi","created":"2026-12-10T10:00:00Z"}],"references":["src/a.ts"]}}
{"type":"backlog_task_detail","content":{"project":"W1","task":"TASK-1","problem":{"kind":"not_found","message":"Task TASK-1 not found."}}}
```

The test `backlog_messages_have_the_documented_json` goes in the new file `crates/pi-remote-protocol/tests/backlog.rs`, with a `round_trip` helper like `tests/thread_model.rs`. Update `tests/versions.rs` to the modified scenario. Add the new type names to the needle list of `tests/generated.rs`. Regenerate with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`. In `README.md`: the supported range 1 to 10 (in both places that say "1 to 9" today), "Version 10 adds ..." with the six message names, one bullet "Backlog (version 10)" that describes the messages as this decision does, and the message names in the list the `readme` test checks.

Compatibility: a version 9 or older phone never sends the new messages. A version 10 phone sends them only on a version 10 session. A version 9 or older desktop never gets them.

### 3. The desktop: `PhoneBacklog`

First move `apps/desktop/src/features/backlog/backlog-view-model.ts` to `apps/desktop/contracts/backlog-view-model.ts` with `git mv`. Change its two imports to `./backlog` and `./stage-title`. Also move `filterChoices`, its `FilterGroup` and `FilterChoice` types, `READINESS_CHOICES`, `toggled` and `FILTER_GROUPS` from `backlog-view.tsx` into that file and export them, unchanged, so the parity test can call `filterChoices`. Point every importer at the new path: `backlog-view.tsx`, `backlog-detail.tsx`, `backlog-prefs.ts`, `tests/unit/backlog-view-model.spec.ts` and `tests/unit/backlog-prefs.spec.ts` (find all with `rg -l backlog-view-model apps/desktop`). Host code may import contracts but not `src/` (`scripts/check-host-boundary.mjs`).

New file `apps/desktop/electron/remote/phone-backlog.ts`:

```ts
export interface PhoneBacklogHost {
  listRepositories(): Promise<readonly BacklogRepository[]>;
  getTasks(repositoryId: string): Promise<BacklogResult<BacklogTaskList>>;
  getTask(repositoryId: string, taskId: string): Promise<BacklogResult<BacklogTaskDetail>>;
  /** Watches one repository's backlog for the phone, replacing the earlier watch; null stops it. */
  watch(repositoryId: string | null, onChanged: () => void): void;
}

export const NO_BACKLOG = "This project has no backlog.";
export const TASK_TOO_LARGE = "The task is too large to show on the phone.";

export function phoneBacklogTasks(tasks: readonly BacklogTaskSummary[]): BacklogTask[];
export function backlogListMessages(project: string, revision: number, list: BacklogTaskList): Message[];
export function backlogDetailMessage(project: string, task: string, detail: BacklogTaskDetail): Message;

export class PhoneBacklog {
  constructor(host: PhoneBacklogHost, send: (message: Message) => void);
  projects(): Promise<void>;
  watch(raw: unknown): void;
  task(raw: unknown): Promise<void>;
  dispose(): void;
}
```

- `phoneBacklogTasks`: the tasks in the list's own order. `rank` is the task's index in `sortTasks(tasks, "manual")` (match by object identity). `task_type` is `type`, `parent` is `parentTaskId`, `ready` is `isReady`. `created` and `updated` follow decision 1. Leave out absent optional fields and empty lists.
- `backlogListMessages`: pages of `backlog_list` in list order. Fill a page while `messageBytes(page) <= MAX_PLAINTEXT_BYTES`; a page holds at least one task, and a task that alone does not fit is cut first (Review fix round 1, R1.3). An empty list gives one page with `total` 0. Every page has the list's `statuses`.
- `backlogDetailMessage`: `backlog_task_detail` with the detail's `createdAt`, `updatedAt`, `description`, `acceptanceCriteria`, `implementationPlan`, `implementationNotes`, `finalSummary`, `comments` and `references`, under the names of decision 2. While the message is over `MAX_PLAINTEXT_BYTES`, cut the longest of the description, plan, notes, summary and comment bodies (by UTF-8 bytes) to half its bytes, at a character start, and append `TRIMMED_SUFFIX` (" [trimmed]", `phone-projection.ts`). When every one of these texts is 64 bytes or shorter and the message is still too big, send the problem `cli_error` `TASK_TOO_LARGE` instead.
- Problems map the desktop kinds `cli-missing`, `cli-error`, `schema` and `not-found` to `cli_missing`, `cli_error`, `schema` and `not_found`. A thrown error becomes `cli_error` with the error's message.
- `projects()`: sends `backlog_projects` with the repositories that have `hasBacklog`, in order, as `{ id, name: cutChars(name, TITLE_MAX_CHARS) }`, as many as fit one message (Review fix round 1, R1.4).
- `watch(raw)`: `raw.project` undefined or null stops: `host.watch(null, () => {})`, and nothing is watched any more. A non-empty string starts a watch of that project and replaces the earlier one. Anything else is ignored. A start runs `listRepositories()`. When the project has no backlog, it sends one `backlog_list` with the next revision, `start` 0, `total` 0 and the problem `not_found` `NO_BACKLOG`, and stops any earlier watch. Else it calls `host.watch(project, () => this.read())` and reads.
- `read()`: one `getTasks` at a time; a change during a read reads once more after it, as `useBacklogTasks` does. A result for a project that is no longer watched, or after `dispose`, is dropped. Each sent result takes the next revision: the pages of `backlogListMessages`, or one `backlog_list` with the problem.
- `task(raw)`: needs a non-empty string `project` and a `task` that matches `BACKLOG_TASK_ID`; else it sends nothing. A project without a backlog gets `backlog_task_detail` with the problem `not_found` `NO_BACKLOG`. Else it calls `getTask` and sends `backlogDetailMessage` or the problem. Only the answer of the newest task request is sent (Review fix round 1, R1.2).
- `dispose()`: stops the watch when one runs, and drops later results.

`phone-view.ts`: `PhoneViewHost` gets `readonly backlog: PhoneBacklogHost`. `PhoneView` builds `new PhoneBacklog(host.backlog, (message) => { if (!this.disposed) host.send(message); })`. `receive` gets the cases `backlog_projects_request` (`projects()`), `backlog_watch` (`watch(message.content)`) and `backlog_task_request` (`task(message.content)`); a rejected promise logs `[phone] backlog failed`. `dispose` calls `this.backlog.dispose()`.

`main.ts`:

- Move `const backlogOwner = new BacklogOwner(...)` above `const bridgeOwner`, so the phone host never reaches it before it exists.
- Add `const PHONE_BACKLOG_SUBSCRIBER = -1;` (webContents ids are positive) and `let phoneBacklogChanged: (() => void) | undefined;`.
- The owner's `onChanged` first checks `if (webContentsId === PHONE_BACKLOG_SUBSCRIBER) { phoneBacklogChanged?.(); return; }`.
- The phone host gets:

```ts
backlog: {
  listRepositories: () => backlogOwner.listRepositories({ counts: false }),
  getTasks: (repositoryId) => backlogOwner.getTasks(repositoryId),
  getTask: (repositoryId, taskId) => backlogOwner.getTask(repositoryId, taskId),
  watch: (repositoryId, onChanged) => {
    phoneBacklogChanged = repositoryId === null ? undefined : onChanged;
    backlogOwner.watch(PHONE_BACKLOG_SUBSCRIBER, repositoryId);
  },
},
```

`apps/desktop/tests/unit/phone-fake-host.ts`: `fakeHost` gets a `backlog` record that the tests set: `repositories: BacklogRepository[]`, `lists: Map<string, BacklogResult<BacklogTaskList> | Error>`, `details: Map<string, BacklogResult<BacklogTaskDetail> | Error>` keyed `<repository>:<task>`, `watches: (string | null)[]` (every `watch` call), and `change()`, which calls the last `onChanged`. A stored `Error` is thrown by the fake. A missing entry answers `{ ok: false, kind: "cli-error", message: "no fake" }`.

The desktop tests go in the new file `apps/desktop/tests/unit/phone-backlog.spec.ts` and drive a `PhoneView` with this fake host.

### 4. The phone core: state and events

New module `crates/pi-remote-core/src/backlog.rs` holds the state and the `impl Model` methods. New module `crates/pi-remote-core/src/backlog_view.rs` holds the port of decision 5.

`Model` gets:

- `backlog: Option<OpenBacklog>`: the open backlog screen.
- `backlog_prefs: BacklogPrefs`: `sort` (default `Manual`), `grouping` (default `Status`), `show_done` (default false), `filters: Filters`, the port of `BacklogFilters` (`epics: bool`, `types`, `priorities`, `labels`, `milestones: Vec<String>`, `readiness: Vec<String>` holding "ready" and "blocked"), default empty (`NO_FILTERS`). They survive closing the screen, not an app restart.
- `backlog_last: Option<String>`: the last shown project.

```rust
pub(crate) struct OpenBacklog {
    pub projects: Option<Vec<BacklogProject>>, // None until the desktop answers
    pub project: Option<String>,
    pub list: Option<BacklogList>,     // the last complete list of `project`; tasks are all pages
    pub incoming: Option<BacklogList>, // pages of a newer revision being collected
    pub query: String,
    pub task: Option<OpenTask>,
}

pub(crate) struct OpenTask {
    pub id: String,                    // as asked; the list's spelling once found
    pub asked: Option<u32>,            // the revision of the last request
    pub text: Option<TaskText>,        // rendered when the answer arrives
    pub problem: Option<String>,
}
```

`TaskText` holds the answer's dates, criteria and references, and each markdown field already rendered with `markdown::render_text` (decision 6). The core renders when the answer arrives, never in `view()`.

- `fn offers_backlog(&self) -> bool`: `self.demo.is_some() || self.peer_version >= Some(BACKLOG_SINCE_VERSION)`. `peer_version` stays when a session ends, so the button does not flicker while offline.

New events in `effects.rs`, after `PickThreadThinking`:

| Event | What the core does |
| --- | --- |
| `OpenBacklog` | When `offers_backlog()` and no backlog is open: opens it with no project and sends `backlog_projects_request`. |
| `OpenBacklogTask { project: String, task: String }` | When `offers_backlog()`: if no backlog is open, opens one and sends `backlog_projects_request`. If its project differs from `project`, shows `project` (as `PickBacklogProject`). Then opens `task` and asks for it when the list allows (below). |
| `PickBacklogProject { project: String }` | Sets the project, clears `list`, `incoming`, `query` and `task`, sets `backlog_last`, and sends `backlog_watch` for it. Picking the shown project again does nothing. |
| `CloseBacklog` | Drops the backlog and, when `offers_backlog()`, sends `backlog_watch` with no project. |
| `CloseBacklogTask` | Drops `task`. |
| `SearchBacklog { query: String }` | Sets `query`. |
| `SortBacklog { sort: BacklogSort }` | Sets the sort. |
| `GroupBacklog { grouping: BacklogGrouping }` | Sets the grouping. |
| `ToggleBacklogDone` | Flips `show_done`. |
| `ToggleBacklogFilter { key: String }` | Finds the choice with that key among the filter choices of the shown list (decision 5). Found: the saved filters become the choice's toggle applied to the active filters, as `toggleChoice` in `backlog-view.tsx` does. Not found: nothing. |
| `ClearBacklogFilters` | The saved filters become empty (`NO_FILTERS`). |

`BacklogSort { Manual, Priority, Updated, Newest, Id }` and `BacklogGrouping { Status, Priority, Milestone, Type, Epic, Ungrouped }` are new unit enums in `view.rs`. `Ungrouped` is the desktop's "none"; a Swift case `none` would clash with `Optional.none`.

The core sends a backlog message only when `offers_backlog()` holds. Every send goes through `transmit` and ignores a closed session (`unwrap_or_else(|_| Command::done())`), as `open_run` does.

Messages:

- `BacklogProjects { projects }`: stored when a backlog is open. With no shown project: show `backlog_last` when it is listed, else the first listed project, as `PickBacklogProject`. With none listed, nothing is shown.
- `BacklogList(page)`: ignored unless a backlog is open and `page.project` is the shown project.
  - `start == 0`: a new `incoming` (replacing an unfinished one), unless the page's revision is not newer than the complete list's.
  - `start > 0`: appended to `incoming` only when the revision matches and `start` equals the tasks collected so far. Else ignored.
  - When `incoming` holds `total` tasks (a problem page has `total` 0), it becomes `list`. Then the open task is checked. The saved filters stay as they are; only the active filters (decision 5) leave out values the list does not offer, as on the desktop.
- Checking the open task: find it in `list` by case-insensitive id. Found: set `id` to the list's spelling and, when `asked` is not the list's revision, set `asked` and send `backlog_task_request { project, task: id }`. Not found: drop `text` and `problem`.
- `BacklogTaskDetail(answer)`: stored only when its project and task (case-insensitive) are the open task. `problem` set: store the problem's message and drop `text`. Else render and store `text` and drop `problem`.

`connection.rs`: right after `cmds.extend(self.rewatch_run())`, add `cmds.extend(self.rewatch_backlog())`. `rewatch_backlog` does nothing unless a backlog is open. On a session below version 10 it drops the backlog, so the sheet closes (Review fix round 1, R1.1); on version 10 or higher it rewatches. Then it sends `backlog_projects_request` when `projects` is `None`, and `backlog_watch` for the shown project when there is one. It clears `asked`, so the next complete list asks for the open task again.

The demo goes through `transmit` like the other demo messages (decision 9).

### 5. The port of the desktop view logic

`backlog_view.rs` ports these functions of `contracts/backlog-view-model.ts`, with the same rules, on `BacklogTask`: `sortTasks`, `filterTasks`, `doneStatus`, `hideDone`, `orderedStatuses`, `titleCase`, `typeChoiceLabels`, `isEpic`, `applyFilters`, `filterOptions`, `activeFilters`, `filterChoices` (keys, groups, labels and active flags; a toggle is a function of the choice), `groupTasks` with `groupByEpic`, `isBlocked`, `idNumbers` and `compareIdNumbers`.

Differences from the TypeScript, all on purpose:

- `compareManual` compares `rank` (decision 1). `time()` reads `created` and `updated`; `None` is the earliest time.
- `localeCompare` is `compare_text`: compare the strings character by character by the index of the lower-case character in the order string below; a character that is not in it ranks after all of them, by its code point. When that does not decide, the shorter string is first. When that does not decide either, at the first differing character the lower-case one is first. Else they are equal. The order string, 69 characters, starting with a space (it is Node's `localeCompare` order of printable ASCII, upper case removed), as a Rust literal:

  ```rust
  const ORDER: &str = " _-,;:!?.'\"()[]{}@*/\\&#%`^+<=>|~$0123456789abcdefghijklmnopqrstuvwxyz";
  ```
- `idNumbers` parses each part's leading ASCII digits as `i64`, and gives 0 when there are none, as `Number.parseInt(part, 10) || 0` does.
- Case-insensitive id compares use `to_lowercase()` on both sides.

The core computes the view as `backlog-view.tsx` does: `options = filterOptions(tasks)`, `active = activeFilters(saved, options)`, the choices are `filterChoices(active, options)`; `searched` and `groups` use the expression in Context, with the shown list's tasks and statuses.

### 6. The view model

`ViewModel` gets `backlog_available: bool` (`offers_backlog()`) and `backlog: Option<BacklogView>`. New types in `view.rs`, with the derives of `RunMenuView`:

```rust
pub struct BacklogView {
    pub projects: Vec<BacklogProjectView>,       // { id, name, selected }
    pub project: Option<String>,
    pub title: String,                           // the shown project's name, else "Backlog"
    pub query: String,
    pub sorts: Vec<BacklogSortChoice>,           // { sort, label, selected }, the desktop's order and labels
    pub groupings: Vec<BacklogGroupingChoice>,   // { grouping, label, selected }
    pub show_done: bool,
    pub filters: Vec<BacklogFilterChoice>,       // { key, group, label, active }: filterChoices, in its order
    pub headers: bool,                           // false for Ungrouped
    pub groups: Vec<BacklogGroupView>,           // { key, label, tasks: Vec<BacklogRowView> }
    pub message: Option<BacklogMessageView>,     // { title, detail: Option<String>, command: Option<String> }
    pub detail: Option<BacklogDetailView>,
}

pub struct BacklogRowView {
    pub id: String, pub title: String, pub status: String, pub done: bool,
    pub priority: Option<String>, pub blocked: bool, pub labels: Vec<String>,
}

pub struct BacklogDetailView {
    pub id: String,
    pub title: String,
    pub notice: Option<String>,        // "<id> was not found in <project name>."
    pub loading: bool,
    pub problem: Option<String>,
    pub status: String,
    pub priority: String,              // titleCase or "None"
    pub task_type: String,             // titleCase or "None"
    pub milestone: String,             // or "None"
    pub labels: Vec<String>,
    pub depends_on: Vec<BacklogLinkView>,  // { id, found, open }
    pub parent: Option<BacklogLinkView>,
    pub subtasks: Vec<BacklogLinkView>,
    pub created: Option<String>,
    pub updated: Option<String>,
    pub description: Vec<BlockView>,
    pub criteria: Vec<BacklogCriterionView>,  // { text, checked }
    pub plan: Vec<BlockView>,
    pub notes: Vec<BlockView>,
    pub summary: Vec<BlockView>,
    pub comments: Vec<BacklogCommentView>,    // { author, created, blocks }
    pub references: Vec<String>,
}
```

- Sort labels: "Manual order", "Priority", "Recently updated", "Newest", "ID". Grouping labels: "Status", "Priority", "Milestone", "Type", "Epic", "No grouping" (`BACKLOG_SORTS` and `BACKLOG_GROUPINGS`).
- `BacklogFilterChoice`: `key` is the desktop key (`type-flag:epic`, `Type:<value>`, `Priority:<value>`, `Label:<value>`, `Milestone:<value>`, `Readiness:ready`, `Readiness:blocked`), `group` is "Type", "Priority", "Label", "Milestone" or "Readiness", `label` is the desktop menu label ("Epic", the `typeChoiceLabels` label, the title-cased priority, the label, the milestone, "Ready", "Blocked").
- `BacklogRowView.done`: the status is the done status. `blocked`: `isBlocked` on the whole list.
- `message`, first match wins:
  1. Projects answered, none listed and no project shown: "No backlog yet", detail "None of your folders has a Backlog.md backlog."
  2. The list has the problem `cli_missing`: "Backlog.md CLI not found", detail "The Backlog view reads tasks through the backlog command. Install it with:", command "npm i -g backlog.md".
  3. The list has another problem: "Could not read the backlog", detail the problem's message.
  4. No complete list: "Loading tasks...".
  5. The list has no tasks: "No tasks yet". No task is left after search and filters: "No tasks match".
- `detail`, when a task is open:
  - No complete list yet: `id` as asked, `loading` true, everything else empty.
  - The task is not in the list: `notice` "<id> was not found in <title>.", everything else empty.
  - Else the properties come from the list task, as `backlog-detail.tsx` shows them. `depends_on` lists `dependencies`, `parent` the parent, and `subtasks` the tasks whose parent is this task (case-insensitive), sorted by `compareIdNumbers`. A link's `found` says the list has that id (case-insensitive); `open` is `found` and its status is not the done status. `loading` is true until a text or a problem is stored. The sections come from `text`.

`markdown.rs` gets `pub fn render_text(text: &str) -> Vec<BlockView>`: `render(text, false)`, except that a local image becomes text as a remote image does today, and a `mermaid` fence becomes a `Code` block. Add a `media: bool` field to `Builder`: `render` passes true, `render_text` false. With false, `finish_image` takes the text path for every image, and `TagEnd::CodeBlock` never emits `Diagram`. A `BlockView::Image` in task text would ask the open thread's desktop for a file, and a `Diagram` would never find its source, because `diagram_source` reads only transcript replies and sections.

Regenerate the core's Swift types the way `crates/pi-remote-core/tests/typegen.rs` says.

### 7. The parity fixture

`crates/pi-remote-core/tests/fixtures/backlog-view.json` has hand-written input and a generated part:

```json
{
  "statuses": ["To Do", "In Progress", "Done"],
  "summaries": [/* BacklogTaskSummary objects, the desktop shape, in list order */],
  "cases": [{ "name": "...", "query": "", "sort": "manual", "grouping": "status", "show_done": false, "filters": ["Label:ios", "Readiness:blocked"] }],
  "generated": {
    "tasks": [/* phoneBacklogTasks(summaries) */],
    "results": [{ "groups": [{ "key": "...", "label": "...", "ids": ["..."] }], "choices": [{ "key": "...", "group": "...", "label": "...", "active": false }], "blocked": ["..."] }]
  }
}
```

`sort` and `grouping` use the desktop ids ("none" for no grouping). `filters` lists choice keys that the user taps in that order, starting from no filters. `results[i]` belongs to `cases[i]`:

```ts
const options = filterOptions(summaries);
let saved = NO_FILTERS;
for (const key of c.filters) {
  const choice = filterChoices(activeFilters(saved, options), options).find((entry) => entry.key === key);
  if (choice) saved = choice.toggle(activeFilters(saved, options));
}
const active = activeFilters(saved, options);
const searched = hideDone(applyFilters(filterTasks(summaries, c.query), active, summaries, statuses), statuses, c.show_done);
const groups = groupTasks(searched, c.grouping, statuses, c.sort, summaries);
// result: groups as { key, label, ids }, filterChoices(active, options) as { key, group, label, active },
// and the ids of every summary for which isBlocked(summary, summaries, statuses) holds
```

The summaries must cover: 12 or more tasks; ids `TASK-2`, `TASK-10`, `TASK-2.1`, `TASK-2.10`, `TASK-2.9`, a `DRAFT-1` and a lower-case `task-3`; equal ordinals, a missing ordinal and a non-integer ordinal (1500.5); priorities high, medium, low, none and "urgent"; types "bug", "Bug", "epic", "feature" and none (so `typeChoiceLabels` gives "Bug (type)" and "Epic (type)"); labels with mixed case, a hyphen and an underscore; milestones in a non-sorted first-seen order, one named "No milestone", and none; a parent that is in the list, one that is not, and a parent id in other case than the epic's id; dependencies on a done task, an open task and a missing task; `isReady` true and false; `createdAt` and `updatedAt` present, missing, equal, unparsable ("soon"), and `updatedAt` missing with `createdAt` present; an extra status "Blocked" that is not in `statuses`.

The cases must cover: each of the five sorts with grouping "none" and `show_done` true; each of the six groupings with sort "manual" and `show_done` true; grouping "epic" with sort "priority"; `show_done` false; the queries "bug", "  TASK-2.  " and "ui"; the filters `["Label:ios"]`, two labels, `["Readiness:ready"]`, `["Readiness:blocked"]`, both readiness keys, `["type-flag:epic"]`, `["Type:bug"]`, `["Type:Bug"]`, the epic flag with a type, `["Priority:high", "Priority:urgent"]`, two milestones, one key of each group together, a key tapped twice (off again), and a key the list does not offer (`"Label:gone"`, which changes nothing); and one case that combines a query, a label, `Readiness:blocked`, `show_done` false, grouping "milestone" and sort "updated".

The desktop test `the phone backlog fixture matches the desktop backlog view model` (new file `apps/desktop/tests/unit/backlog-phone-parity.spec.ts`) computes `generated` and expects it to equal the stored one. With `PI_UPDATE_BACKLOG_FIXTURE=1` it writes `generated` into the file instead (`JSON.stringify(fixture, null, 2) + "\n"`) and passes. So a change to the desktop view logic fails this test until the fixture is regenerated, and then the Rust test fails until the port follows.

The Rust test `backlog_view_matches_the_desktop_fixture` (new file `crates/pi-remote-core/tests/backlog.rs`) runs each case on a fresh shell paired at version 10: `OpenBacklog`; the desktop answers `backlog_projects` with "P1"; it sends `generated.tasks` as one `backlog_list` (revision 1, start 0); then `SearchBacklog`, `SortBacklog`, `GroupBacklog`, `ToggleBacklogDone` when `show_done`, and one `ToggleBacklogFilter` per key of the case, in order. It then checks that `view().backlog` has the case's groups (key, label, row ids), its filter choices (key, group, label, active, in order), and for every row `blocked` equal to whether `blocked` names its id.

### 8. iOS

`ThreadListView.swift`:

- A `ToolbarItem(placement: .topBarLeading)` button with the image `checklist`, the label "Backlog" and the identifier `backlog-open`, when `core.view.backlogAvailable`. It sends `.openBacklog`.
- `.sheet(isPresented:)` bound to `core.view.backlog != nil`; dismissing sends `.closeBacklog`. The sheet holds `BacklogSheet(core: core)`.
- Each `ThreadRowView` gets `openTask`: `{ task in core.send(.openBacklogTask(project: project.id, task: task)) }` when `core.view.backlogAvailable`, else `nil`. The row keeps the phone archive action's `.swipeActions` and `.contextMenu` (from `phone-archive-thread`, now on `jk`) exactly as they are; only the `ThreadRowView(...)` call gains the argument.

`ThreadRowView.swift`, `ThreadRowView` gets `let openTask: ((String) -> Void)?`. The row becomes an `HStack(alignment: .top, spacing: Theme.Space.sm)` of up to three siblings, with the container keeping `.accessibilityElement(children: .contain)` and the identifier `thread-<id>`:

1. The open button: a `.plain` `Button(action: open)` holding the mark, the title (`thread-<id>-title`) and a `Spacer(minLength: Theme.Space.sm)`, with `.frame(maxWidth: .infinity, minHeight: Theme.Touch.target, alignment: .leading)` and `.contentShape(Rectangle())`. With an accessibility type size, it holds the mark and a `VStack` of the title and the stage badge, as today.
2. Without an accessibility type size: the stage badge, outside the open button, as `badge.frame(minHeight: Theme.Touch.target)`. Inside the open button the badge stuck out about 0.5 points past the button's frame, which the overlap probe refuses (spike).
3. When the thread has a backlog task: with `openTask`, a `.plain` `Button` whose label is `Text(verbatim: task)` in `Theme.Font.rowMeta` and `Theme.Palette.accent`, with `.minTouchTarget()`, `.accessibilityLabel(task)` and the identifier `thread-<id>-task`; without `openTask`, the same text in `Theme.Palette.mutedSoft`, as a plain `Text` with that identifier.

The task ID moves from under the title to the row's trailing end. Under the title, a 44-point button would overlap the title, which the layout tests forbid, or make the row twice as tall (decision 10).

New file `BacklogSheet.swift`: a `NavigationStack` with the list screen, and `.navigationDestination(isPresented:)` bound to `backlog.detail != nil` (popping sends `.closeBacklogTask`) showing `BacklogDetailScreen`.

- Navigation title `backlog.title`. A leading "Done" button (`backlog-close`) sends `.closeBacklog`.
- `.searchable(text:placement: .navigationBarDrawer(displayMode: .always), prompt: "Search tasks")` on a local `@State` that starts from `backlog.query`; `.onChange` of the field sends `.searchBacklog(query:)`. When `backlog.query` changes to a value that differs from the field (a project pick clears it), the field takes it.
- A control row above the list: four `Menu`s, each at least 44 points. The prefixes keep a menu item's label unique on screen, so a UI test can pick "Priority" by its label:
  - `backlog-project`: label the title; one button per project, with a checkmark on the selected one, sending `.pickBacklogProject(project:)`.
  - `backlog-sort`: label "Sort: " and the selected sort's label; one button per sort sending `.sortBacklog(sort:)`; a divider; a "Show done tasks" button with a checkmark when on, sending `.toggleBacklogDone`.
  - `backlog-group`: label "Group: " and the selected grouping's label; one button per grouping sending `.groupBacklog(grouping:)`.
  - `backlog-filter`: label "Filter"; one `Section` per choice group, in the order of `filters`, titled by the group ("Type", "Priority", "Label", "Milestone", "Readiness"), with one button per choice (its `label`, a checkmark when active) sending `.toggleBacklogFilter(key:)`.
- Under the control row, when any choice is active: a chip row (a horizontal `ScrollView`) with one button per active choice in `filters` order, text "<group>: <label>", identifier `backlog-chip-<key>`, at least 44 points high, sending `.toggleBacklogFilter(key:)`; then a "Clear all" button (`backlog-chips-clear`) sending `.clearBacklogFilters`.
- With `message`: its title (`backlog-message`), detail and command (monospaced). Else a `List`: per group a `Section`, with a header `Text(verbatim: group.label)` with the identifier `backlog-group-<key>` when `headers`. Each row is a `.plain` button (`backlog-row-<id>`, at least 44 points high) showing the id, the status, the title, the labels and, when blocked, "Blocked". A tap sends `.openBacklogTask(project:task:)` with the shown project.

New file `BacklogDetailScreen.swift`: a `ScrollView` with a `VStack` (not lazy, so every section exists for the UI test):

- `backlog-detail-id`, `backlog-detail-title`, and when set `backlog-detail-notice`, `backlog-detail-problem` and a `ProgressView` `backlog-detail-loading`.
- Properties as label and value rows: `backlog-detail-status`, `backlog-detail-priority`, `backlog-detail-type`, `backlog-detail-milestone`, a label chip per label (`backlog-label-<label>`), and link buttons (`backlog-link-<id>`) for depends on, parent and subtasks. A link is disabled when not found and tinted with `Theme.Palette.warning` when open; a tap sends `.openBacklogTask(project:task:)`. "None" shows for no labels and no dependencies, as the desktop does.
- `backlog-detail-created` and `backlog-detail-updated`: the date parsed with `ISO8601DateFormatter` and shown with `.formatted(date: .abbreviated, time: .shortened)`, or the raw text when it does not parse, or "Never" when absent.
- Sections, each a `VStack` with a heading and an identifier, shown only when non-empty, in this order: `backlog-section-description`, `backlog-section-criteria` (rows `backlog-criterion-<index>` with the image `checkmark.square` or `square`, the text, and `.accessibilityValue("checked")` or `"unchecked"`), `backlog-section-plan`, `backlog-section-notes`, `backlog-section-summary`, `backlog-section-comments` (author, date, blocks) and `backlog-section-references`. Markdown sections use `BlocksView(blocks:)`.

Every string from the core shows with `Text(verbatim:)`.

### 9. The demo

`demo.rs` gets a backlog for the project "demo-pi-gui" (name "pi-gui"); "demo-website" has none. Statuses: "To Do", "In Progress", "Done". The tasks, in this list order:

| id | title | status | priority | type | labels | milestone | dependencies | parent | ready | rank | created | updated |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TASK-15 | Approve the dark mode design | To Do | medium | | ui | v1 | TASK-12 | | false | 1 | 1765000300 | 1765100000 |
| TASK-12 | Add an offline banner | In Progress | high | feature | ios, ui | v1 | TASK-11 | | true | 0 | 1765000200 | 1765200000 |
| TASK-40 | Plan the docs site | To Do | low | | docs | | | | true | 2 | 1765000400 | |
| TASK-40.1 | Write the docs home page | To Do | | | docs | | | TASK-40 | true | 3 | 1765000500 | |
| TASK-11 | Detect the network state | Done | medium | feature | ios | v1 | | | false | 4 | 1765000100 | 1765000150 |

Answers:

- `BacklogProjectsRequest`: `BacklogProjects` with "demo-pi-gui" "pi-gui".
- `BacklogWatch { project: Some("demo-pi-gui") }`: one `BacklogList` page with all five tasks, revision 1. Another project: a problem page, `not_found` "This project has no backlog.". No project: nothing.
- `BacklogTaskRequest` for "demo-pi-gui" "TASK-12": created "2026-12-01T09:00:00Z", updated "2026-12-05T16:30:00Z", description "The phone shows a **banner** when the desktop is offline.\n\n- Show it at the top\n- Hide it when the desktop is back", criteria "The banner shows while offline" (checked) and "The banner hides when online", plan "1. Add the banner view\n2. Wire it to the connection state", notes "The banner reuses the `BannerBar` view.", summary "Offline banner added.", one comment by "pi" at "2026-12-04T12:00:00Z" with the body "Looks good on iPad too.", and the reference "apps/ios/Pi/Views/BannerBar.swift". Another task of the list: its created date and the description "A demo task.". Anything else: a problem, `not_found` "Task <id> not found.".

### 10. Layout rules

`LayoutTests` require every hittable button on the thread list to be at least 44 by 44 points, and no two elements to overlap partly. The row of decision 8 meets both on the thread list (spike). The new sheet and detail screen are not walked by `LayoutTests`.

`testControlsAreBigEnoughToTap` fails on `jk`, on the thread screens: the composer menus `composer-model` and `composer-thinking` are 21.3 points high (they became menus in the archived change `2026-12-23-phone-thread-model-and-header-taps`). The user asked to fix this in this change (decision 11). After it, both `LayoutTests` must pass with no exception.

### 11. The composer menus are 44-point tap targets

`ComposerBar.swift`: in `modelControl` and `thinkingControl`, the `Menu` label becomes `chip(...).minTouchTarget()`. `minTouchTarget()` (`Theme.swift`) wraps the view in `frame(minWidth: 44, minHeight: 44)` and a rectangular content shape. The capsule is drawn by `chip(_:)` inside that frame, so it keeps its size and look; only the tapped frame, which the test measures, grows. The read-only chips (a plain `Text`, used when the core offers no list) are not buttons and stay as they are. The composer's bottom row is already at least 44 points high because of the primary button (`minTouchTarget()`), so a 44-point menu frame does not make the row taller.

Spike (ran 2026-12-24, a new throwaway copy of `HEAD` in `/tmp/spike-ios` with this fix and the thread row of decision 8, its own iOS 27.0 simulator): `testControlsAreBigEnoughToTap` passed (70.1 s), with no exception, on every screen it walks. `testScreensDoNotOverlapOrClip` passed (33.2 s), and `testComposerPicksModelAndThinking` passed (37.2 s), so the menus still open and pick. Without the fix, the same test fails on `HEAD` for exactly these two menus (decision 10).

I chose to grow the hit area, as the user preferred; drawing a bigger chip was not needed.

## Spikes and checks

- `localeCompare` (ran, 2026-12-23, Node 26.4.0, `/tmp/spike-backlog`): I sorted all printable ASCII characters with `localeCompare`. The order is the string of decision 5. A rule that compares by that order case-insensitively, then by length, then lower case first, gave the same sign as `localeCompare` for 200,000 random pairs of 1 to 5 characters from `abAB09_-. /:xyZ`: 0 mismatches. A naive rule (lower-case code units) mismatched on `a-b` / `a_b`, `_x` / `9lives` and accented letters. On the 419 distinct labels, types, milestones and ids of this repository's backlog, both rules matched `localeCompare` everywhere. Non-ASCII letters still sort by code point after ASCII; that is an accepted risk.
- Backlog size (ran, 2026-12-23, this repository, Backlog.md 1.57.4): `backlog task list --json` lists 300 tasks in 0.5 s. The phone fields of decision 2 take 103,713 bytes as compact JSON, 346 bytes per task, so the list needs pages (the limit is 65,519 bytes). The largest `task view --json` is 20,083 bytes (TASK-364, implementation notes 14,996 bytes), so trimming is rare. The longest title has 143 characters.
- Ordinals (read): ordinals in this repository are integers, but `compareManual` accepts any number. Sending `rank` avoids a float in the envelope, whose types derive `Eq`, and typeshare rejects 64-bit integers, so dates go as `u32` seconds.
- Serde (ran, 2026-12-23, `/tmp/spike-serde`): an adjacently tagged unit variant writes `{"type":"backlog_projects_request"}`, and `{"type":"backlog_watch","content":{}}` reads as `BacklogWatch { project: None }`.
- Version 10 (read, 2026-12-24, after merging `origin/jk`): `jk` has `max: 9`. Version 8 is `START_RETRY_SINCE_VERSION` (a desktop answers a repeated `start_thread` id with the first answer; no new message). Version 9 is `ARCHIVE_SINCE_VERSION` (the `archive` thread action of the still open change `phone-archive-thread`). Neither adds a `Message` variant, so the backlog variants still go after `ThreadModelOptions`. `phone-archive-thread` also modifies the requirement "Peers agree on a protocol version in the handshake" (range 1 to 9); this change's copy of it continues from that text. If `jk` has moved past 9 again, this change moves up again (tasks.md, 0.1).
- Host boundary (read): `scripts/check-host-boundary.mjs` refuses imports from `apps/desktop/src` in electron code and says to move shared values to contracts. Hence the move in decision 3.
- Thread row (spike, see "Thread row spike" below): the trailing task button does not open the thread, and the row passes both layout checks on the thread list once the badge sits outside the open button.
- Header buttons (from the archived change `2026-12-23-phone-thread-model-and-header-taps`): sibling buttons with `.buttonStyle(.plain)` in one `List` row each fire only their own action.

### Thread row spike

Ran on 2026-12-23 and 2026-12-24 in a throwaway copy (`git archive HEAD` into `/tmp/spike-ios`), on its own iOS 27.0 simulator, with the row of decision 8, a no-op task button action, and a UI test `SpikeTests.testTaskTapDoesNotOpenThread`. Commands: `node apps/ios/scripts/ios.mjs test [--no-build] --only PiUITests/<Class>/<test>` from `/tmp/spike-ios`.

- The machine was overloaded (27 booted simulators of other worktrees, load average up to 900). One run hung in `simctl bootstatus` for 15 minutes; with the device already booted, the next runs went through. I touched only my own simulator.
- First row (badge inside the open button):
  - `testTaskTapDoesNotOpenThread` passed (52.7 s). It finds `app.buttons["thread-demo-1-task"]` (label "TASK-12", hittable) and taps it. After 3 seconds, `app.navigationBars.buttons["BackButton"]` does not exist and `app.staticTexts["thread-demo-2-title"]` does, so the thread list still shows. A tap on `thread-demo-1-title` then shows the Back button within 10 seconds.
  - `testScreensDoNotOverlapOrClip` failed on `thread-list`: every row with a stage badge reported an overlap, for example `"Add an offline banner, Build" (32.0, 231.7, 295.0, 44.0) and "Build" (286.8, 243.2, 40.7, 14.3)`. The badge ends 0.5 points past the open button.
- Final row (decision 8: the badge as a sibling between the open button and the task button):
  - `testScreensDoNotOverlapOrClip` passed (41.1 s), on pairing, the thread list and both thread screens.
  - `testTaskTapDoesNotOpenThread` passed (19.7 s).
  - `testControlsAreBigEnoughToTap` reported no thread-list control. It failed only on `thread-running` and `thread-card`, for `composer-model` (160 x 21.3) and `composer-thinking` (59.7 x 21.3). Baseline: the same test on the unchanged `HEAD` row (`b9681ca4f`) fails with exactly the same two chips and sizes on the same two screens, so that failure is already on `jk` and not caused by this change.
- Again on 2026-12-24 on `HEAD` `c298aa7a8` (with `jk` merged, so with the phone archive action's swipe and context menu), with this row and the composer fix of decision 11: `testThreadRowsArchiveBySwipeAndLongPress` passed (47.6 s), `testControlsAreBigEnoughToTap` passed (40.2 s) and `testScreensDoNotOverlapOrClip` passed (41.9 s). `ThreadRowView.swift` itself is unchanged on `jk` since the first spike.
- Non-existence checks through `app.element(...)` (`descendants(matching: .any)`) time out on the thread list while the demo's spinners animate (first attempt: "Timed out while evaluating UI query"). The UI tests use typed queries, as task 5.1 says.

## Size

The change has 13 scenarios: 12 for the backlog viewer and 1 for the composer menus, which the user asked to fix here. I keep one change. The protocol, desktop, core and iOS parts deliver one feature and are not usable alone: the screens need the core, the core needs the protocol and the desktop answers. The composer fix is two modifiers and one existing test.

## Review bar

The checks prove:

- The protocol JSON of the new messages and the version numbers.
- The desktop: the projects answer, the list pages and their fields, a new revision after a change, the stop and dispose of the watch, every problem path, and the task text with its trimming.
- The core: the same groups, filter choices (with the active ones) and blocked marks as the desktop functions for every fixture case, with filters set by taps of their keys; the watch, page collection and revisions; the default and last project; rewatching after a reconnect; nothing below version 10; the task request after the list, its refresh on each revision, the not-found notice, ignored answers, the detail properties and links, and markdown without images or diagrams.
- iOS: the composer model and thinking menus are at least 44 by 44 points; each control of the list reaches the core and changes the rows in the demo; the thread row's task ID opens the detail without opening the thread; every detail section shows; a link opens the linked task.

They leave out (accepted risk):

- A real phone-to-desktop run over the relay, a real `fs.watch` change and the `main.ts` wiring. The desktop test drives `PhoneView` with a fake host; the owner's watch is the one the desktop view uses.
- Live refresh on the iOS screen. The core test proves the refresh; the screen only draws the view model.
- `localeCompare` for non-ASCII text, and dates that `Date.parse` reads as local time.
- Layout, look and date formatting of the new screens.
- Saved filters across a project switch: the fixture proves that a key the list does not offer changes nothing, not a switch with saved filters.
- "Clear all" is proven only by the iOS UI test.
- The demo's answers for tasks other than TASK-12 and TASK-11.

## Review fix round 1

The reviewer's four blocking findings on PR #242, all accepted under rule 1 (each reproduced with the reviewer's scripts on the branch). The plans are in tasks.md, `## Review fix round 1`.

- R1.1, a downgrade leaves the backlog open: on a new session below version 10, `rewatch_backlog` drops the open backlog. `send_backlog` sends nothing while `offers_backlog()` is false, as decision 4 already required. Scenario "The backlog watches the shown project and shows only complete lists" now reconnects to version 9 with the backlog still open; its old steps closed the backlog before the check, so they missed this.
- R1.2, a slow task read can overwrite a newer one: the desktop sends only the answer of its newest task request. The core needs no change: the channel keeps order, and the desktop never sends an answer of an older request after a newer one.
- R1.3, a task too large for a page: before paging, a task whose one-task page is too large is cut, with the same halving rule as the detail text. If it still does not fit, the list is one problem page.
- R1.4, the projects reply is unbounded: the reply holds the projects, in order, as many as fit one message, as `projectThreads` does for the thread list.

## Review fix round 2

Finding 3 stayed open, and I accept it under rule 1: a task cut against a `start: 0` page can still overflow a later page, and the problem pages copy unbounded statuses. The fix (tasks.md, R2.1) is one sizing rule, so no input can overflow:

- Bound every header field first: the echoed project and task ids (at most 256 bytes, else the request gets no answer), the statuses (at most 8192 bytes of JSON, else the list is a problem page) and every problem message (cut to 8192 bytes). A problem page carries no statuses and no tasks.
- Cut each task against the largest header any page of the list can have, `start = total`.
- Fill pages by their exact size, with no exemption for the first task.

The contract does not change. Scenarios "A watched backlog reaches the phone in pages ..." and "A backlog the desktop cannot read reaches the phone as a problem" keep their text and checks; the new behaviour is covered by regression tests. Decision 2 now says a problem page carries no statuses.

