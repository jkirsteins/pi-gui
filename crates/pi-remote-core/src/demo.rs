use pi_remote_protocol::{
    EntryKind, Message, Project, StateChange, StateSnapshot, ThreadAction, ThreadStatus,
    ThreadSummary, TranscriptEntry, TranscriptPage,
};

const PAGE: u32 = 20;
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
    queued: Vec<String>,
}

/// A simulated desktop: it speaks the projection messages of the protocol crate.
pub(crate) struct DemoHost {
    seq: u32,
    projects: Vec<Project>,
    threads: Vec<DemoThread>,
    open: Option<String>,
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
        needs_you,
    }
}

fn entry(index: u32, kind: EntryKind, text: &str) -> TranscriptEntry {
    TranscriptEntry {
        index,
        kind,
        text: text.into(),
        streaming: false,
        question: None,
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
            }
        })
        .collect()
}

fn words() -> Vec<String> {
    REPLY.split(' ').map(str::to_owned).collect()
}

impl DemoHost {
    pub fn new() -> Self {
        let mut running = history(44);
        let reply = words();
        running.push(TranscriptEntry {
            index: 44,
            kind: EntryKind::Assistant,
            text: reply[..WORDS_PER_TICK * 2].join(" "),
            streaming: true,
            question: None,
        });
        let thread = |summary, entries, stream| DemoThread {
            summary,
            entries,
            stream,
            queued: Vec::new(),
        };
        Self {
            seq: 0,
            projects: vec![
                Project {
                    id: "demo-pi-gui".into(),
                    name: "pi-gui".into(),
                },
                Project {
                    id: "demo-website".into(),
                    name: "website".into(),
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
                    history(6),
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
                            "The form posts to an old endpoint, so the server answers 404.",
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
                    history(4),
                    None,
                ),
            ],
            open: None,
        }
    }

    pub fn handle(&mut self, message: Message) -> Vec<Message> {
        match message {
            Message::Subscribe { thread } => {
                self.open = thread;
                self.seq += 1;
                vec![Message::StateSnapshot(StateSnapshot {
                    seq: self.seq,
                    projects: self.projects.clone(),
                    threads: self.threads.iter().map(|t| t.summary.clone()).collect(),
                    transcript: self.open.as_deref().and_then(|id| self.latest_page(id)),
                    cards: Vec::new(),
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
            Message::Command { id, thread, action } => self.command(id, &thread, action),
            _ => Vec::new(),
        }
    }

    pub fn tick(&mut self) -> Vec<Message> {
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
                    let text = thread.queued.remove(0);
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
                    });
                    thread.entries.push(TranscriptEntry {
                        index: next + 1,
                        kind: EntryKind::Assistant,
                        text: String::new(),
                        streaming: true,
                        question: None,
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

    fn change(
        &mut self,
        threads: Vec<ThreadSummary>,
        transcript: Option<TranscriptPage>,
    ) -> Message {
        let base = self.seq;
        self.seq += 1;
        Message::StateChange(StateChange {
            seq: self.seq,
            base,
            projects: None,
            threads,
            removed_threads: Vec::new(),
            thread_order: None,
            transcript,
            cards: None,
        })
    }

    fn command(&mut self, id: String, thread_id: &str, action: ThreadAction) -> Vec<Message> {
        let refuse = |error: &str| {
            vec![Message::CommandResult {
                id: id.clone(),
                ok: false,
                error: Some(error.to_owned()),
            }]
        };
        let Some(thread) = self.threads.iter_mut().find(|t| t.summary.id == thread_id) else {
            return refuse("Unknown thread.");
        };
        let running = thread.summary.status == ThreadStatus::Running;
        #[allow(
            clippy::cast_possible_truncation,
            reason = "a demo transcript never holds 2^32 entries"
        )]
        let first_new = thread.entries.len() as u32;
        let mut from = first_new;
        match action {
            ThreadAction::Answer { .. } | ThreadAction::Dismiss { .. } => {
                return refuse("Not supported in the demo.");
            }
            ThreadAction::Send { .. } if running => {
                return refuse("The thread is running. Steer or queue instead.");
            }
            ThreadAction::Steer { .. } | ThreadAction::Queue { .. } | ThreadAction::Stop
                if !running =>
            {
                return refuse("The thread is not running.");
            }
            ThreadAction::Send { text } => {
                let index = first_new + 1;
                thread.entries.push(TranscriptEntry {
                    index: first_new,
                    kind: EntryKind::User,
                    text,
                    streaming: false,
                    question: None,
                });
                thread.entries.push(TranscriptEntry {
                    index,
                    kind: EntryKind::Assistant,
                    text: String::new(),
                    streaming: true,
                    question: None,
                });
                thread.stream = Some(Stream {
                    index,
                    words: words(),
                    next: 0,
                });
                thread.summary.status = ThreadStatus::Running;
                thread.summary.needs_you = false;
            }
            ThreadAction::Steer { text } => {
                thread.entries.push(TranscriptEntry {
                    index: first_new,
                    kind: EntryKind::User,
                    text,
                    streaming: false,
                    question: None,
                });
            }
            ThreadAction::Queue { text } => thread.queued.push(text),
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
        let transcript = (self.open.as_deref() == Some(thread_id))
            .then(|| self.page_from(thread_id, from))
            .flatten();
        vec![
            Message::CommandResult {
                id,
                ok: true,
                error: None,
            },
            self.change(vec![summary], transcript),
        ]
    }
}
