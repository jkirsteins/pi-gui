use crate::markdown;
use crate::merge_queue::queue_mark;
use crate::view::{
    BlockView, ModelMarkView, PauseActionView, PillView, ProjectView, StageBadgeView,
    StageToneView, ThreadIndicatorView, ThreadRow, ThreadStatusView,
};
use pi_client_core::thread_marks::{Facts, Mark, has_top_row, thread_mark};
use pi_remote_protocol::{
    Card, EntryKind, IntentKind, LimitLine, McpWait, MergeLane, PauseAction, Project,
    QueuedMessage, QuietKind, QuietMark, SectionPage, StateChange, StateSnapshot, TaskThread,
    ThreadIntent, ThreadPause, ThreadStatus, ThreadSummary, TranscriptEntry, WorkflowBoard,
};

use pi_client_core::thread_cache::{RECENT_THREADS, ThreadCache};
use pi_client_core::transcript::{Indexed, Transcript};
use std::collections::HashMap;

/// A row of the open thread's transcript, for the shared transcript store.
pub(crate) struct Row(pub TranscriptEntry);

impl Indexed for Row {
    fn index(&self) -> u32 {
        self.0.index
    }
}

/// The parsed blocks of a user or assistant entry, with the text and flag they came from.
pub(crate) struct CachedReply {
    text: String,
    streaming: bool,
    pub blocks: Vec<BlockView>,
}

/// The text of one section of a question record, loaded page by page.
pub(crate) struct SectionText {
    pub text: String,
    pub total: u32,
    pub in_flight: bool,
    /// Set once the whole text is held.
    pub blocks: Option<Vec<BlockView>>,
}

/// The next page to ask for: question id, section index, byte offset.
pub(crate) type SectionAsk = (String, u32, u32);

#[allow(
    clippy::struct_excessive_bools,
    reason = "each flag is one fact the last snapshot or session left behind"
)]
pub(crate) struct Mirror {
    pub projects: Vec<Project>,
    pub threads: Vec<ThreadSummary>,
    pub seq: u32,
    pub fresh: bool,
    pub resync_sent: bool,
    /// The open thread's rows, held by the shared client core.
    pub transcript: Transcript<Row>,
    /// The rows of the threads viewed before the open one: first index and rows.
    cache: ThreadCache<(u32, Vec<Row>)>,
    pub replies: HashMap<u32, CachedReply>,
    pub cards: Vec<Card>,
    /// The open thread's MCP waits, from its newest snapshot or change.
    pub mcp_waits: Vec<McpWait>,
    /// The open thread's queued messages, from its newest snapshot or change.
    pub queue: Vec<QueuedMessage>,
    /// The lanes of the merge queue, from the newest snapshot or change.
    pub merge_queue: Vec<MergeLane>,
    pub limits: Vec<LimitLine>,
    /// The open thread's intent, from its newest snapshot or change.
    pub intent: Option<ThreadIntent>,
    /// The text of the intent and its blocks, rendered once per text.
    pub intent_blocks: Option<(String, Vec<BlockView>)>,
    /// The open workflow thread's board, from its newest snapshot or change.
    pub workflow: Option<WorkflowBoard>,
    /// The blocks of each design approval's message: card id, message, blocks.
    pub approval_blocks: Vec<(String, String, Vec<BlockView>)>,
    /// A snapshot for the open thread arrived since it was opened, so changes may set its cards, intent and board.
    pub open_snapshot_seen: bool,
    /// A snapshot dropped an older page in flight: ask for it again.
    pub older_dropped: bool,
    /// The newest snapshot listed the open thread but carried no page for it.
    pub page_missing: bool,
    pub sections: HashMap<(String, u32), SectionText>,
}

