## Context

The desktop app and the phone app show the old name "pi-gui" in 79 places. A spike guard (see Spikes) listed every one of them. The phone shows text from four sources: Swift views, the `Info.plist` usage text, the view model that the Rust core `crates/pi-remote-core` builds, and the push the relay `apps/relay` sends. Some driver messages in `packages/pi-sdk-driver/src` and two strings in `apps/desktop/contracts` also reach the desktop UI. The user approved the Rust core, the driver strings and the relay push title as part of this change.

The user chose neutral wording, no new name. The packaged app name stays "pi-gui" until TASK-102. So `app.getName()` still returns "pi-gui" at run time. That is intended: titles that read it follow the rename on their own.

## Goals / Non-Goals

**Goals:**

- No user-visible string in the scanned sources contains "pi-gui".
- A guard script fails when someone adds one.

**Non-Goals:**

- The packaged app name, menu bar, Dock, appId, user data folder (TASK-102).
- Code names, package names, storage keys, IPC and message types, custom types, built-in extension `name` values, temp folder prefixes, console logs, lag reports.
- Text only the model reads: tool descriptions, prompt snippets, prompts, tool results.
- Requirement headers, scenario names and test names in specs and tests. They are not UI text, and renaming them would change `Verified by` commands for no gain.

## Decisions

### Decision 1: Wording table

Replace each string exactly as written. Keep the rest of each string as it is.

Renderer (`apps/desktop/src`):

| File | Old | New |
| --- | --- | --- |
| `app/desktop-recovery.tsx` `BRIDGE_FAILED_COPY.body` | `Quit pi-gui and reopen it.` | `Quit the app and reopen it.` |
| `app/desktop-recovery.tsx` eyebrow | `<div className="loading-card__eyebrow">pi-gui</div>` | remove the element |
| `styles/base.css` | `.loading-card__eyebrow` selectors | remove the selector from the shared rule and remove its own rule |
| `app/desktop-recovery.tsx` relaunch button | `Relaunch pi-gui` | `Relaunch` |
| `features/conversation/schema-skew-notice.tsx` | `Update pi-gui (or open it with the pi CLI) to see everything.` | `Update the app (or open it with the pi CLI) to see everything.` |
| `features/extensions/extension-display.ts` `PI_GUI_TOOLS_LABEL` | `pi-gui tools` | `Built-in tools` |
| `features/extensions/extension-display.ts` `PI_GUI_SKILLS_LABEL` | `pi-gui skills` | `Built-in skills` |
| `features/scheduled-tasks/scheduled-tasks-view.tsx` | `while pi-gui is open` | `while the app is open` |
| `features/threads/hooks/use-workspace-menu.tsx` | `` `Remove ${workspace.name} from pi-gui? ...` `` | `` `Remove ${workspace.name} from the sidebar? This will not delete any files.` `` |

Desktop contracts (`apps/desktop/contracts`):

| File | Old | New |
| --- | --- | --- |
| `thread-message.ts` sender label | `"From pi-gui"` | `"From the app"` |
| `scheduled-tasks.ts` `SCHEDULED_TASK_INTERVIEW_PROMPT` | `explain how scheduled tasks work in pi-gui.` | `explain how scheduled tasks work in this app.` |

The interview prompt is sent as the user's own message, so the user sees it in the transcript.

The constant names `PI_GUI_TOOLS_LABEL` and `PI_GUI_SKILLS_LABEL` stay. They are code names.

English catalog (`src/i18n/messages/en.ts`):

| Key | New text |
| --- | --- |
| `pup.notice.missing` | `The app takes the Datadog dd-* skills from pup, Datadog's command line tool, each time it starts. pup is not installed.` |
| `pup.notice.install` | `Install or update pup, then restart the app:` |
| `mcp.bundled.title` | `Ships with the app. An mcp.json server of the same name replaces it.` |
| `settings.appearance.language.description` | `Follow the system language, or pick the language the app shows.` |
| `settings.appearance.preset.default` | `The default palette.` |
| `settings.notifications.groupSystem.description` | `macOS decides whether the app can show desktop notifications at all.` |
| `settings.notifications.access.descriptionGranted` | `macOS will allow the app to show desktop notifications for background thread updates.` |
| `settings.notifications.access.descriptionDenied` | `macOS notifications are turned off for this app. Enable them in System Settings to receive failure and approval alerts.` |
| `settings.notifications.access.descriptionDefault` | `The app has not asked macOS for desktop notification access yet.` |
| `settings.notifications.access.descriptionChecking` | `Checking whether macOS notifications are available for this app.` |
| `settings.notifications.turnOn.descriptionAsk` | `The app asks macOS when active work first moves into the background. You can also ask now.` |
| `settings.notifications.turnOn.descriptionOpen` | `macOS notifications are already turned off for this app. Open System Settings to enable them again.` |

