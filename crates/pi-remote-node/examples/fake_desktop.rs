//! A fake desktop for the iPhone UI tests: relay and desktop in one, over plain `ws://` on 127.0.0.1.
//!
//! It prints one line, the pairing for `PI_TEST_LEGACY_PAIRING`, and ends when its stdin closes.
//! Every connection starts from the same threads, so a test never sees what another test sent.
//! A sent "hold me" is answered after 3 seconds, "refuse me" is refused once and "change me" always.
//! "running" pauses and resumes; "idle-2" stays pausing and "idle-3" paused by a full disk.

use data_encoding::{BASE64, BASE64URL_NOPAD};
use pi_remote_protocol::{
    ArchivedTask, BaseFolder, DeviceRegistry, EntryKind, LimitLine, LimitTone, Message,
    ModelChoice, PauseAction, Project, ProjectAction, SUPPORTED_VERSIONS, Session, StateSnapshot,
    StaticKeypair, TaskThread, ThreadAction, ThreadPause, ThreadStatus, ThreadSummary,
    TranscriptEntry, TranscriptPage, respond,
};
use std::io::Read;
use std::net::{TcpListener, TcpStream};
use tungstenite::{Message as Frame, WebSocket};

const DESKTOP_KEY: [u8; 32] = [9; 32];
const PHONE_KEY: [u8; 32] = [7; 32];

/// The archive the fake desktop answers with: a subtask with a closing report and a plain thread.
fn archived_tasks() -> Vec<ArchivedTask> {
    vec![
                    ArchivedTask {
                        thread: "archived-1".into(),
                        title: "[Done] TASK-22: Teal icon".into(),
                        project: "project".into(),
                        epic: Some("TASK-20: New look".into()),
                        archived_at: "2027-01-01T10:00:00.000Z".into(),
                        summary: Some("11 h 48 min - 38 GB".into()),
                        report: vec![
                            "Task closed after 11 h 48 min.".into(),
                            "Time per stage, by the clock and with waiting: discuss 1 h 30 min, build 3 h 35 min".into(),
                            "Models: claude-opus-5-6, claude-sonnet-5-6, in 4 threads".into(),
                            "Disk space freed: 38 GB".into(),
                        ],
                        cleanup: Some("Deleted three simulators.".into()),
                    },
                    ArchivedTask {
                        thread: "archived-2".into(),
                        title: "Notes on the lobby".into(),
                        project: "project".into(),
                        epic: None,
                        archived_at: "2026-12-30T09:00:00.000Z".into(),
                        summary: None,
                        report: Vec::new(),
                        cleanup: None,
                    },
                ]
}

fn main() {
    let listener = TcpListener::bind("127.0.0.1:0").expect("a free port");
    let port = listener.local_addr().expect("the listener is bound").port();
    let pairing = serde_json::json!({
        "relay_url": format!("ws://127.0.0.1:{port}"),
        "room_id": "fake-desktop",
        "phone_id": "fake-phone",
        "desktop_key": StaticKeypair::from_private(DESKTOP_KEY).public,
        "phone_key": BASE64URL_NOPAD.encode(&PHONE_KEY),
        "relay_key": "Dev",
    });
    println!("{}", BASE64.encode(pairing.to_string().as_bytes()));
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            std::thread::spawn(move || {
                if let Err(e) = serve(stream) {
                    eprintln!("closed: {e}");
                }
            });
        }
    });
    std::io::stdin().read_to_end(&mut Vec::new()).ok();
}