impl Default for Mirror {
    fn default() -> Self {
        Self {
            projects: Vec::new(),
            threads: Vec::new(),
            seq: 0,
            fresh: false,
            resync_sent: false,
            transcript: Transcript::default(),
            cache: ThreadCache::new(RECENT_THREADS),
            replies: HashMap::new(),
            cards: Vec::new(),
            mcp_waits: Vec::new(),
            queue: Vec::new(),
            merge_queue: Vec::new(),
            limits: Vec::new(),
            intent: None,
            intent_blocks: None,
            workflow: None,
            approval_blocks: Vec::new(),
            open_snapshot_seen: false,
            older_dropped: false,
            page_missing: false,
            sections: HashMap::new(),
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum ChangeOutcome {
    Applied,
    Ignored,
    NeedsResync,
}

impl Mirror {
    /// A new session starts: the next snapshot is awaited and the first `subscribe` is already out.
    pub fn begin_session(&mut self) {
        self.fresh = false;
        self.resync_sent = true;
        self.transcript.cancel_older();
        self.transcript.unconfirm();
    }

    pub fn end_session(&mut self) {
        self.fresh = false;
        self.transcript.cancel_older();
    }

    /// The open thread.
    pub fn open(&self) -> Option<&str> {
        self.transcript.thread()
    }

    /// The open thread's entries, oldest first.
    pub fn entries(&self) -> impl Iterator<Item = &TranscriptEntry> {
        self.transcript.rows().iter().map(|row| &row.0)
    }

    pub fn open_thread(&mut self, thread: Option<String>) {
        let held = thread.as_deref().and_then(|t| self.cache.take(t));
        if let Some((left, start, rows)) = self.transcript.switch(thread, held) {
            self.cache.put(&left, (start, rows));
        }
        self.cards.clear();
        self.mcp_waits.clear();
        self.queue.clear();
        self.intent = None;
        self.workflow = None;
        self.open_snapshot_seen = false;
        self.sections.clear();
    }

    pub fn apply_snapshot(&mut self, snapshot: StateSnapshot) -> bool {
        let thread = snapshot.transcript.as_ref().map(|p| p.thread.as_str());
        if thread.is_some() && thread != self.open() {
            return false;
        }
        self.page_missing = snapshot.transcript.is_none()
            && self
                .open()
                .is_some_and(|open| snapshot.threads.iter().any(|t| t.id == open));
        if self.page_missing {
            self.transcript.unconfirm();
        }
        self.projects = snapshot.projects;
        self.threads = snapshot.threads;
        self.seq = snapshot.seq;
        self.fresh = true;
        self.resync_sent = false;
        self.cards = snapshot.cards;
        self.mcp_waits = snapshot.mcp_waits;
        self.queue = snapshot.queue;
        self.merge_queue = snapshot.merge_queue;
        self.limits = snapshot.limits;
        self.intent = snapshot.intent;
        self.workflow = snapshot.workflow;
        self.open_snapshot_seen = true;
        self.sections.retain(|_, s| s.blocks.is_some());
        if let Some(page) = snapshot.transcript {
            self.older_dropped = self.transcript.merge_page(
                &page.thread,
                page.start,
                page.entries.into_iter().map(Row).collect(),
            );
        }
        true
    }

    pub fn apply_change(&mut self, change: StateChange) -> ChangeOutcome {
        if self.resync_sent {
            return ChangeOutcome::Ignored;
        }
        if !self.fresh || change.base != self.seq {
            self.resync_sent = true;
            return ChangeOutcome::NeedsResync;
        }
        self.seq = change.seq;
        if let Some(projects) = change.projects {
            self.projects = projects;
        }
        for thread in change.threads {
            match self.threads.iter_mut().find(|t| t.id == thread.id) {
                Some(slot) => *slot = thread,
                None => self.threads.push(thread),
            }
        }
        self.threads
            .retain(|t| !change.removed_threads.contains(&t.id));
        if let Some(order) = change.thread_order {
            let mut ordered = Vec::with_capacity(self.threads.len());
            for id in &order {
                if let Some(at) = self.threads.iter().position(|t| &t.id == id) {
                    ordered.push(self.threads.remove(at));
                }
            }
            ordered.append(&mut self.threads);
            self.threads = ordered;
        }
        if let Some(cards) = change.cards.filter(|_| self.open_snapshot_seen) {
            self.cards = cards;
        }
        if let Some(waits) = change.mcp_waits.filter(|_| self.open_snapshot_seen) {
            self.mcp_waits = waits;
        }
        if let Some(queue) = change.queue.filter(|_| self.open_snapshot_seen) {
            self.queue = queue;
        }
        if let Some(merge_queue) = change.merge_queue {
            self.merge_queue = merge_queue;
        }
        if let Some(limits) = change.limits {
            self.limits = limits;
        }
        if let Some(intent) = change.intent.filter(|_| self.open_snapshot_seen) {
            self.intent = Some(intent);
        }
        if let Some(workflow) = change.workflow.filter(|_| self.open_snapshot_seen) {
            self.workflow = Some(workflow);
        }
        if let Some(page) = change.transcript {
            self.transcript.replace_from(
                &page.thread,
                page.start,
                page.entries.into_iter().map(Row).collect(),
            );
        }
        ChangeOutcome::Applied
    }

    /// Parses each user or assistant entry whose text or streaming flag changed, and forgets the blocks of gone entries.
    pub fn refresh_blocks(&mut self) {
        for entry in self.transcript.rows().iter().map(|row| &row.0) {
            if !matches!(entry.kind, EntryKind::Assistant | EntryKind::User) {
                continue;
            }
            let fresh = self
                .replies
                .get(&entry.index)
                .is_some_and(|r| r.text == entry.text && r.streaming == entry.streaming);
            if !fresh {
                self.replies.insert(
                    entry.index,
                    CachedReply {
                        text: entry.text.clone(),
                        streaming: entry.streaming,
                        blocks: markdown::render_entry(&entry.text, entry.streaming),
                    },
                );
            }
        }
        let rows = self.transcript.rows();
        self.replies.retain(|index, _| {
            rows.iter().map(|row| &row.0).any(|e| {
                e.index == *index && matches!(e.kind, EntryKind::Assistant | EntryKind::User)
            })
        });
    }

    /// Renders the intent's text when it changed, and forgets the blocks once there is no intent.
    pub fn refresh_intent_blocks(&mut self) {
        let Some(intent) = self.intent.as_ref().filter(|i| i.kind != IntentKind::Empty) else {
            self.intent_blocks = None;
            return;
        };
        if self.intent_blocks.as_ref().map(|(text, _)| text) != Some(&intent.text) {
            self.intent_blocks = Some((intent.text.clone(), markdown::render(&intent.text, false)));
        }
    }

    /// Renders each design approval's message once, and forgets the ones that are gone.
    pub fn refresh_workflow_blocks(&mut self) {
        let approvals = self.workflow.as_ref().map_or(&[][..], |w| &w.approvals[..]);
        let mut kept = Vec::with_capacity(approvals.len());
        for approval in approvals {
            let cached = self.approval_blocks.iter().position(|(card, message, _)| {
                *card == approval.card && *message == approval.message
            });
            kept.push(match cached {
                Some(at) => self.approval_blocks.swap_remove(at),
                None => (
                    approval.card.clone(),
                    approval.message.clone(),
                    markdown::render(&approval.message, false),
                ),
            });
        }
        self.approval_blocks = kept;
    }

    /// Marks the first section of each waiting record as in flight and returns the requests to send.
    pub fn auto_requests(&mut self) -> Vec<SectionAsk> {
        let mut asks = Vec::new();
        for entry in self.transcript.rows().iter().map(|row| &row.0) {
            let Some(question) = &entry.question else {
                continue;
            };
            let key = (question.id.clone(), 0);
            if question.outcome.is_none()
                && !question.sections.is_empty()
                && !self.sections.contains_key(&key)
            {
                self.sections.insert(key, SectionText::new());
                asks.push((question.id.clone(), 0, 0));
            }
        }
        asks
    }

    /// Whether to ask for section `section` of `question` now.
    pub fn request_section(&mut self, question: &str, section: u32) -> bool {
        let known = self.entries().any(|e| {
            e.question
                .as_ref()
                .is_some_and(|q| q.id == question && (section as usize) < q.sections.len())
        });
        let key = (question.to_owned(), section);
        if !known || self.sections.contains_key(&key) {
            return false;
        }
        self.sections.insert(key, SectionText::new());
        true
    }

    /// Joins a page asked for; returns the request for the next page when the text is not whole yet.
    #[allow(
        clippy::cast_possible_truncation,
        reason = "a section text is at most a few hundred KB, far below 2^32"
    )]
    pub fn apply_section_page(&mut self, page: SectionPage) -> Option<SectionAsk> {
        if self.open() != Some(page.thread.as_str()) {
            return None;
        }
        let key = (page.question, page.section);
        let section = self.sections.get_mut(&key)?;
        if !section.in_flight || page.offset as usize != section.text.len() {
            return None;
        }
        section.text.push_str(&page.text);
        section.total = page.total;
        let held = section.text.len();
        if held < page.total as usize {
            if page.text.is_empty() {
                self.sections.remove(&key);
                return None;
            }
            return Some((key.0, key.1, held as u32));
        }
        section.in_flight = false;
        section.blocks = Some(markdown::render_entry(&section.text, false));
        None
    }

    pub fn has_thread(&self, id: &str) -> bool {
        self.threads.iter().any(|t| t.id == id)
    }

    pub fn summary(&self, id: &str) -> Option<&ThreadSummary> {
        self.threads.iter().find(|t| t.id == id)
    }

    pub fn open_summary(&self) -> Option<&ThreadSummary> {
        let open = self.open()?;
        self.threads.iter().find(|t| t.id == open)
    }

    pub fn projects_view(&self) -> Vec<ProjectView> {
        self.projects
            .iter()
            .filter(|project| self.threads.iter().any(|t| t.project_id == project.id))
            .map(|project| ProjectView {
                id: project.id.clone(),
                name: project.name.clone(),
                icon: None,
                folded: false,
                active: 0,
                menu: None,
                pending: false,
                error: None,
                can_decide: false,
                threads: self
                    .threads
                    .iter()
                    .filter(|t| {
                        t.project_id == project.id
                            && has_top_row(t.task_lead.is_some(), t.workflow_thread.is_some())
                    })
                    .map(|t| ThreadRow {
                        id: t.id.clone(),
                        title: t.title.clone(),
                        status: status_view(t.status),
                        stage: t.stage.as_deref().map(stage_badge),
                        indicator: row_mark(t),
                        wakes_at: wakes_at(t.quiet_mark.as_ref()),
                        backlog_task: t.backlog_task.clone(),
                        workflow_progress: t.workflow_progress.clone(),
                        merge_status: t.merge_status.clone(),
                        disk_size: t.disk_size.as_ref().map(|size| format!("{size} on disk")),
                        queue_mark: queue_mark(&self.merge_queue, &t.id),
                        needs_you: t.needs_you,
                        can_archive: false,
                        archive_asks: false,
                        pause_action: t.pause_action.map(pause_action_view),
                    })
                    .collect(),
            })
            .collect()
    }

    /// The pills of the open thread's pill row, with the open thread selected.
    pub fn pills_view(&self) -> Vec<PillView> {
        let Some(open) = self.open_summary() else {
            return Vec::new();
        };
        let mut pills: Vec<(&TaskThread, bool)> = Vec::new();
        if open.task_threads.is_empty() && !open.workflow_threads.is_empty() {
            pills.extend(open.workflow_threads.iter().map(|p| (p, false)));
        } else {
            let lead = if open.task_threads.is_empty() {
                open.task_lead
                    .as_deref()
                    .and_then(|id| self.threads.iter().find(|t| t.id == id))
            } else {
                Some(open)
            };
            if let Some(lead) = lead {
                pills.extend(lead.task_threads.iter().map(|p| (p, p.id != lead.id)));
                for pill in &lead.workflow_threads {
                    if !pills.iter().any(|(p, _)| p.id == pill.id) {
                        pills.push((pill, false));
                    }
                }
            }
        }
        let workflow = open.workflow_thread.as_deref().map(|id| PillView {
            id: id.to_owned(),
            label: "Workflow".to_owned(),
            selected: false,
            indicator: self
                .threads
                .iter()
                .find(|t| t.id == id)
                .and_then(|t| t.workflow_threads.iter().find(|p| p.id == id))
                .map_or(ThreadIndicatorView::None, pill_mark),
            wakes_at: self
                .threads
                .iter()
                .find(|t| t.id == id)
                .and_then(|t| t.workflow_threads.iter().find(|p| p.id == id))
                .and_then(|p| wakes_at(p.quiet_mark.as_ref())),
            model_mark: None,
        });
        workflow
            .into_iter()
            .chain(pills.into_iter().map(|(pill, marked)| PillView {
                id: pill.id.clone(),
                label: pill.label.clone(),
                selected: pill.id == open.id,
                indicator: pill_mark(pill),
                wakes_at: wakes_at(pill.quiet_mark.as_ref()),
                model_mark: if marked {
                    model_mark(pill.provider.as_deref())
                } else {
                    None
                },
            }))
            .collect()
    }
}

impl SectionText {
    fn new() -> Self {
        Self {
            text: String::new(),
            total: 0,
            in_flight: true,
            blocks: None,
        }
    }
}

pub(crate) fn status_view(status: ThreadStatus) -> ThreadStatusView {
    match status {
        ThreadStatus::Idle => ThreadStatusView::Idle,
        ThreadStatus::Running => ThreadStatusView::Running,
        ThreadStatus::Failed => ThreadStatusView::Failed,
    }
}

/// What the desktop says about a row or a pill, as far as the phone has it.
#[allow(
    clippy::struct_excessive_bools,
    reason = "each flag is a separate fact"
)]
struct MarkFacts<'a> {
    needs_you: bool,
    status: ThreadStatus,
    ready: bool,
    rolled_up_running: bool,
    quiet: Option<&'a QuietMark>,
    pause: Option<ThreadPause>,
}