Chinese catalog (`src/i18n/messages/zh-CN.ts`), same keys: replace `pi-gui` and the one space after it, if any, with `本应用`. One exception: `settings.appearance.preset.default` becomes `默认配色。`. Example: `pi-gui 尚未向 macOS 申请桌面通知权限。` becomes `本应用尚未向 macOS 申请桌面通知权限。`.

Electron main (`apps/desktop/electron`):

| File | Old | New |
| --- | --- | --- |
| `main.ts` six `title: "pi-gui"` (message box and prompt window) | `"pi-gui"` | `app.getName()` (implementation choice; see Review bar) |
| `main.ts` MCP sign-in reasons | `pi-gui opens only https links, ...` / `pi-gui could not open your browser.` | `The app opens only https links, or http links on this computer.` / `The app could not open your browser.` |
| `platform/update-checker.ts` notification title | `"pi-gui Release Available"` | `` `${app.getName()} Release Available` `` |
| `platform/update-checker.ts` | `No stable pi-gui release has been published yet.` | `No stable release has been published yet.` |
| `application/app-store.ts` | `pi-gui does not run this MCP server through its hub` | `The app does not run this MCP server through its hub` |
| `application/app-store.ts` | `they pick up the pi-gui tools change when reopened.` | `they pick up the built-in tools change when reopened.` |
| `application/app-store.ts` | `` `pi-gui ships no MCP server named "${name}"` `` | `` `The app ships no MCP server named "${name}"` `` |
| `application/app-store.ts` | `Observed working in pi-gui.` | `Observed working in the app.` |
| `application/app-store.ts` and `packages/pi-sdk-driver/src/unsupported-host-ui.ts` | `is not supported in pi-gui yet.` | `is not supported in the app yet.` |
| `conversation/cut-off-questions.ts` | `pi-gui stopped while this thread waited ...` | `The app stopped while this thread waited ...` |
| `extensions/lifecycle-builtin.ts` description | `Task lifecycle for pi-gui: roles and ...` | `Task lifecycle: roles and models, stages, gates, an edit guard and the backlog.` |
| `runtime/runtime-builtins.ts` descriptions | `... message other pi-gui threads` / `... update local pi-gui scheduled tasks` | `Lets pi start, read and message other threads` / `Lets pi create and update local scheduled tasks` |
| `ipc/request-validation.ts` | `pi-gui does not support this button's action` | `The app does not support this button's action` |
| `mcp/mcp-status-owner.ts` | `pi-gui ships no MCP servers` | `The app ships no MCP servers` |
| `platform/backlog/backlog-cli.ts` | `Update pi-gui or install a matching backlog.md.` | `Update the app or install a matching backlog.md.` |
| `platform/worktrees/worktree-manager.ts` (twice) | `Only worktrees created by pi-gui can be removed here.` | `Only worktrees created by this app can be removed here.` |
| `project-runs/script-run-owner.ts`, `runtime/runtime-families.ts` | `pi-gui is quitting` | `The app is quitting` |
| `windows/renderer-crash-recovery.ts` `CRASH_PAGE_TEXT` | `pi-gui's window crashed several times in a row.` | `The app window crashed several times in a row.` |
| `windows/window-owner.ts` | `IPC sender is not an active pi-gui window` | `IPC sender is not an active app window` |
| `workflows/app-store-workflows.ts` | `pi-gui stopped while starting this lead.` | `The app stopped while starting this lead.` |

Packages (`packages/pi-sdk-driver/src`):

| File | Old | New |
| --- | --- | --- |
| `custom-provider-store.ts` | `is not managed by pi-gui.` | `is not managed by this app.` |
| `mcp-attention.ts` | `pi-gui could not ask the user about this MCP server.` | `The app could not ask the user about this MCP server.` |
| `process/runtime-client.ts` | `but pi-gui expects version` | `but the app expects version` |
| `session-supervisor.ts` | `Theme switching not supported in pi-gui host UI` | `Theme switching not supported in the app host UI` |
| `unsupported-host-ui.ts` line 38 | `is not supported in pi-gui. Use pi` | `is not supported in the app. Use pi` |

