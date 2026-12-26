use pi_remote_protocol::{
    BacklogComment, BacklogCriterion, BacklogList, BacklogProblem, BacklogProblemKind,
    BacklogProject, BacklogTask, BacklogTaskDetail, BoardApproval, BoardAttention, BoardNodeKind,
    BoardRow, BoardStep, Card, CardClose, DecidedBy, DecisionEntry, DecisionPick, DecisionRow,
    DecisionType, DecisionValue, EntryKind, ImagePage, ImageSource, IntentKind, Message,
    ModelChoice, ModelRef, Project, ProjectAction, QuestionEntry, QueuedMessage, QuietKind,
    QuietMark, ScriptList, SectionPage, StateChange, StateSnapshot, TaskThread, ThreadAction,
    ThreadIntent, ThreadStatus, ThreadSummary, ToolCall, TranscriptEntry, TranscriptPage,
    WorkflowBoard,
};
use std::sync::OnceLock;

const BACKLOG_PROJECT: &str = "demo-pi-gui";
const IMAGE_PAGE: usize = 4096;
const IMAGE_THREAD: &str = "demo-4";
const SLOW_THREAD: &str = "demo-3";
const SLOW_IMAGE: &str = "/demo/slow-chart.png";
const SLOW_TICKS: u32 = 20;
const PRICING_TASK: [&str; 3] = ["demo-5", "demo-6", "demo-7"];
const RELEASE_TASK: [&str; 3] = ["demo-9", "demo-10", "demo-11"];
const RELEASE_LEAD: &str = "demo-9";
const CONFIRM_TICKS: u32 = 15;
const PRICING_UNDERSTANDING: &str = "## Pricing page\n\nAdd a **pricing page** with three plans and a link to checkout.\n\n```mermaid\nflowchart LR\n  A[Visitor] --> B[Pricing page] --> C[Checkout]\n```";
const RELEASE_UNDERSTANDING: &str =
    "## Release notes\n\nWrite the **2.0 release notes** from the merged pull requests.";
const PIE: &str = "pie title Packages\n  \"Updated\" : 12\n  \"Blocked\" : 2";

const INSTALL_REPLY: &str = "The install fails because two packages need different versions of `react`.\n\n![The install log](/demo/install-log.png)\n\n![The old lockfile](/demo/missing.png)\n\n![Build status](https://example.com/badge.png)\n\n```mermaid\nflowchart TD\n  A[Update packages] --> B{Install works?}\n  B -->|yes| C[Run tests]\n  B -->|no| D[Pin react]\n```\n\n```mermaid\nflowchart TD\n  A -->\n```";

fn pie_png() -> &'static [u8] {
    static PNG: OnceLock<Vec<u8>> = OnceLock::new();
    PNG.get_or_init(|| crate::diagram::render_png(PIE, false).unwrap_or_default())
}

const PAGE: u32 = 20;
const SECTION_PAGE: usize = 1024;
const CARD_THREAD: &str = "demo-2";
const CARD_ID: &str = "demo-card";
const EPIC_THREAD: &str = "demo-8";
const DESIGN_LEAD: &str = "demo-5";
const DESIGN_CARD: &str = "demo-design";
/// The epic row's progress text, worded like the desktop sidebar, before and after the approval.
const EPIC_PROGRESS: &str = "1 of 6 merged - 1 needs you - 1 failed";
const EPIC_PROGRESS_APPROVED: &str = "1 of 6 merged - 1 failed - 1 running";
const DESIGN_MESSAGE: &str = "**What changes**\n\nA pricing page with three plans and a link to checkout.\n\n**Acceptance criteria** (4 scenarios)";
const CARD_SUBTASK: &str = "TASK-15 Dark mode";
const CARD_HEADING: &str = "Approve the dark mode design";
const CARD_ENTRY: u32 = 6;
const PROPOSAL: &str = "Switch the app to a dark theme when the system is dark.\n\nThe app follows the system setting and has no switch of its own.";

const DESIGN_PART: &str = "## Part N\n\nThe colors for part N come from one palette. Each color has a light and a dark value, and the dark value is used when the system is dark.\n\n- Background N\n- Text N\n- Accent N\n\n";

fn design() -> String {
    let mut text = String::from("# Design\n\n");
    for part in 1..=13 {
        text.push_str(&DESIGN_PART.replace('N', &part.to_string()));
    }
    text.push_str("End of the design.");
    text
}
const WORDS_PER_TICK: usize = 3;
const REPLY: &str = "Sure. I will start with the **failing test**, then change the code and run the checks again.\n\n1. Read the form handler and the route it posts to.\n2. Compare the payload with what the server expects.\n3. Add a test that fails without the change.\n\n```ts\nconst response = await fetch(\"/api/contact\", { method: \"POST\", body: form, headers: { accept: \"application/json\" } });\nexpect(response.status).toBe(200);\n```\n\nAt the end I write a short summary with the files I touched and the checks I ran.";
const FIXED: &str = "## Fixed the contact form\n\nThe form now posts to **/api/contact**, and the old ~~/contact.php~~ route is gone. See the [form docs](https://example.com/docs/form), and do not follow this [unsafe link](javascript:alert(1)).\n\n- [x] Update the endpoint\n- [ ] Add a rate limit\n\n| Field | Type | Required | Max length | Checked by | Notes |\n|:------|:----:|---------:|-----------:|------------|-------|\n| name | string | yes | 80 | `validateName` | trimmed |\n| email | string | yes | 254 | `validateEmail` | *lower-cased* |\n| message | text | yes | 5000 | `validateMessage` | plain text |\n\n> The old route answered 404 for every request.\n\n```ts\nexport async function submit(form: FormData): Promise<Response> {\n  return fetch(\"/api/contact\", { method: \"POST\", body: form });\n}\n```\n\nThe tests pass.[^1]\n\n[^1]: Ran `pnpm test`: 42 tests.";

struct Stream {
    index: u32,
    words: Vec<String>,
    next: usize,
}

struct DemoThread {
    summary: ThreadSummary,
    entries: Vec<TranscriptEntry>,
    stream: Option<Stream>,
    queued: Vec<DemoQueued>,
}

/// A message in a demo thread's queue.
struct DemoQueued {
    id: String,
    text: String,
    can_edit: bool,
}

/// A simulated desktop: it speaks the projection messages of the protocol crate.
pub(crate) struct DemoHost {
    seq: u32,
    projects: Vec<Project>,
    threads: Vec<DemoThread>,
    open: Option<String>,
    card_open: bool,
    slow: Option<(u32, u32)>,
    started: u32,
    /// Ticks left until the release notes understanding is confirmed, once a message was sent.
    confirm_in: Option<u32>,
    release_confirmed: bool,
    /// Set once the user approved the pricing page's design from the epic's board.
    design_approved: bool,
    /// The ids of the queue the open thread's last snapshot or change carried.
    sent_queue: Vec<QueuedMessage>,
    next_queued: u32,
    /// The decision settings of the demo: each project's defaults and each thread's pins.
    decisions: DemoDecisions,
}

/// The decision types in order, with their labels and defaults.
const DECISION_ORDER: [(DecisionType, &str, DecisionValue); 11] = [
    (DecisionType::Question, "Questions", DecisionValue::Ask),
    (
        DecisionType::Backlog,
        "Backlog and out-of-scope findings",
        DecisionValue::Ask,
    ),
    (
        DecisionType::Understanding,
        "Understanding",
        DecisionValue::Ask,
    ),
    (
        DecisionType::Design,
        "Design and plan approval",
        DecisionValue::Ask,
    ),
    (
        DecisionType::Amendment,
        "Contract changes",
        DecisionValue::Ask,
    ),
    (
        DecisionType::WorkerModel,
        "Worker model switch",
        DecisionValue::Ask,
    ),
    (
        DecisionType::TaskKind,
        "Task kind switch",
        DecisionValue::Ask,
    ),
    (
        DecisionType::WaiveChecks,
        "Skip local tests",
        DecisionValue::Ask,
    ),
    (DecisionType::Merge, "Merge", DecisionValue::Ask),
    (DecisionType::Done, "Done", DecisionValue::Ask),
    (
        DecisionType::SubtaskQuestion,
        "Subtask questions",
        DecisionValue::Lead,
    ),
];