/// The shared mark for these facts. The phone has no slot or unseen fact.
fn shown_mark(facts: &MarkFacts<'_>) -> ThreadIndicatorView {
    let quiet = |rolled_up| match facts.quiet {
        Some(m) if m.rolled_up == rolled_up => match m.kind {
            QuietKind::Ci => Facts::CI,
            QuietKind::Sleeping => Facts::SLEEPING,
        },
        _ => 0,
    };
    let own = Facts(quiet(false))
        .with(Facts::QUESTION, facts.needs_you)
        .with(Facts::RUNNING, facts.status == ThreadStatus::Running)
        .with(Facts::READY, facts.ready)
        .with(Facts::FAILED, facts.status == ThreadStatus::Failed)
        .with(Facts::PAUSE, facts.pause.is_some())
        .with(Facts::PAUSING, facts.pause == Some(ThreadPause::Pausing))
        .with(
            Facts::PAUSE_DISK,
            facts.pause == Some(ThreadPause::PausedDisk),
        );
    let nested = Facts(quiet(true)).with(Facts::RUNNING, facts.rolled_up_running);
    let found = thread_mark(own, nested);
    match (found.mark, found.rolled_up) {
        (Mark::Waiting, _) => ThreadIndicatorView::Waiting,
        (Mark::Running, false) => ThreadIndicatorView::Running,
        (Mark::Running, true) => ThreadIndicatorView::RunningRolledUp,
        (Mark::Ready, _) => ThreadIndicatorView::Ready,
        (Mark::Ci, false) => ThreadIndicatorView::CiWaiting,
        (Mark::Ci, true) => ThreadIndicatorView::CiWaitingRolledUp,
        (Mark::Sleeping, false) => ThreadIndicatorView::Sleeping,
        (Mark::Sleeping, true) => ThreadIndicatorView::SleepingRolledUp,
        (Mark::Failed, _) => ThreadIndicatorView::Failed,
        (Mark::Pausing, _) => ThreadIndicatorView::Pausing,
        (Mark::UserPaused, _) => ThreadIndicatorView::Paused,
        // The phone gets no load or slot wait, so this is the disk pause. It never gets a stall.
        (Mark::Paused, _) => ThreadIndicatorView::PausedDisk,
        (Mark::Stalled | Mark::Slot | Mark::Unseen | Mark::None, _) => ThreadIndicatorView::None,
    }
}