Phone:

| File | Old | New |
| --- | --- | --- |
| `apps/ios/Pi/Views/PairView.swift` `.invalidCode` | `This is not a pi-gui pairing code.` | `This is not a pairing code from the desktop app.` |
| `apps/ios/Pi/Views/PairView.swift` `.refused` | `Make a new code in pi-gui Settings.` | `Make a new code in the desktop app's Settings.` |
| `apps/ios/Pi/Info.plist` and `apps/ios/project.yml` `NSCameraUsageDescription` | `the pairing code that pi-gui shows on your Mac` | `the pairing code that the desktop app shows on your Mac` |
| `crates/pi-remote-core/src/view.rs` | `Pair with the code from pi-gui Settings on your Mac.` | `Pair with the code from the desktop app's Settings on your Mac.` |
| `crates/pi-remote-core/src/view.rs` | `If pi-gui asks, allow this phone.` | `If the desktop app asks, allow this phone.` |
| `crates/pi-remote-core/src/view.rs` | `Update pi-gui on your Mac.` | `Update the desktop app on your Mac.` |
| `crates/pi-remote-core/src/app.rs` `NEW_THREAD_ATTACH_UNSUPPORTED` | `Update pi-gui on the desktop, or` | `Update the desktop app, or` |
| `crates/pi-remote-core/src/header.rs` | `Remove {name} from pi-gui? This will not delete any files.` | `Remove {name} from the desktop app? This will not delete any files.` |
| `apps/relay/src/push.ts` | `export const PUSH_TITLE = "pi-gui";` and `alert: { title: PUSH_TITLE, body: PUSH_BODY }` | remove `PUSH_TITLE`; the alert is `alert: { body: PUSH_BODY }` |

The push gets no title, not a neutral one. iOS already shows the app's display name ("Pi") above every notification. A title would repeat it, and it would need a second rename later. A sealed notice still sets its own title in the notification extension (`NoticeOpener.prepare` sets `copy.title`). An alert with only `body` is a valid APNs payload.

Fixtures that copy the payload change with it:

- `apps/relay/test/push.test.mjs`: `bodyFor`, `sealedBodyFor` and the body at line 324 drop `title: "pi-gui"`.
- `apps/desktop/tests/production/ios-app.spec.ts` line 371: the `simctl push` payload drops `title: "pi-gui"`.
- `apps/ios/PiUITests/NoticeOpenerTests.swift`: remove the line `content.title = "pi-gui"` in `generic`, and change `XCTAssertEqual(result.title, "pi-gui", item.name)` to `XCTAssertEqual(result.title, "", item.name)`.
- `apps/ios/PiUITests/PushRoutingTests.swift` line 54: `["alert": ["title": "pi-gui"]]` becomes `["alert": ["body": "A thread needs your attention."]]`.

### Decision 2: Gray-area calls

In scope, because a user can see them:

- Built-in extension descriptions in `runtime-builtins.ts` and `lifecycle-builtin.ts`. The Customize page shows `description` (`extensions-view.tsx` line 129).
- Thrown errors and returned error text. They reach toasts, dialogs, the Customize page or the phone. The rewording is cheap. So all of them change, also the ones that are hard to reach (`window-owner.ts`, `mcp-status-owner.ts`). This keeps the guard free of a "thrown error" exception.
- The cut-off questions notice. The transcript shows it as an app message (`appSender`).
- `mcp-attention.ts`. It is a tool result, but it sits in a scanned package, and rewording it is harmless.

Out of scope:

- `serviceName` of utility processes ("pi-gui MCP hub", "pi-gui remote bridge"). They show only in Activity Monitor, next to the packaged app name. Test helpers find the process by this name (`tests/helpers/remote-bridge.ts`).
- `PI_GUI_LEASE_SURFACE = "pi-gui"` in `session-lease.ts`. It is a value written to a lease file.
- `appSender: { kind: "pi-gui" }`, `source: "pi-gui"` in `bundled-mcp.ts`. They are data values.
- Text the model reads: `scheduled-task-runtime.ts`, `orchestration-runtime.ts`, `workflow-runtime.ts`, `workflow-agent-prompt.ts`, `project-bootstrap-prompt.ts`.
- Lag reports: `diagnostics/lag-report.ts`, `diagnostics/lag-compare.ts`.
- `NoticeOpener.swift` HKDF info `"pi-gui-notice-v1"`. It is a crypto constant.
- `thread-pause.spec.ts` builds a fake `Error("pi-gui is quitting")` and checks that it passes through. It is a fixture and stays.