fn serve(stream: TcpStream) -> Result<(), tungstenite::Error> {
    // A connection that closes before the WebSocket handshake is only a probe.
    let Ok(mut socket) = tungstenite::accept(stream) else {
        return Ok(());
    };
    socket.send(Frame::text(r#"{"type":"challenge","nonce":"n"}"#))?;
    let mut desktop = Desktop::new();
    let mut session = None;
    loop {
        match socket.read()? {
            Frame::Text(text) if text.as_str() == "ping" => socket.send(Frame::text("pong"))?,
            // The only other text is the phone's proof, which this program does not check.
            Frame::Text(_) => {
                socket.send(Frame::text(r#"{"type":"presence","desktop":"online"}"#))?;
            }
            Frame::Binary(bytes) => match &mut session {
                None => session = Some(handshake(&mut socket, &bytes)?),
                Some(session) => {
                    let message = session.decrypt(&bytes).expect("a frame of the phone");
                    for answer in desktop.answer(message) {
                        socket.send(Frame::binary(session.encrypt(&answer).expect("encrypts")))?;
                    }
                }
            },
            _ => {}
        }
    }
}

fn handshake(
    socket: &mut WebSocket<TcpStream>,
    first: &[u8],
) -> Result<Session, tungstenite::Error> {
    let phone = StaticKeypair::from_private(PHONE_KEY).public;
    let mut registry: DeviceRegistry = serde_json::from_value(
        serde_json::json!({ "known": [phone], "revoked": [], "pairings": [] }),
    )
    .expect("a registry with the phone");
    let mut seed = [0; 32];
    std::fs::File::open("/dev/urandom")
        .and_then(|mut f| f.read_exact(&mut seed))
        .expect("randomness");
    let response = respond(
        &StaticKeypair::from_private(DESKTOP_KEY),
        SUPPORTED_VERSIONS,
        &mut registry,
        0,
        seed,
        first,
    );
    socket.send(Frame::binary(response.reply.expect("a handshake reply")))?;
    Ok(response.outcome.expect("the phone is known").session)
}

struct Desktop {
    seq: u32,
    open: Option<String>,
    transcript: Vec<TranscriptEntry>,
    refused: bool,
    held: Option<String>,
    paused: bool,
    /// The project of the thread the phone started.
    started: Option<String>,
    /// The ids of the projects the phone removed.
    removed: Vec<String>,
}

impl Desktop {
    fn new() -> Self {
        let mut transcript = Vec::new();
        for i in 0..6 {
            let (kind, text) = if i % 2 == 0 {
                (EntryKind::User, "Question")
            } else {
                (EntryKind::Assistant, "Answer")
            };
            transcript.push(entry(i, kind, &format!("{text} {i}"), None));
        }
        Self {
            seq: 0,
            open: None,
            transcript,
            refused: false,
            held: None,
            paused: false,
            started: None,
            removed: Vec::new(),
        }
    }

    fn answer(&mut self, message: Message) -> Vec<Message> {
        match message {
            Message::Subscribe { thread } => {
                self.open = thread;
                vec![self.snapshot()]
            }
            Message::Command {
                id,
                action: ThreadAction::Send { text, .. },
                ..
            } => self.send(id, &text),
            Message::StartThread { id, project, .. } => {
                // Long enough for a test to look at the sheet while the start is pending.
                std::thread::sleep(std::time::Duration::from_secs(5));
                self.started = Some(project);
                let result = Message::CommandResult {
                    id,
                    ok: true,
                    error: None,
                    thread: Some("started".into()),
                    run: None,
                };
                vec![result, self.snapshot()]
            }
            Message::ProjectCommand {
                id,
                project,
                action: ProjectAction::Remove,
            } => {
                self.removed.push(project);
                let result = Message::CommandResult {
                    id,
                    ok: true,
                    error: None,
                    thread: None,
                    run: None,
                };
                vec![result, self.snapshot()]
            }
            Message::Command {
                id,
                action: action @ (ThreadAction::Pause | ThreadAction::Resume),
                ..
            } => {
                self.paused = action == ThreadAction::Pause;
                let result = Message::CommandResult {
                    id,
                    ok: true,
                    error: None,
                    thread: None,
                    run: None,
                };
                vec![result, self.snapshot()]
            }
            Message::ImageRequest {
                thread,
                image,
                attempt,
                ..
            } => {
                let bytes = include_bytes!("../../../apps/desktop/resources/icon.png");
                vec![Message::ImagePage(pi_remote_protocol::ImagePage {
                    thread,
                    image,
                    offset: 0,
                    total: u32::try_from(bytes.len()).expect("a small icon"),
                    data: BASE64.encode(bytes),
                    attempt,
                })]
            }
            Message::ThreadModelOptionsRequest { thread } => vec![Message::ThreadModelOptions {
                thread,
                models: vec![ModelChoice {
                    provider: "anthropic".into(),
                    model: "claude-opus-5-6".into(),
                    label: "Claude Opus 5.6".into(),
                }],
                thinking_levels: vec!["low".into(), "high".into()],
            }],
            Message::ArchiveRequest => vec![Message::ArchiveList {
                tasks: archived_tasks(),
            }],
            Message::NewProjectOptionsRequest => vec![Message::NewProjectOptions {
                folders: vec![BaseFolder {
                    path: "/projects".into(),
                    projects: Vec::new(),
                    project_count: 0,
                }],
            }],
            _ => Vec::new(),
        }
    }

    fn send(&mut self, id: String, text: &str) -> Vec<Message> {
        if text == "change me" || (text == "refuse me" && !self.refused) {
            self.refused |= text == "refuse me";
            return vec![Message::CommandResult {
                id,
                ok: false,
                error: Some("No API key".into()),
                thread: None,
                run: None,
            }];
        }
        if text == "hold for the next" {
            self.held = Some(id);
            return Vec::new();
        }
        if let Some(held) = self.held.take() {
            let mut out = self.accept(held, "hold for the next");
            out.extend(self.accept(id, text));
            return out;
        }
        if text == "hold me" {
            std::thread::sleep(std::time::Duration::from_secs(3));
        }
        self.accept(id, text)
    }

    fn accept(&mut self, id: String, text: &str) -> Vec<Message> {
        let index = u32::try_from(self.transcript.len()).expect("a short transcript");
        // The phone shows its message as waiting until an entry carries the command's id.
        self.transcript
            .push(entry(index, EntryKind::User, text, Some(id.clone())));
        let result = Message::CommandResult {
            id,
            ok: true,
            error: None,
            thread: None,
            run: None,
        };
        vec![result, self.snapshot()]
    }

    fn snapshot(&mut self) -> Message {
        self.seq += 1;
        let mut threads = vec![
            thread("running", "project", "Running thread"),
            thread("waiting", "project", "Waiting thread"),
        ];
        if self.paused {
            threads[0].pause = Some(ThreadPause::Paused);
            threads[0].pause_action = Some(PauseAction::Resume);
        } else {
            threads[0].status = ThreadStatus::Running;
            threads[0].pause_action = Some(PauseAction::Pause);
        }
        threads[1].needs_you = true;
        threads.extend(
            (1..=30).map(|i| thread(&format!("idle-{i}"), "project", &format!("Thread {i}"))),
        );
        for t in &mut threads {
            if t.id == "idle-2" {
                t.pause = Some(ThreadPause::Pausing);
            } else if t.id == "idle-3" {
                t.pause = Some(ThreadPause::PausedDisk);
                t.pause_action = Some(PauseAction::ResumeAnyway);
            } else if t.id == "idle-4" {
                t.disk_size = Some("38 GB".into());
            } else if t.id == "idle-1" {
                t.model = Some("anthropic:claude-opus-5-6".into());
                t.thinking_level = Some("high".into());
                t.task_threads = [
                    ("idle-1", "Lead"),
                    ("worker", "Implementer"),
                    ("plain-worker", "Reviewer"),
                ]
                .map(|(id, label)| pill(id, label))
                .to_vec();
            }
        }
        for id in ["worker", "plain-worker"] {
            let mut worker = thread(id, "project", id);
            worker.task_lead = Some("idle-1".into());
            if id == "worker" {
                worker.model = Some("anthropic:claude-opus-5-6".into());
                worker.thinking_level = Some("high".into());
            }
            threads.push(worker);
        }
        threads.push(thread("beta-1", "beta", "Beta thread"));
        threads.push(thread("gamma-1", "gamma", "Gamma thread"));
        if let Some(project) = &self.started {
            threads.insert(
                0,
                thread("started", project, &format!("Started in {project}")),
            );
        }
        let mut projects = ["Alpha", "Beta", "Gamma", "Delta", "Project"]
            .map(project)
            .to_vec();
        projects.retain(|p| !self.removed.contains(&p.id));
        threads.retain(|t| !self.removed.contains(&t.project_id));
        Message::StateSnapshot(StateSnapshot {
            seq: self.seq,
            projects,
            threads,
            transcript: self.open.clone().map(|thread| TranscriptPage {
                thread,
                start: 0,
                entries: self.transcript.clone(),
            }),
            cards: Vec::new(),
            mcp_waits: Vec::new(),
            queue: Vec::new(),
            merge_queue: Vec::new(),
            limits: vec![LimitLine {
                tone: LimitTone::Error,
                title: "Disk almost full: 8.0 GB free".into(),
                detail: "Running threads were stopped. Nothing new starts until 12 GB is free. Free up space on your Mac.".into(),
            }],
            intent: None,
            workflow: None,
        })
    }
}

fn project(name: &str) -> Project {
    Project {
        id: name.to_lowercase(),
        name: name.into(),
        offers_worktree: false,
        offers_process: false,
        icon: (name == "Beta" || name == "Delta").then(|| "i".into()),
        offers_run: false,
        offers_remove_worktree: false,
    }
}

fn thread(id: &str, project: &str, title: &str) -> ThreadSummary {
    serde_json::from_value(serde_json::json!({ "id": id, "project_id": project, "title": title, "status": "idle", "needs_you": false })).expect("a thread")
}

fn pill(id: &str, label: &str) -> TaskThread {
    serde_json::from_value(
        serde_json::json!({ "id": id, "label": label, "status": "idle", "needs_you": false }),
    )
    .expect("a pill")
}

fn entry(index: u32, kind: EntryKind, text: &str, message_id: Option<String>) -> TranscriptEntry {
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
        message_id,
    }
}