type Defaults = std::collections::HashMap<String, [Option<DecisionValue>; 11]>;

#[derive(Default)]
struct DemoDecisions {
    defaults: Defaults,
    pins: Defaults,
}

impl DemoDecisions {
    fn at(decision_type: DecisionType) -> usize {
        DECISION_ORDER
            .iter()
            .position(|(known, ..)| *known == decision_type)
            .unwrap_or(0)
    }

    /// One row per type: the pin, else the project's default, else the type's default.
    fn rows(&self, project: &str, thread: Option<&str>) -> Vec<DecisionRow> {
        DECISION_ORDER
            .iter()
            .enumerate()
            .map(|(at, (decision_type, label, default))| {
                let pin = thread.and_then(|t| self.pins.get(t)).and_then(|p| p[at]);
                let project_default = self.defaults.get(project).and_then(|d| d[at]);
                DecisionRow {
                    decision_type: *decision_type,
                    label: (*label).into(),
                    value: pin.or(project_default).unwrap_or(*default),
                    pinned: pin.is_some(),
                }
            })
            .collect()
    }

    fn pin(&mut self, thread: &str, decision_type: DecisionType, pick: DecisionPick) {
        let value = match pick {
            DecisionPick::Ask => Some(DecisionValue::Ask),
            DecisionPick::Lead => Some(DecisionValue::Lead),
            DecisionPick::Default => None,
        };
        self.pins.entry(thread.to_owned()).or_default()[Self::at(decision_type)] = value;
    }

    fn set_default(&mut self, project: &str, decision_type: DecisionType, value: DecisionValue) {
        self.defaults.entry(project.to_owned()).or_default()[Self::at(decision_type)] = Some(value);
    }
}

fn summary(
    id: &str,
    project: &str,
    title: &str,
    status: ThreadStatus,
    stage: Option<&str>,
    backlog: Option<&str>,
    needs_you: bool,
) -> ThreadSummary {
    ThreadSummary {
        id: id.into(),
        project_id: project.into(),
        title: title.into(),
        status,
        stage: stage.map(str::to_owned),
        backlog_task: backlog.map(str::to_owned),
        model: Some("claude-bridge:claude-opus-5-5".into()),
        thinking_level: Some("medium".into()),
        needs_you,
        task_lead: None,
        task_threads: Vec::new(),
        rolled_up_running: false,
        quiet_mark: None,
        workflow_thread: None,
        workflow_archived: false,
        workflow_threads: Vec::new(),
        workflow_progress: None,
    }
}

fn entry(index: u32, kind: EntryKind, text: &str) -> TranscriptEntry {
    TranscriptEntry {
        index,
        kind,
        text: text.into(),
        streaming: false,
        question: None,
        images: Vec::new(),
        tool: None,
        worked_ms: None,
        decision: None,
    }
}

fn decision_entry(
    index: u32,
    decided_by: DecidedBy,
    decision_type: DecisionType,
    label: &str,
    subtask: Option<&str>,
    what: &str,
) -> TranscriptEntry {
    TranscriptEntry {
        decision: Some(DecisionEntry {
            decision_type,
            label: label.into(),
            decided_by,
            subtask: subtask.map(str::to_owned),
            what: what.into(),
            why: "The spec names it.".into(),
            cost: "None.".into(),
            impact: "The task goes on.".into(),
        }),
        ..entry(index, EntryKind::Decision, what)
    }
}

fn task_summary(id: &str, title: &str) -> ThreadSummary {
    summary(
        id,
        "demo-website",
        title,
        ThreadStatus::Idle,
        Some("build"),
        Some("TASK-20"),
        false,
    )
}

const DEMO_WAKE: &str = "2030-01-01T09:30:00.000Z";

fn quiet(kind: QuietKind, rolled_up: bool, wakes: bool) -> QuietMark {
    QuietMark {
        kind,
        rolled_up,
        wakes_at: wakes.then(|| DEMO_WAKE.to_owned()),
    }
}

fn with_quiet(mark: QuietMark, pill: TaskThread) -> TaskThread {
    TaskThread {
        quiet_mark: Some(mark),
        ..pill
    }
}

fn with_provider(provider: &str, pill: TaskThread) -> TaskThread {
    TaskThread {
        provider: Some(provider.into()),
        ..pill
    }
}

fn task_thread(id: &str, label: &str, status: ThreadStatus, rolled_up_running: bool) -> TaskThread {
    TaskThread {
        id: id.into(),
        label: label.into(),
        status,
        needs_you: false,
        rolled_up_running,
        quiet_mark: None,
        provider: None,
    }
}

fn history(count: u32) -> Vec<TranscriptEntry> {
    (0..count)
        .map(|index| {
            let (kind, text) = match index % 3 {
                0 => (EntryKind::User, format!("Question {index}")),
                1 => (EntryKind::Assistant, format!("Answer {index}")),
                _ => (EntryKind::Tool, format!("Ran step {index}")),
            };
            TranscriptEntry {
                index,
                kind,
                text,
                streaming: false,
                question: None,
                images: Vec::new(),
                tool: None,
                worked_ms: None,
                decision: None,
            }
        })
        .collect()
}

fn install_history() -> Vec<TranscriptEntry> {
    let tool = |index, text: &str, name: &str, failed, error: Option<&str>| TranscriptEntry {
        tool: Some(ToolCall {
            name: name.into(),
            failed,
            error: error.map(str::to_owned),
        }),
        ..entry(index, EntryKind::Tool, text)
    };
    vec![
        TranscriptEntry {
            images: vec!["install-error.png".into()],
            ..entry(
                0,
                EntryKind::User,
                "The dependency update fails. Here is what I see.",
            )
        },
        tool(1, "Read package.json", "read", false, None),
        tool(
            2,
            "Ran pnpm install",
            "bash",
            true,
            Some(
                "npm ERR! code ENOSPC\nnpm ERR! syscall write\nnpm ERR! errno -28\nnpm ERR! nospc ENOSPC: no space left on device, write",
            ),
        ),
        TranscriptEntry {
            worked_ms: Some(125_000),
            decision: None,
            ..entry(3, EntryKind::Assistant, INSTALL_REPLY)
        },
    ]
}

fn words() -> Vec<String> {
    REPLY.split(' ').map(str::to_owned).collect()
}