### Decision 3: The guard script

Create `scripts/check-ui-app-name.mjs`. Follow `scripts/check-renderer-boundary.mjs`: export `checkUiAppName(root)` that returns `{ failures: string[], checkedFiles: number }`, and run it when the file is the main module. On failure, print the failures to stderr and set `process.exitCode = 1`.

Scanned files. Skip files whose name contains `.test.` or `.spec.`. A missing folder is skipped.

1. TypeScript: `apps/desktop/src`, `apps/desktop/electron`, `apps/desktop/contracts`, `apps/relay/src`, and `packages/<each>/src`; extensions `.ts`, `.tsx`, `.mts`.
2. Swift: `apps/ios/Pi`, `apps/ios/PiNotifications`; extension `.swift`.
3. Rust: `crates/pi-remote-core/src`; extension `.rs`.
4. Whole files: `apps/ios/Pi/Info.plist`, `apps/ios/project.yml`.

Name rule. Match `pi-gui` exactly (lower case). An occurrence is a name token, and is allowed, when the character before it is `@`, `/` or `.`, or when the two characters after it are one of `:`, `.`, `-`, `/`, `_` followed by a letter or a digit, or when the one character after it is `-`, `/` or `_` and ends the text. A string fails when it has at least one occurrence that is not a name token. Examples: `pi-gui:locale`, `pi-gui-lifecycle`, `pi-gui-` (the flag prefix in `contracts/extension-flags.ts`), `@pi-gui/x`, `refs/pi-gui/`, `.pi-gui` pass. `restart pi-gui:` and `pi-gui's window` fail.

TypeScript texts. Parse each file with `ts.createSourceFile(..., true)` and visit every node. Check the text of `StringLiteral`, `NoSubstitutionTemplateLiteral`, `TemplateHead`, `TemplateMiddle`, `TemplateTail` and `JsxText` nodes. Do not visit a `CallExpression` whose callee is `console.<name>`. Skip a text node when:

- its text is exactly `pi-gui` and its parent is a `LiteralTypeNode`, or a `BinaryExpression` with `===` or `!==`, or a `PropertyAssignment` named `kind` or `source`, or a `VariableDeclaration` named `PI_GUI_LEASE_SURFACE`;
- its parent is a `PropertyAssignment` named `serviceName`.

Skip these files in full (model-only or diagnostic report text):

- `apps/desktop/electron/scheduled-tasks/scheduled-task-runtime.ts`
- `apps/desktop/electron/orchestration/orchestration-runtime.ts`
- `apps/desktop/electron/workflows/workflow-runtime.ts`
- `apps/desktop/electron/workflows/workflow-agent-prompt.ts`
- `apps/desktop/electron/extensions/project-bootstrap-prompt.ts`
- `apps/desktop/electron/diagnostics/lag-report.ts`
- `apps/desktop/electron/diagnostics/lag-compare.ts`

Swift and Rust texts. Check each line whose first non-space characters are not `//`. Check every `"..."` literal on it with the regex `/"((?:[^"\\]|\\.)*)"/g`. Whole files: check each line as one text.

Failure format: `<path relative to root, with />:<line>: <text, first 100 characters>`. The line is the line where the node starts.

Wiring: append `&& node scripts/check-ui-app-name.mjs` to `check:architecture` in the root `package.json`. Add `scripts/check-ui-app-name.test.mjs` to `test:guards`. Add one sentence to item 3 of `docs/ci-baseline.md` that names `scripts/check-ui-app-name.mjs` and says it rejects "pi-gui" in user-visible text.

Alternative considered: a plain `rg` over the folders with an exclude list. It cannot tell a console call or a type from a dialog string, so the allowlist would be long and line based. The AST walk keeps the allowlist small.

### Decision 4: Guard tests

Create `scripts/check-ui-app-name.test.mjs` with `node:test`. Build each fixture repository in `mkdtempSync(path.join(os.tmpdir(), "ui-app-name-"))`, like the `fixture` helper in `scripts/check-renderer-boundary.test.mjs`.