pub(crate) fn row_mark(t: &ThreadSummary) -> ThreadIndicatorView {
    shown_mark(&MarkFacts {
        needs_you: t.needs_you,
        status: t.status,
        ready: t
            .stage
            .as_deref()
            .is_some_and(|s| s.eq_ignore_ascii_case("ready")),
        rolled_up_running: t.rolled_up_running,
        quiet: t.quiet_mark.as_ref(),
        pause: t.pause,
    })
}

fn pause_action_view(action: PauseAction) -> PauseActionView {
    match action {
        PauseAction::Pause => PauseActionView::Pause,
        PauseAction::Resume => PauseActionView::Resume,
        PauseAction::ResumeAnyway => PauseActionView::ResumeAnyway,
    }
}

fn wakes_at(mark: Option<&QuietMark>) -> Option<String> {
    mark.and_then(|m| m.wakes_at.clone())
}

fn model_mark(provider: Option<&str>) -> Option<ModelMarkView> {
    provider.map(|p| match p {
        "anthropic" | "claude-bridge" => ModelMarkView::Claude,
        "openai" | "openai-codex" => ModelMarkView::Openai,
        _ => ModelMarkView::Generic,
    })
}

/// The mark of a pill. A pill has no ready mark.
fn pill_mark(p: &TaskThread) -> ThreadIndicatorView {
    shown_mark(&MarkFacts {
        needs_you: p.needs_you,
        status: p.status,
        ready: false,
        rolled_up_running: p.rolled_up_running,
        quiet: p.quiet_mark.as_ref(),
        pause: None,
    })
}

fn stage_badge(stage: &str) -> StageBadgeView {
    let lower = stage.to_ascii_lowercase();
    let label = if lower == "pr" {
        "PR".to_owned()
    } else {
        let mut chars = lower.chars();
        chars
            .next()
            .map(|c| c.to_uppercase().chain(chars).collect())
            .unwrap_or_default()
    };
    let tone = match lower.as_str() {
        "done" => StageToneView::Done,
        "merged" => StageToneView::Merged,
        "closed" => StageToneView::Closed,
        _ => StageToneView::Neutral,
    };
    StageBadgeView { label, tone }
}