impl DemoHost {
    #[allow(
        clippy::too_many_lines,
        reason = "the demo's projects, threads and entries are listed in one place"
    )]
    pub fn new() -> Self {
        let mut running = history(44);
        let reply = words();
        running.push(TranscriptEntry {
            index: 44,
            kind: EntryKind::Assistant,
            text: reply[..WORDS_PER_TICK * 2].join(" "),
            streaming: true,
            question: None,
            images: Vec::new(),
            tool: None,
            worked_ms: None,
            decision: None,
        });
        let long_words: Vec<String> = (0..20).flat_map(|_| words()).collect();
        let mut long_run = history(4);
        long_run.push(TranscriptEntry {
            index: 4,
            kind: EntryKind::Assistant,
            text: long_words[..WORDS_PER_TICK * 2].join(" "),
            streaming: true,
            question: None,
            images: Vec::new(),
            tool: None,
            worked_ms: None,
            decision: None,
        });
        let thread = |summary, entries, stream| DemoThread {
            summary,
            entries,
            stream,
            queued: Vec::new(),
        };
        let host = Self {
            seq: 0,
            projects: vec![
                Project {
                    id: "demo-pi-gui".into(),
                    name: "pi-gui".into(),
                    offers_worktree: true,
                    offers_task_kind: true,
                    icon: Some("demo".into()),
                    offers_run: true,
                    offers_remove_worktree: false,
                },
                Project {
                    id: "demo-website".into(),
                    name: "website".into(),
                    offers_worktree: false,
                    offers_task_kind: false,
                    icon: None,
                    offers_run: false,
                    offers_remove_worktree: false,
                },
            ],
            threads: vec![
                thread(
                    summary(
                        "demo-1",
                        "demo-pi-gui",
                        "Add an offline banner",
                        ThreadStatus::Running,
                        Some("build"),
                        Some("TASK-12"),
                        false,
                    ),
                    running,
                    Some(Stream {
                        index: 44,
                        words: reply,
                        next: WORDS_PER_TICK * 2,
                    }),
                ),
                thread(
                    summary(
                        "demo-2",
                        "demo-pi-gui",
                        "Approve the dark mode design",
                        ThreadStatus::Idle,
                        Some("design"),
                        Some("TASK-15"),
                        true,
                    ),
                    {
                        let mut entries = history(6);
                        entries.push(TranscriptEntry {
                            index: CARD_ENTRY,
                            kind: EntryKind::Question,
                            text: CARD_HEADING.into(),
                            streaming: false,
                            question: Some(QuestionEntry {
                                id: CARD_ID.into(),
                                subtask: Some(CARD_SUBTASK.into()),
                                outcome: None,
                                sections: vec!["Proposal".into(), "Design".into()],
                            }),
                            images: Vec::new(),
                            tool: None,
                            worked_ms: None,
                            decision: None,
                        });
                        entries
                    },
                    None,
                ),
                thread(
                    summary(
                        "demo-3",
                        "demo-website",
                        "Fix the contact form",
                        ThreadStatus::Idle,
                        Some("review"),
                        None,
                        false,
                    ),
                    vec![
                        entry(0, EntryKind::User, "Why does the contact form fail?"),
                        entry(
                            1,
                            EntryKind::Assistant,
                            "The form posts to an old endpoint, so the server answers 404.\n\n![Requests per day](/demo/slow-chart.png)",
                        ),
                        entry(2, EntryKind::Tool, "Read src/form.ts"),
                        entry(3, EntryKind::Tool, "Ran pnpm test"),
                        entry(4, EntryKind::Tool, "Edited src/form.ts"),
                        entry(5, EntryKind::Assistant, FIXED),
                    ],
                    None,
                ),
                thread(
                    summary(
                        "demo-4",
                        "demo-website",
                        "Update dependencies",
                        ThreadStatus::Failed,
                        None,
                        None,
                        false,
                    ),
                    install_history(),
                    None,
                ),
                thread(
                    ThreadSummary {
                        project_id: "demo-pi-gui".into(),
                        task_threads: vec![task_thread(
                            "demo-17",
                            "Lead",
                            ThreadStatus::Idle,
                            false,
                        )],
                        ..summary(
                            "demo-17",
                            "demo-website",
                            "Publish the changelog",
                            ThreadStatus::Idle,
                            Some("done"),
                            None,
                            false,
                        )
                    },
                    {
                        let mut entries = history(3);
                        entries.push(decision_entry(
                            3,
                            DecidedBy::Lead,
                            DecisionType::Question,
                            "Questions",
                            None,
                            "Picked \"Disk\" on \"Which store?\"",
                        ));
                        entries.push(entry(4, EntryKind::Assistant, "I picked disk."));
                        entries
                    },
                    None,
                ),
                thread(
                    summary(
                        "demo-18",
                        "demo-website",
                        "Ship the docs",
                        ThreadStatus::Idle,
                        Some("merged"),
                        None,
                        false,
                    ),
                    vec![entry(0, EntryKind::Assistant, "The docs are live.")],
                    None,
                ),
                DemoThread {
                    queued: vec![
                        DemoQueued {
                            id: "dq-a".into(),
                            text: "Then update the changelog".into(),
                            can_edit: true,
                        },
                        DemoQueued {
                            id: "dq-b".into(),
                            text: "Fix this line - 1 annotation".into(),
                            can_edit: false,
                        },
                    ],
                    ..thread(
                        summary(
                            "demo-25",
                            "demo-website",
                            "Refactor the router",
                            ThreadStatus::Running,
                            Some("build"),
                            None,
                            false,
                        ),
                        long_run,
                        Some(Stream {
                            index: 4,
                            words: long_words,
                            next: WORDS_PER_TICK * 2,
                        }),
                    )
                },
                thread(
                    ThreadSummary {
                        backlog_task: Some("TASK-21".into()),
                        quiet_mark: Some(quiet(QuietKind::Ci, false, false)),
                        task_threads: vec![
                            with_quiet(
                                quiet(QuietKind::Ci, false, false),
                                task_thread("demo-19", "Lead", ThreadStatus::Idle, false),
                            ),
                            with_quiet(
                                quiet(QuietKind::Ci, false, true),
                                task_thread("demo-23", "PR Babysitter", ThreadStatus::Idle, false),
                            ),
                        ],
                        ..summary(
                            "demo-19",
                            "demo-website",
                            "Add a search box",
                            ThreadStatus::Idle,
                            Some("merge"),
                            None,
                            false,
                        )
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        task_lead: Some("demo-19".into()),
                        quiet_mark: Some(quiet(QuietKind::Ci, false, true)),
                        ..summary(
                            "demo-23",
                            "demo-website",
                            "PR Babysitter: Add a search box",
                            ThreadStatus::Idle,
                            None,
                            None,
                            false,
                        )
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        quiet_mark: Some(quiet(QuietKind::Ci, true, false)),
                        workflow_threads: vec![task_thread(
                            "demo-20",
                            "Workflow",
                            ThreadStatus::Idle,
                            false,
                        )],
                        ..summary(
                            "demo-20",
                            "demo-website",
                            "Run epic TASK-40",
                            ThreadStatus::Idle,
                            None,
                            None,
                            false,
                        )
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        quiet_mark: Some(quiet(QuietKind::Sleeping, true, true)),
                        task_threads: vec![
                            task_thread("demo-21", "Lead", ThreadStatus::Idle, false),
                            with_quiet(
                                quiet(QuietKind::Sleeping, false, true),
                                task_thread("demo-24", "PR Babysitter", ThreadStatus::Idle, false),
                            ),
                        ],
                        ..summary(
                            "demo-21",
                            "demo-website",
                            "Ship the onboarding flow",
                            ThreadStatus::Idle,
                            Some("merge"),
                            None,
                            false,
                        )
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        task_lead: Some("demo-21".into()),
                        quiet_mark: Some(quiet(QuietKind::Sleeping, false, true)),
                        ..summary(
                            "demo-24",
                            "demo-website",
                            "PR Babysitter: Ship the onboarding flow",
                            ThreadStatus::Idle,
                            None,
                            None,
                            false,
                        )
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        quiet_mark: Some(quiet(QuietKind::Sleeping, false, true)),
                        ..summary(
                            "demo-22",
                            "demo-website",
                            "Watch the nightly build",
                            ThreadStatus::Idle,
                            None,
                            None,
                            false,
                        )
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        stage: None,
                        backlog_task: None,
                        rolled_up_running: true,
                        workflow_threads: vec![
                            task_thread("demo-8", "Workflow", ThreadStatus::Idle, false),
                            task_thread("demo-5", "TASK-30.1", ThreadStatus::Idle, true),
                        ],
                        workflow_progress: Some(EPIC_PROGRESS.into()),
                        ..task_summary("demo-8", "Run epic TASK-30")
                    },
                    {
                        let mut entries = history(4);
                        entries.push(decision_entry(
                            4,
                            DecidedBy::WorkflowLead,
                            DecisionType::Design,
                            "Design and plan approval",
                            Some("TASK-1.2"),
                            "Approved: Approve design: Pricing page",
                        ));
                        entries
                    },
                    None,
                ),
                thread(
                    ThreadSummary {
                        backlog_task: Some("TASK-30.1".into()),
                        rolled_up_running: true,
                        workflow_thread: Some("demo-8".into()),
                        workflow_archived: false,
                        task_threads: vec![
                            with_provider(
                                "claude-bridge",
                                task_thread("demo-5", "Lead", ThreadStatus::Idle, false),
                            ),
                            with_provider(
                                "claude-bridge",
                                task_thread("demo-6", "Designer", ThreadStatus::Idle, false),
                            ),
                            with_provider(
                                "openai-codex",
                                task_thread("demo-7", "Implementer", ThreadStatus::Running, false),
                            ),
                        ],
                        ..task_summary("demo-5", "Add a pricing page")
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        task_lead: Some("demo-5".into()),
                        workflow_thread: Some("demo-8".into()),
                        workflow_archived: false,
                        ..task_summary("demo-6", "Designer: Add a pricing page")
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        status: ThreadStatus::Running,
                        task_lead: Some("demo-5".into()),
                        workflow_thread: Some("demo-8".into()),
                        workflow_archived: false,
                        ..task_summary("demo-7", "Implementer: Add a pricing page")
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        needs_you: true,
                        task_threads: vec![
                            task_thread("demo-9", "Lead", ThreadStatus::Idle, false),
                            with_provider(
                                "openrouter",
                                task_thread(
                                    "demo-10",
                                    "Check every link in the release notes draft",
                                    ThreadStatus::Idle,
                                    false,
                                ),
                            ),
                            TaskThread {
                                needs_you: true,
                                ..task_thread(
                                    "demo-11",
                                    "Spell check the release notes before they ship",
                                    ThreadStatus::Idle,
                                    false,
                                )
                            },
                        ],
                        ..task_summary("demo-9", "Write the release notes")
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        task_lead: Some("demo-9".into()),
                        ..task_summary("demo-10", "Check every link in the release notes draft")
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        needs_you: true,
                        task_lead: Some("demo-9".into()),
                        ..task_summary("demo-11", "Spell check the release notes before they ship")
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        backlog_task: Some("TASK-40".into()),
                        task_threads: vec![
                            task_thread("demo-12", "Lead", ThreadStatus::Idle, false),
                            task_thread("demo-13", "Designer", ThreadStatus::Idle, false),
                        ],
                        workflow_threads: vec![
                            task_thread("demo-12", "Workflow", ThreadStatus::Idle, false),
                            task_thread("demo-14", "TASK-40.1", ThreadStatus::Idle, false),
                        ],
                        workflow_progress: Some("0 of 1 merged - 1 running".into()),
                        ..task_summary("demo-12", "Plan the docs site")
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        task_lead: Some("demo-12".into()),
                        ..task_summary("demo-13", "Designer: Plan the docs site")
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        backlog_task: Some("TASK-40.1".into()),
                        workflow_thread: Some("demo-12".into()),
                        workflow_archived: false,
                        task_threads: vec![task_thread(
                            "demo-14",
                            "Lead",
                            ThreadStatus::Idle,
                            false,
                        )],
                        ..task_summary("demo-14", "Write the docs home page")
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        project_id: "demo-pi-gui".into(),
                        backlog_task: Some("TASK-50.1".into()),
                        workflow_archived: true,
                        task_threads: vec![
                            task_thread("demo-15", "Lead", ThreadStatus::Idle, false),
                            task_thread("demo-16", "Designer", ThreadStatus::Idle, false),
                        ],
                        ..task_summary("demo-15", "Write the migration guide")
                    },
                    history(4),
                    None,
                ),
                thread(
                    ThreadSummary {
                        project_id: "demo-pi-gui".into(),
                        task_lead: Some("demo-15".into()),
                        workflow_archived: true,
                        ..task_summary("demo-16", "Designer: Write the migration guide")
                    },
                    history(4),
                    None,
                ),
            ],
            open: None,
            card_open: true,
            slow: None,
            started: 0,
            confirm_in: None,
            release_confirmed: false,
            design_approved: false,
            sent_queue: Vec::new(),
            next_queued: 0,
            decisions: DemoDecisions::default(),
        };
        let mut seen = std::collections::HashSet::new();
        for thread in &host.threads {
            debug_assert!(
                seen.insert(thread.summary.id.clone()),
                "demo thread ids must be unique: {}",
                thread.summary.id
            );
        }
        host
    }

    #[allow(clippy::too_many_lines, reason = "one arm per message of the protocol")]
    pub fn handle(&mut self, message: Message) -> Vec<Message> {
        match message {
            Message::Subscribe { thread } => {
                self.open = thread;
                self.seq += 1;
                let queue = self.queue_for_open();
                self.sent_queue.clone_from(&queue);
                vec![Message::StateSnapshot(StateSnapshot {
                    seq: self.seq,
                    projects: self.projects.clone(),
                    threads: self.threads.iter().map(|t| t.summary.clone()).collect(),
                    transcript: self.open.as_deref().and_then(|id| self.latest_page(id)),
                    cards: self.cards_for(self.open.as_deref()),
                    queue,
                    limits: Vec::new(),
                    intent: self.open.as_deref().map(|id| self.intent_for(id)),
                    workflow: self.open.as_deref().and_then(|id| self.board_for(id)),
                })]
            }
            Message::PageRequest { thread, before } => self
                .thread(&thread)
                .map(|t| {
                    let start = before.saturating_sub(PAGE);
                    Message::TranscriptPage(TranscriptPage {
                        thread: thread.clone(),
                        start,
                        entries: t.entries[start as usize..before as usize].to_vec(),
                    })
                })
                .into_iter()
                .collect(),
            Message::SectionRequest {
                thread,
                question,
                section,
                offset,
            } => Self::section_page(&thread, &question, section, offset),
            Message::Command { id, thread, action } => self.command(id, &thread, action),
            Message::StartThread {
                id,
                project,
                text,
                model,
                thinking_level,
                ..
            } => self.start_thread(id, &project, &text, model, thinking_level),
            Message::NewThreadOptionsRequest { project } => self
                .projects
                .iter()
                .any(|p| p.id == project)
                .then(|| Self::new_thread_options(project))
                .into_iter()
                .collect(),
            Message::ScriptsRequest { project } => self
                .projects
                .iter()
                .any(|p| p.id == project)
                .then(|| {
                    Message::Scripts(ScriptList {
                        project,
                        folder: String::new(),
                        branch: None,
                        groups: Vec::new(),
                        error: Some("The demo has no scripts.".into()),
                    })
                })
                .into_iter()
                .collect(),
            Message::ThreadDecisionsRequest { thread } => self
                .decisions_thread(&thread)
                .map(|summary| Message::ThreadDecisions {
                    rows: self.decisions.rows(&summary.project_id, Some(&thread)),
                    thread,
                })
                .into_iter()
                .collect(),
            Message::ProjectDecisionsRequest { project } => self
                .projects
                .iter()
                .any(|p| p.id == project)
                .then(|| Message::ProjectDecisions {
                    rows: self.decisions.rows(&project, None),
                    project,
                })
                .into_iter()
                .collect(),
            Message::ProjectCommand {
                id,
                project,
                action:
                    ProjectAction::SetDecisionDefault {
                        decision_type,
                        value,
                    },
            } if self.projects.iter().any(|p| p.id == project) => {
                self.decisions.set_default(&project, decision_type, value);
                vec![Message::CommandResult {
                    id,
                    ok: true,
                    error: None,
                    thread: None,
                    run: None,
                }]
            }
            Message::ProjectCommand { id, .. } => vec![Message::CommandResult {
                id,
                ok: false,
                error: Some("The demo cannot change projects.".into()),
                thread: None,
                run: None,
            }],
            Message::ThreadModelOptionsRequest { thread } => self
                .threads
                .iter()
                .any(|t| t.summary.id == thread)
                .then(|| Message::ThreadModelOptions {
                    thread,
                    models: Self::thread_models(),
                    thinking_levels: Self::demo_levels(),
                })
                .into_iter()
                .collect(),
            Message::ImageRequest {
                thread,
                image,
                offset,
                attempt,
            } => self.image(&thread, image, offset, attempt),
            Message::BacklogProjectsRequest => vec![Message::BacklogProjects {
                projects: vec![BacklogProject {
                    id: BACKLOG_PROJECT.into(),
                    name: "pi-gui".into(),
                }],
            }],
            Message::BacklogWatch {
                project: Some(project),
            } => vec![Self::backlog_list(&project)],
            Message::BacklogTaskRequest { project, task } => {
                vec![Self::backlog_task(&project, &task)]
            }
            _ => Vec::new(),
        }
    }

    #[allow(clippy::too_many_lines, reason = "the demo's table of tasks")]
    fn backlog_list(project: &str) -> Message {
        if project != BACKLOG_PROJECT {
            return Message::BacklogList(BacklogList {
                project: project.into(),
                revision: 1,
                start: 0,
                total: 0,
                statuses: Vec::new(),
                tasks: Vec::new(),
                problem: Some(BacklogProblem {
                    kind: BacklogProblemKind::NotFound,
                    message: "This project has no backlog.".into(),
                }),
            });
        }
        let task = |id: &str,
                    title: &str,
                    status: &str,
                    priority: Option<&str>,
                    task_type: Option<&str>,
                    labels: &[&str],
                    milestone: Option<&str>,
                    dependencies: &[&str],
                    parent: Option<&str>,
                    ready: bool,
                    rank: u32,
                    created: u32,
                    updated: Option<u32>| BacklogTask {
            id: id.into(),
            title: title.into(),
            status: status.into(),
            priority: priority.map(Into::into),
            task_type: task_type.map(Into::into),
            labels: labels.iter().map(|l| (*l).into()).collect(),
            milestone: milestone.map(Into::into),
            dependencies: dependencies.iter().map(|d| (*d).into()).collect(),
            parent: parent.map(Into::into),
            ready,
            rank,
            created: Some(created),
            updated: Some(updated.unwrap_or(created)),
        };
        Message::BacklogList(BacklogList {
            project: project.into(),
            revision: 1,
            start: 0,
            total: 5,
            statuses: vec!["To Do".into(), "In Progress".into(), "Done".into()],
            tasks: vec![
                task(
                    "TASK-15",
                    "Approve the dark mode design",
                    "To Do",
                    Some("medium"),
                    None,
                    &["ui"],
                    Some("v1"),
                    &["TASK-12"],
                    None,
                    false,
                    1,
                    1_765_000_300,
                    Some(1_765_100_000),
                ),
                task(
                    "TASK-12",
                    "Add an offline banner",
                    "In Progress",
                    Some("high"),
                    Some("feature"),
                    &["ios", "ui"],
                    Some("v1"),
                    &["TASK-11"],
                    None,
                    true,
                    0,
                    1_765_000_200,
                    Some(1_765_200_000),
                ),
                task(
                    "TASK-40",
                    "Plan the docs site",
                    "To Do",
                    Some("low"),
                    None,
                    &["docs"],
                    None,
                    &[],
                    None,
                    true,
                    2,
                    1_765_000_400,
                    None,
                ),
                task(
                    "TASK-40.1",
                    "Write the docs home page",
                    "To Do",
                    None,
                    None,
                    &["docs"],
                    None,
                    &[],
                    Some("TASK-40"),
                    true,
                    3,
                    1_765_000_500,
                    None,
                ),
                task(
                    "TASK-11",
                    "Detect the network state",
                    "Done",
                    Some("medium"),
                    Some("feature"),
                    &["ios"],
                    Some("v1"),
                    &[],
                    None,
                    false,
                    4,
                    1_765_000_100,
                    Some(1_765_000_150),
                ),
            ],
            problem: None,
        })
    }

    fn backlog_task(project: &str, task: &str) -> Message {
        let mut detail = BacklogTaskDetail {
            project: project.into(),
            task: task.into(),
            created: None,
            updated: None,
            description: None,
            criteria: Vec::new(),
            plan: None,
            notes: None,
            summary: None,
            comments: Vec::new(),
            references: Vec::new(),
            problem: None,
        };
        let listed = ["TASK-15", "TASK-12", "TASK-40", "TASK-40.1", "TASK-11"];
        if project != BACKLOG_PROJECT || !listed.contains(&task) {
            detail.problem = Some(BacklogProblem {
                kind: BacklogProblemKind::NotFound,
                message: format!("Task {task} not found."),
            });
        } else if task == "TASK-12" {
            detail.created = Some("2026-12-01T09:00:00Z".into());
            detail.updated = Some("2026-12-05T16:30:00Z".into());
            detail.description = Some(
                "The phone shows a **banner** when the desktop is offline.\n\n- Show it at the top\n- Hide it when the desktop is back"
                    .into(),
            );
            detail.criteria = vec![
                BacklogCriterion {
                    text: "The banner shows while offline".into(),
                    checked: true,
                },
                BacklogCriterion {
                    text: "The banner hides when online".into(),
                    checked: false,
                },
            ];
            detail.plan = Some("1. Add the banner view\n2. Wire it to the connection state".into());
            detail.notes = Some("The banner reuses the `BannerBar` view.".into());
            detail.summary = Some("Offline banner added.".into());
            detail.comments = vec![BacklogComment {
                body: "Looks good on iPad too.".into(),
                author: Some("pi".into()),
                created: Some("2026-12-04T12:00:00Z".into()),
            }];
            detail.references = vec!["apps/ios/Pi/Views/BannerBar.swift".into()];
        } else {
            detail.created = Some("2026-12-01T09:00:00Z".into());
            detail.description = Some("A demo task.".into());
        }
        Message::BacklogTaskDetail(detail)
    }

    fn image(
        &mut self,
        thread: &str,
        image: ImageSource,
        offset: u32,
        attempt: u32,
    ) -> Vec<Message> {
        if let ImageSource::ProjectIcon { project, icon } = &image {
            if project == "demo-pi-gui" && icon == "demo" {
                return Self::image_page(thread, image, offset, attempt);
            }
            return vec![Message::ImageMissing {
                thread: thread.into(),
                image,
                offset,
                attempt,
            }];
        }
        let known = match (thread, &image) {
            (IMAGE_THREAD, ImageSource::Attachment { entry: 0, index: 0 }) => true,
            (IMAGE_THREAD, ImageSource::File { path }) => path == "/demo/install-log.png",
            (SLOW_THREAD, ImageSource::File { path }) => path == SLOW_IMAGE,
            _ => false,
        };
        if !known {
            return vec![Message::ImageMissing {
                thread: thread.into(),
                image,
                offset,
                attempt,
            }];
        }
        if thread == SLOW_THREAD && offset == 0 {
            self.slow = Some((SLOW_TICKS, attempt));
            return Vec::new();
        }
        Self::image_page(thread, image, offset, attempt)
    }

    fn image_page(thread: &str, image: ImageSource, offset: u32, attempt: u32) -> Vec<Message> {
        let png = pie_png();
        let start = offset as usize;
        if start >= png.len() {
            return vec![Message::ImageMissing {
                thread: thread.into(),
                image,
                offset,
                attempt,
            }];
        }
        let end = (start + IMAGE_PAGE).min(png.len());
        #[allow(clippy::cast_possible_truncation, reason = "the demo PNG is a few KB")]
        let total = png.len() as u32;
        vec![Message::ImagePage(ImagePage {
            thread: thread.into(),
            image,
            offset,
            total,
            data: data_encoding::BASE64.encode(&png[start..end]),
            attempt,
        })]
    }

    pub fn tick(&mut self) -> Vec<Message> {
        let mut messages = self.slow_image_tick();
        messages.extend(self.stream_tick());
        messages.extend(self.confirm_tick());
        messages
    }

    /// The board of the epic's workflow thread; no other demo thread has one.
    #[allow(clippy::too_many_lines, reason = "one literal board")]
    fn board_for(&self, id: &str) -> Option<WorkflowBoard> {
        if id != EPIC_THREAD {
            return None;
        }
        let approved = self.design_approved;
        let row = |task: &str,
                   title: &str,
                   kind,
                   label: &str,
                   error: Option<&str>,
                   lead: Option<&str>| BoardRow {
            task_id: task.into(),
            title: title.into(),
            kind,
            label: label.into(),
            error: error.map(str::to_owned),
            lead: lead.map(str::to_owned),
        };
        let first = if approved {
            row(
                "TASK-30.1",
                "Add a pricing page",
                BoardNodeKind::Running,
                "Running",
                None,
                Some(DESIGN_LEAD),
            )
        } else {
            row(
                "TASK-30.1",
                "Add a pricing page",
                BoardNodeKind::NeedsYou,
                "Needs you",
                None,
                Some(DESIGN_LEAD),
            )
        };
        let mut attention = vec![BoardAttention {
            task_id: "TASK-30.3".into(),
            title: "Add plan badges".into(),
            kind: BoardNodeKind::Failed,
            lead: None,
        }];
        if !approved {
            attention.push(BoardAttention {
                task_id: "TASK-30.1".into(),
                title: "Add a pricing page".into(),
                kind: BoardNodeKind::NeedsYou,
                lead: Some(DESIGN_LEAD.into()),
            });
        }
        Some(WorkflowBoard {
            parent_task: "TASK-30".into(),
            total: 6,
            merged: 1,
            needs_you: u32::from(!approved),
            running: u32::from(approved),
            failed: 1,
            slots: 1,
            concurrency: 1,
            attention,
            steps: vec![
                BoardStep {
                    name: "Plans and prices".into(),
                    after: Vec::new(),
                    rows: vec![
                        first,
                        row(
                            "TASK-30.2",
                            "Store the plan data",
                            BoardNodeKind::Done,
                            "Done",
                            None,
                            None,
                        ),
                        row(
                            "TASK-30.3",
                            "Add plan badges",
                            BoardNodeKind::Failed,
                            "Failed",
                            Some("The checks failed: 2 tests did not pass."),
                            None,
                        ),
                    ],
                },
                BoardStep {
                    name: "Checkout".into(),
                    after: Vec::new(),
                    rows: vec![
                        row(
                            "TASK-30.4",
                            "Connect checkout",
                            BoardNodeKind::Waiting,
                            "Waiting on TASK-30.1",
                            None,
                            None,
                        ),
                        row(
                            "TASK-30.5",
                            "Show plan badges at checkout",
                            BoardNodeKind::Waiting,
                            "Blocked: TASK-30.3 ended without a merge",
                            None,
                            None,
                        ),
                        row(
                            "TASK-30.6",
                            "Send receipts",
                            BoardNodeKind::Queued,
                            "Ready - queued",
                            None,
                            None,
                        ),
                    ],
                },
            ],
            approvals: if approved {
                Vec::new()
            } else {
                vec![BoardApproval {
                    thread: DESIGN_LEAD.into(),
                    card: DESIGN_CARD.into(),
                    title: "Add a pricing page".into(),
                    message: DESIGN_MESSAGE.into(),
                }]
            },
        })
    }

    /// The user approved the pricing page's design: its lead runs again and the epic's board follows.
    fn approve_design(&mut self, id: String, option: Option<u32>) -> Vec<Message> {
        let refuse = |error: &str| {
            vec![Message::CommandResult {
                id: id.clone(),
                ok: false,
                error: Some(error.to_owned()),
                thread: None,
                run: None,
            }]
        };
        if self.design_approved {
            return refuse("This card is already closed.");
        }
        if option != Some(0) {
            return refuse("Unknown option.");
        }
        self.design_approved = true;
        let mut summary = None;
        if let Some(epic) = self
            .threads
            .iter_mut()
            .find(|t| t.summary.id == EPIC_THREAD)
        {
            epic.summary.workflow_progress = Some(EPIC_PROGRESS_APPROVED.into());
            for pill in &mut epic.summary.workflow_threads {
                if pill.id == DESIGN_LEAD {
                    pill.needs_you = false;
                }
            }
            summary = Some(epic.summary.clone());
        }
        let mut change = self.change(summary.into_iter().collect(), None);
        if let Message::StateChange(change) = &mut change {
            change.workflow = self.board_for(self.open.as_deref().unwrap_or_default());
        }
        vec![
            Message::CommandResult {
                id,
                ok: true,
                error: None,
                thread: None,
                run: None,
            },
            change,
        ]
    }

    /// The thread, when it has a Decisions control: a task lead outside an epic, or a workflow thread.
    fn decisions_thread(&self, id: &str) -> Option<&ThreadSummary> {
        self.thread(id).map(|t| &t.summary).filter(|s| {
            (!s.task_threads.is_empty()
                && s.task_lead.is_none()
                && s.workflow_thread.is_none()
                && !s.workflow_archived)
                || !s.workflow_threads.is_empty()
                || s.workflow_progress.is_some()
        })
    }

    /// The intent of a demo thread; the release notes task is confirmed once its countdown ends.
    fn intent_for(&self, id: &str) -> ThreadIntent {
        let understanding = |text: &str| ThreadIntent {
            kind: IntentKind::Understanding,
            text: text.into(),
        };
        if PRICING_TASK.contains(&id) {
            return understanding(PRICING_UNDERSTANDING);
        }
        if self.release_confirmed && RELEASE_TASK.contains(&id) {
            return understanding(RELEASE_UNDERSTANDING);
        }
        let first = self.thread(id).and_then(|thread| {
            thread
                .entries
                .iter()
                .find(|entry| entry.kind == EntryKind::User)
        });
        match first {
            Some(entry) => ThreadIntent {
                kind: if id == RELEASE_LEAD {
                    IntentKind::Unconfirmed
                } else {
                    IntentKind::Message
                },
                text: entry.text.clone(),
            },
            None => ThreadIntent {
                kind: IntentKind::Empty,
                text: String::new(),
            },
        }
    }

    fn confirm_tick(&mut self) -> Vec<Message> {
        let Some(ticks) = self.confirm_in else {
            return Vec::new();
        };
        if ticks > 1 {
            self.confirm_in = Some(ticks - 1);
            return Vec::new();
        }
        self.confirm_in = None;
        self.release_confirmed = true;
        let Some(open) = self
            .open
            .clone()
            .filter(|id| RELEASE_TASK.contains(&id.as_str()))
        else {
            return Vec::new();
        };
        let intent = self.intent_for(&open);
        let mut message = self.change(Vec::new(), None);
        if let Message::StateChange(change) = &mut message {
            change.intent = Some(intent);
        }
        vec![message]
    }

    fn slow_image_tick(&mut self) -> Vec<Message> {
        let Some((ticks, attempt)) = self.slow else {
            return Vec::new();
        };
        if ticks > 1 {
            self.slow = Some((ticks - 1, attempt));
            return Vec::new();
        }
        self.slow = None;
        if self.open.as_deref() != Some(SLOW_THREAD) {
            return Vec::new();
        }
        let image = ImageSource::File {
            path: SLOW_IMAGE.into(),
        };
        Self::image_page(SLOW_THREAD, image, 0, attempt)
    }

    fn stream_tick(&mut self) -> Vec<Message> {
        let mut changed = Vec::new();
        let mut first_changed = None;
        for thread in &mut self.threads {
            let Some(stream) = thread.stream.as_mut() else {
                continue;
            };
            let end = (stream.next + WORDS_PER_TICK).min(stream.words.len());
            let entry = &mut thread.entries[stream.index as usize];
            entry.text.push(' ');
            entry
                .text
                .push_str(&stream.words[stream.next..end].join(" "));
            stream.next = end;
            if end == stream.words.len() {
                entry.streaming = false;
                let finished = stream.index;
                thread.stream = None;
                if thread.queued.is_empty() {
                    thread.summary.status = ThreadStatus::Idle;
                } else {
                    let text = thread.queued.remove(0).text;
                    #[allow(
                        clippy::cast_possible_truncation,
                        reason = "a demo transcript never holds 2^32 entries"
                    )]
                    let next = thread.entries.len() as u32;
                    thread.entries.push(TranscriptEntry {
                        index: next,
                        kind: EntryKind::User,
                        text,
                        streaming: false,
                        question: None,
                        images: Vec::new(),
                        tool: None,
                        worked_ms: None,
                        decision: None,
                    });
                    thread.entries.push(TranscriptEntry {
                        index: next + 1,
                        kind: EntryKind::Assistant,
                        text: String::new(),
                        streaming: true,
                        question: None,
                        images: Vec::new(),
                        tool: None,
                        worked_ms: None,
                        decision: None,
                    });
                    thread.stream = Some(Stream {
                        index: next + 1,
                        words: words(),
                        next: 0,
                    });
                }
                changed.push(thread.summary.clone());
                if Some(thread.summary.id.as_str()) == self.open.as_deref() {
                    first_changed = Some(finished);
                }
            } else if Some(thread.summary.id.as_str()) == self.open.as_deref() {
                first_changed = Some(stream.index);
            }
        }
        let open = self.open.clone();
        let transcript = open
            .zip(first_changed)
            .and_then(|(id, from)| self.page_from(&id, from));
        if changed.is_empty() && transcript.is_none() {
            return Vec::new();
        }
        vec![self.change(changed, transcript)]
    }

    fn cards_for(&self, open: Option<&str>) -> Vec<Card> {
        if open != Some(CARD_THREAD) || !self.card_open {
            return Vec::new();
        }
        vec![Card {
            id: CARD_ID.into(),
            thread: CARD_THREAD.into(),
            subtask: Some(CARD_SUBTASK.into()),
            heading: CARD_HEADING.into(),
            options: vec!["Confirm".into()],
            close: CardClose::Cancel,
        }]
    }

    fn section_page(thread: &str, question: &str, section: u32, offset: u32) -> Vec<Message> {
        if thread != CARD_THREAD || question != CARD_ID {
            return Vec::new();
        }
        let text = match section {
            0 => PROPOSAL.to_owned(),
            1 => design(),
            _ => return Vec::new(),
        };
        let start = offset as usize;
        if start > text.len() || !text.is_char_boundary(start) {
            return Vec::new();
        }
        let mut end = (start + SECTION_PAGE).min(text.len());
        while !text.is_char_boundary(end) {
            end -= 1;
        }
        #[allow(
            clippy::cast_possible_truncation,
            reason = "a demo section is a few KB"
        )]
        let total = text.len() as u32;
        vec![Message::SectionPage(SectionPage {
            thread: thread.into(),
            question: question.into(),
            section,
            offset,
            total,
            text: text[start..end].to_owned(),
        })]
    }

    fn thread(&self, id: &str) -> Option<&DemoThread> {
        self.threads.iter().find(|t| t.summary.id == id)
    }

    fn latest_page(&self, id: &str) -> Option<TranscriptPage> {
        #[allow(
            clippy::cast_possible_truncation,
            reason = "a demo transcript never holds 2^32 entries"
        )]
        let len = self.thread(id)?.entries.len() as u32;
        self.page_from(id, len.saturating_sub(PAGE))
    }

    fn page_from(&self, id: &str, start: u32) -> Option<TranscriptPage> {
        let thread = self.thread(id)?;
        Some(TranscriptPage {
            thread: id.to_owned(),
            start,
            entries: thread.entries[start as usize..].to_vec(),
        })
    }

    fn queue_for_open(&self) -> Vec<QueuedMessage> {
        let Some(thread) = self.open.as_deref().and_then(|id| self.thread(id)) else {
            return Vec::new();
        };
        thread
            .queued
            .iter()
            .map(|item| QueuedMessage {
                id: item.id.clone(),
                text: item.text.clone(),
                attachments: 0,
                can_steer: true,
                can_edit: item.can_edit,
            })
            .collect()
    }

    fn change(
        &mut self,
        threads: Vec<ThreadSummary>,
        transcript: Option<TranscriptPage>,
    ) -> Message {
        let base = self.seq;
        self.seq += 1;
        let queue = self.queue_for_open();
        let queue = (queue != self.sent_queue).then(|| {
            self.sent_queue.clone_from(&queue);
            queue
        });
        Message::StateChange(StateChange {
            seq: self.seq,
            base,
            projects: None,
            threads,
            removed_threads: Vec::new(),
            thread_order: None,
            transcript,
            cards: None,
            queue,
            limits: None,
            intent: None,
            workflow: None,
        })
    }

    fn demo_models() -> Vec<ModelChoice> {
        let model = |id: &str, label: &str| ModelChoice {
            provider: "claude-bridge".into(),
            model: id.into(),
            label: label.into(),
        };
        vec![
            model("claude-opus-5-5", "Claude Opus 5.5"),
            model("claude-sonnet-5-5", "Claude Sonnet 5.5"),
        ]
    }

    fn thread_models() -> Vec<ModelChoice> {
        let mut models = Self::demo_models();
        models.push(ModelChoice {
            provider: "anthropic".into(),
            model: "claude-sonnet-5-5".into(),
            label: "Anthropic: Claude Sonnet 5.5".into(),
        });
        models
    }

    fn demo_levels() -> Vec<String> {
        ["low", "medium", "high", "xhigh", "max"]
            .map(str::to_owned)
            .to_vec()
    }

    fn new_thread_options(project: String) -> Message {
        Message::NewThreadOptions {
            project,
            models: Self::thread_models(),
            default_model: Some(ModelRef {
                provider: "claude-bridge".into(),
                model: "claude-opus-5-5".into(),
            }),
            thinking_levels: Self::demo_levels(),
            default_thinking_level: Some("medium".into()),
        }
    }

    fn start_thread(
        &mut self,
        id: String,
        project: &str,
        text: &str,
        model: Option<ModelRef>,
        thinking_level: Option<String>,
    ) -> Vec<Message> {
        let refuse = |error: &str| {
            vec![Message::CommandResult {
                id: id.clone(),
                ok: false,
                error: Some(error.to_owned()),
                thread: None,
                run: None,
            }]
        };
        if !self.projects.iter().any(|p| p.id == project) {
            return refuse("Unknown project");
        }
        if text.trim() == "fail" {
            return refuse("The demo refused this start.");
        }
        self.started += 1;
        let thread_id = format!("demo-new-{}", self.started);
        let title = text.lines().next().unwrap_or_default().trim();
        let mut summary = summary(
            &thread_id,
            project,
            title,
            ThreadStatus::Idle,
            None,
            None,
            false,
        );
        if let Some(model) = model {
            summary.model = Some(format!("{}:{}", model.provider, model.model));
        }
        if let Some(level) = thinking_level {
            summary.thinking_level = Some(level);
        }
        self.threads.push(DemoThread {
            summary: summary.clone(),
            entries: vec![entry(0, EntryKind::User, text)],
            stream: None,
            queued: Vec::new(),
        });
        vec![
            self.change(vec![summary], None),
            Message::CommandResult {
                id,
                ok: true,
                error: None,
                thread: Some(thread_id),
                run: None,
            },
        ]
    }

    fn archive(&mut self, id: String, thread_id: &str) -> Vec<Message> {
        if self.thread(thread_id).is_none() {
            return vec![Message::CommandResult {
                id,
                ok: false,
                error: Some("Unknown thread.".to_owned()),
                thread: None,
                run: None,
            }];
        }
        let removed: Vec<String> = self
            .threads
            .iter()
            .filter(|t| {
                t.summary.id == thread_id
                    || t.summary.task_lead.as_deref() == Some(thread_id)
                    || t.summary.workflow_thread.as_deref() == Some(thread_id)
            })
            .map(|t| t.summary.id.clone())
            .collect();
        self.threads.retain(|t| !removed.contains(&t.summary.id));
        if self
            .open
            .as_ref()
            .is_some_and(|open| removed.contains(open))
        {
            self.open = None;
        }
        let mut change = self.change(Vec::new(), None);
        if let Message::StateChange(change) = &mut change {
            change.removed_threads = removed;
        }
        vec![
            Message::CommandResult {
                id,
                ok: true,
                error: None,
                thread: None,
                run: None,
            },
            change,
        ]
    }

    #[allow(
        clippy::too_many_lines,
        reason = "one arm for each action of the protocol"
    )]
    fn command(&mut self, id: String, thread_id: &str, action: ThreadAction) -> Vec<Message> {
        let refuse = |error: &str| {
            vec![Message::CommandResult {
                id: id.clone(),
                ok: false,
                error: Some(error.to_owned()),
                thread: None,
                run: None,
            }]
        };
        if action == ThreadAction::Archive {
            return self.archive(id, thread_id);
        }
        if let ThreadAction::SetDecision {
            decision_type,
            value,
        } = action
        {
            if self.decisions_thread(thread_id).is_none() {
                return refuse("This thread has no Decisions control.");
            }
            self.decisions.pin(thread_id, decision_type, value);
            return vec![Message::CommandResult {
                id,
                ok: true,
                error: None,
                thread: None,
                run: None,
            }];
        }
        if let ThreadAction::Answer { card, option, .. } = &action
            && thread_id == DESIGN_LEAD
            && card == DESIGN_CARD
        {
            return self.approve_design(id, *option);
        }
        let card_open = self.card_open;
        let Some(thread) = self.threads.iter_mut().find(|t| t.summary.id == thread_id) else {
            return refuse("Unknown thread.");
        };
        let mut closed_card = false;
        let sends = matches!(action, ThreadAction::Send { .. });
        let running = thread.summary.status == ThreadStatus::Running;
        #[allow(
            clippy::cast_possible_truncation,
            reason = "a demo transcript never holds 2^32 entries"
        )]
        let first_new = thread.entries.len() as u32;
        let mut from = first_new;
        match action {
            ThreadAction::Archive | ThreadAction::SetDecision { .. } => {
                return refuse("Unknown action.");
            }
            ThreadAction::SteerQueued { message }
            | ThreadAction::EditQueued { message, .. }
            | ThreadAction::RemoveQueued { message }
                if !thread.queued.iter().any(|item| item.id == message) =>
            {
                return refuse("The queued message is gone.");
            }
            ThreadAction::SteerQueued { message } => {
                let at = thread.queued.iter().position(|item| item.id == message);
                if let Some(item) = at.map(|at| thread.queued.remove(at)) {
                    thread.entries.push(TranscriptEntry {
                        index: first_new,
                        kind: EntryKind::User,
                        text: item.text,
                        streaming: false,
                        question: None,
                        images: Vec::new(),
                        tool: None,
                        worked_ms: None,
                        decision: None,
                    });
                }
            }
            ThreadAction::EditQueued { message, text } => {
                if let Some(item) = thread.queued.iter_mut().find(|item| item.id == message) {
                    item.text = text;
                }
            }
            ThreadAction::RemoveQueued { message } => {
                thread.queued.retain(|item| item.id != message);
            }
            ThreadAction::Answer { card, .. } | ThreadAction::Dismiss { card }
                if !card_open || thread_id != CARD_THREAD || card != CARD_ID =>
            {
                return refuse("This card is already closed.");
            }
            ThreadAction::Answer {
                option: Some(option),
                ..
            } if option != 0 => return refuse("Unknown option."),
            ThreadAction::Answer { option, text, .. } => {
                let outcome = if option.is_some() {
                    "Confirm"
                } else {
                    "Not answered"
                };
                if let Some(question) = thread.entries[CARD_ENTRY as usize].question.as_mut() {
                    question.outcome = Some(outcome.into());
                }
                from = CARD_ENTRY;
                closed_card = true;
                if let Some(text) = text.filter(|t| !t.trim().is_empty()) {
                    let index = first_new + 1;
                    thread.entries.push(TranscriptEntry {
                        index: first_new,
                        kind: EntryKind::User,
                        text,
                        streaming: false,
                        question: None,
                        images: Vec::new(),
                        tool: None,
                        worked_ms: None,
                        decision: None,
                    });
                    thread.entries.push(TranscriptEntry {
                        index,
                        kind: EntryKind::Assistant,
                        text: String::new(),
                        streaming: true,
                        question: None,
                        images: Vec::new(),
                        tool: None,
                        worked_ms: None,
                        decision: None,
                    });
                    thread.stream = Some(Stream {
                        index,
                        words: words(),
                        next: 0,
                    });
                    thread.summary.status = ThreadStatus::Running;
                }
                thread.summary.needs_you = false;
            }
            ThreadAction::Dismiss { .. } => {
                if let Some(question) = thread.entries[CARD_ENTRY as usize].question.as_mut() {
                    question.outcome = Some("Cancel".into());
                }
                from = CARD_ENTRY;
                closed_card = true;
                thread.summary.needs_you = false;
            }
            ThreadAction::SetModel { .. } | ThreadAction::SetThinkingLevel { .. } if running => {
                return refuse("The thread is running.");
            }
            ThreadAction::SetModel { provider, model } => {
                if !Self::thread_models()
                    .iter()
                    .any(|m| m.provider == provider && m.model == model)
                {
                    return refuse("This model is not enabled on the desktop.");
                }
                thread.summary.model = Some(format!("{provider}:{model}"));
            }
            ThreadAction::SetThinkingLevel { level } => {
                if !Self::demo_levels().contains(&level) {
                    return refuse("Unknown thinking level.");
                }
                thread.summary.thinking_level = Some(level);
            }
            ThreadAction::Send { .. } if running => {
                return refuse("The thread is running. Steer or queue instead.");
            }
            ThreadAction::Steer { .. } | ThreadAction::Queue { .. } | ThreadAction::Stop
                if !running =>
            {
                return refuse("The thread is not running.");
            }
            ThreadAction::Send { text, .. } => {
                let index = first_new + 1;
                thread.entries.push(TranscriptEntry {
                    index: first_new,
                    kind: EntryKind::User,
                    text,
                    streaming: false,
                    question: None,
                    images: Vec::new(),
                    tool: None,
                    worked_ms: None,
                    decision: None,
                });
                thread.entries.push(TranscriptEntry {
                    index,
                    kind: EntryKind::Assistant,
                    text: String::new(),
                    streaming: true,
                    question: None,
                    images: Vec::new(),
                    tool: None,
                    worked_ms: None,
                    decision: None,
                });
                thread.stream = Some(Stream {
                    index,
                    words: words(),
                    next: 0,
                });
                thread.summary.status = ThreadStatus::Running;
                thread.summary.needs_you = false;
            }
            ThreadAction::Steer { text, .. } => {
                thread.entries.push(TranscriptEntry {
                    index: first_new,
                    kind: EntryKind::User,
                    text,
                    streaming: false,
                    question: None,
                    images: Vec::new(),
                    tool: None,
                    worked_ms: None,
                    decision: None,
                });
            }
            ThreadAction::Queue { text, .. } => {
                self.next_queued += 1;
                thread.queued.push(DemoQueued {
                    id: format!("dq{}", self.next_queued),
                    text,
                    can_edit: true,
                });
            }
            ThreadAction::Stop => {
                thread.queued.clear();
                if let Some(stream) = thread.stream.take() {
                    thread.entries[stream.index as usize].streaming = false;
                    from = stream.index;
                }
                thread.summary.status = ThreadStatus::Idle;
            }
        }
        let summary = thread.summary.clone();
        if sends
            && thread_id == RELEASE_LEAD
            && !self.release_confirmed
            && self.confirm_in.is_none()
        {
            self.confirm_in = Some(CONFIRM_TICKS);
        }
        let transcript = (self.open.as_deref() == Some(thread_id))
            .then(|| self.page_from(thread_id, from))
            .flatten();
        let mut change = self.change(vec![summary], transcript);
        if closed_card {
            self.card_open = false;
            if let Message::StateChange(change) = &mut change {
                change.cards = (self.open.as_deref() == Some(CARD_THREAD)).then(Vec::new);
            }
        }
        vec![
            Message::CommandResult {
                id,
                ok: true,
                error: None,
                thread: None,
                run: None,
            },
            change,
        ]
    }
}