- One test named exactly `rejects the app name in every user-visible source kind`. It loops over 12 cases, one fixture repository each, with one file and one bad string: `apps/desktop/src/i18n/messages/en.ts` with `"Install or update pup, then restart pi-gui:"`, `apps/desktop/src/i18n/messages/zh-CN.ts` with `"pi-gui 的窗口"`, a renderer `.tsx` with the JSX text `pi-gui's window`, `apps/desktop/contracts/x.ts`, `apps/desktop/electron/main.ts` with `title: "pi-gui"`, a template literal in `apps/desktop/electron/x.ts`, a thrown error in `packages/pi-sdk-driver/src/x.ts`, `apps/relay/src/push.ts`, `apps/ios/Pi/X.swift`, `crates/pi-remote-core/src/x.rs`, `apps/ios/Pi/Info.plist` and `apps/ios/project.yml`. For each, assert `failures.length === 1` and that the failure starts with `<file>:<line>:`, with the case name in the assertion message.
- One test named exactly `accepts names that users do not see`. Its fixture holds every allowlisted form from the spec scenario in the matching file kinds. Assert `failures` is empty and `checkedFiles` equals the number of fixture files.
- One test named exactly `is wired into the baseline checks`. It reads the real root `package.json` and `docs/ci-baseline.md`. It asserts that `scripts["check:architecture"]` contains `node scripts/check-ui-app-name.mjs`, that `scripts["test:guards"]` contains `scripts/check-ui-app-name.test.mjs`, and that `docs/ci-baseline.md` contains `scripts/check-ui-app-name.mjs`.

The scenarios run each test with `plugins/lifecycle/bin/check.mjs`, which fails when the named test does not exist. So the test names must match exactly.

### Decision 5: Deploy the relay

The hosted relay must send the new payload. The relay spec's scenario "the deployed run records a live smoke run of the current bundle in production mode" (`apps/relay/test/deploy.test.mjs`) fails once `push.ts` changes, until the deploy is recorded. Follow the rollout of the archived change `2026-12-21-phone-push-notifications` (tasks 6.3 to 6.5) and the `## Deployed run` entries in `apps/relay/README.md`:

1. Build the bundle with `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle`, and note the SHA-256 of `worker.js`.
2. Upload it as a script update through the Cloudflare MCP tools, with the one `ROOM` binding, no vars, no migration and `keep_bindings: ["secret_text"]`. Never run `wrangler login` or `wrangler deploy`.
3. Read back: the secrets `APNS_ENVIRONMENT`, `APNS_KEY` and `APNS_KEY_ID` and `ROOM` are the bindings, `workers.dev` and preview URLs are off, and the custom domain `pi-relay.kirsteins.me` was not touched.
4. Run `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20 --push`. It must print `push reached APNs` and end with `RELAY_SMOKE_OK`.
5. Add a dated `Update, <date>:` entry at the end of `## Deployed run` in `apps/relay/README.md`, in the style of the 2026-12-24 entry: what changed (the push has no title), the SHA-256, the upload facts of step 2 and 3, and the smoke command and its output in two code blocks.

The scenario "The hosted relay runs the current bundle" in `specs/ui-app-name/spec.md` checks the recorded deploy. The upload touches a shared service, so the implementer does it only after every scenario passes, and the lead confirms with the user first if the user has not approved it in this task. The user asked for the deploy in this task.

### Decision 6: Existing specs that quote the old wording

These main specs quote text that this change rewords, so the change has MODIFIED deltas for them. Each keeps its requirement header, scenario names and `Verified by` commands. Only the quoted text changes:

- `renderer-crash-recovery`: the crash page text.
- `bundled-lifecycle`: the "Built-in tools" and "Built-in skills" groups.
- `thread-message-rows` and `user-questions`: the sender "From the app".
- `remote-client-core`: the banner table, the remove confirmation and the update-needed detail.
- `ios-app`: the pairing error, the `simctl push` payload and the notification extension's generic content.
- `epic-workflow`: "The app stopped while starting this lead".
- `relay`: the push bodies with no title.

Their tests change with the wording (Decision 1 and task 4.1). The Rust attachment error in `new_thread.rs` is quoted in no spec; its test only changes text.

## Size

The change has 29 scenarios. Only 6 are new (`ui-app-name`). The other 23 are existing scenarios that MODIFIED requirements must carry in full. Each of them changes only a quoted text, and keeps its name and its `Verified by` command. Of those 23, 16 quote text that this change rewords. The others are carried along unchanged.

Keep one change. The guard passes only when every string is gone, so slices would either merge a failing guard or need a temporary allowlist that a later slice removes. The work is one mechanical rewording plus one script. Slicing it would add coordination without a usable step in between.

## Spikes

- Spike guard at `/tmp/spike-guard-47321/guard.mjs` with exactly the rules of Decision 3, run on this worktree. It reported 79 failures, exactly the strings in Decision 1. Earlier, looser runs showed `thread-message.ts` (`kind: "pi-gui"` in a type and a `===`), the two `serviceName` values and the `"pi-gui-"` flag prefix; those led to the type, comparison, `serviceName` and end-of-text rules. It reported nothing in identifier tokens, console calls, the model-only files, `NoticeOpener.swift` or test files.
- `node plugins/lifecycle/bin/check.mjs apps/relay/test/push.test.mjs "a desktop push reaches apns as a signed request with generic text and nothing is stored or logged"` passed in 5 s here.
- `apps/relay/test/deploy.test.mjs` compares the last SHA-256 in `## Deployed run` with the current bundle (Decision 5).
- `pnpm install --frozen-lockfile` was needed in this worktree; it took 17 s.
- `pnpm exec playwright test -c apps/desktop/playwright.config.ts` on `renderer-error-boundary`, `worktree-manager`, `script-run-owner`, `workflow-runner` and `cut-off-questions` unit specs: 38 passed in 15 s, with no build.
- `cargo test -p pi-remote-core --test screen --test versions --test new_thread --test project_header` passed in 58 s on a cold build.
- `node --test --test-name-pattern=<no match>` exits 0, so the guard scenarios use `plugins/lifecycle/bin/check.mjs` (Decision 4).
- The renderer shows built-in extension `description` (`extensions-view.tsx` line 129). It does not show tool descriptions or prompt snippets.
- `crates/pi-remote-core` builds the phone's pairing and update screens; its tests pin the old wording (`screen.rs`, `versions.rs`, `new_thread.rs`, `project_header.rs`).

## Review bar

The scenario checks prove:

- No string with "pi-gui" outside the allowlist exists in the scanned sources of Decision 3.
- The guard rejects each listed source kind and accepts each listed allowlisted form.
- The guard and its test are wired into `check:architecture`, `test:guards` and `docs/ci-baseline.md`.
- The hosted relay runs the current bundle: the last recorded SHA-256 matches it and a live smoke run is recorded after it.
- The built-in group labels, the startup recovery copy and the error and notice texts named in the desktop scenario have the new wording.
- The phone screen texts that the Rust core builds and the relay push body have the new wording (MODIFIED scenarios of Decision 6).

They leave out, as accepted risks:

- The exact new wording of strings that no scenario quotes. For those, the checks prove only that "pi-gui" is gone; the wording table in Decision 1 is the implementer's instruction and review checks it by reading.
- The removal of the unused `.loading-card__eyebrow` CSS.
- The deploy facts that the README entry records by hand: the bindings, the kept secrets, `workers.dev` and preview URLs off, the untouched domain.

- Rendering. No screenshot checks how the new text looks.
- That dialog and notification titles read `app.getName()` at run time. The contract promises only that the literal is gone, which the guard proves. Reading `app.getName()` is how the implementer fills the title. A run-time check would need a main-process `dialog.showMessageBox` stub plus a trigger for the MCP sign-in or update-check path (network or a sign-in flow), so it is left out as not cheap.
- Core e2e specs, production specs and Swift UI tests that change with the wording (`extensions.spec.ts`, `skills-settings.spec.ts`, `runtime-process.spec.ts`, `notification-settings.spec.ts`, `renderer-crash-recovery.spec.ts`, `extension-command-compatibility.spec.ts`, `reask-after-restart.spec.ts`, `packaged-lifecycle.spec.ts`, `ios-app.spec.ts`, `PairingTests.swift`, `NoticeOpenerTests.swift`, `PushRoutingTests.swift`). Their MODIFIED scenarios name them; GitHub CI or the iOS lane runs them.
- How iOS draws a push with no title on a real phone.
- Text built at run time from data, such as third-party extension descriptions.
- New user-visible text in the allowlisted files, and sources outside the scanned folders (website, docs, relay scripts).
- Any user-visible text that does not live in a string literal of a scanned file.
