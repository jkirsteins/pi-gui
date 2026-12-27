use crate::markdown;
use crate::view::{
    BlockView, EntryKindView, EntryView, ModelMarkView, PillView, ProjectView, StageBadgeView,
    StageToneView, ThreadIndicatorView, ThreadRow, ThreadStatusView,
};
use pi_remote_protocol::{
    Card, EntryKind, IntentKind, LimitLine, MergeLane, Project, QueuedMessage, QuietKind,
    QuietMark, SectionPage, StateChange, StateSnapshot, TaskThread, ThreadIntent, ThreadStatus,
    ThreadSummary, TranscriptEntry, WorkflowBoard,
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
                        blocks: markdown::render(&entry.text, entry.streaming),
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
        section.blocks = Some(markdown::render(&section.text, false));
        None
    }

    pub fn has_thread(&self, id: &str) -> bool {
        self.threads.iter().any(|t| t.id == id)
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
                            && t.task_lead.is_none()
                            && t.workflow_thread.is_none()
                    })
                    .map(|t| ThreadRow {
                        id: t.id.clone(),
                        title: t.title.clone(),
                        status: status_view(t.status),
                        stage: t.stage.as_deref().map(stage_badge),
                        indicator: indicator(t),
                        wakes_at: wakes_at(t.quiet_mark.as_ref()),
                        backlog_task: t.backlog_task.clone(),
                        workflow_progress: t.workflow_progress.clone(),
                        merge_status: t.merge_status.clone(),
                        needs_you: t.needs_you,
                        can_archive: false,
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
                .map_or(ThreadIndicatorView::None, pill_indicator),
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
                indicator: pill_indicator(pill),
                wakes_at: wakes_at(pill.quiet_mark.as_ref()),
                model_mark: if marked {
                    model_mark(pill.provider.as_deref())
                } else {
                    None
                },
            }))
            .collect()
    }

    pub fn entries_view(&self) -> Vec<EntryView> {
        self.entries()
            .filter_map(|e| {
                let kind = match e.kind {
                    EntryKind::User => EntryKindView::User,
                    EntryKind::Assistant => EntryKindView::Assistant,
                    EntryKind::Tool => EntryKindView::Tool,
                    EntryKind::Question | EntryKind::Decision => return None,
                };
                Some(EntryView {
                    index: e.index,
                    kind,
                    text: e.text.clone(),
                    streaming: e.streaming,
                })
            })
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

fn indicator(t: &ThreadSummary) -> ThreadIndicatorView {
    let ready = t
        .stage
        .as_deref()
        .is_some_and(|s| s.eq_ignore_ascii_case("ready"));
    if t.needs_you {
        ThreadIndicatorView::Waiting
    } else if t.status == ThreadStatus::Running {
        ThreadIndicatorView::Running
    } else if ready {
        ThreadIndicatorView::Ready
    } else if t.rolled_up_running {
        ThreadIndicatorView::RunningRolledUp
    } else if let Some(mark) = quiet_indicator(t.quiet_mark.as_ref()) {
        mark
    } else if t.status == ThreadStatus::Failed {
        ThreadIndicatorView::Failed
    } else {
        ThreadIndicatorView::None
    }
}

fn quiet_indicator(mark: Option<&QuietMark>) -> Option<ThreadIndicatorView> {
    mark.map(|m| match (m.kind, m.rolled_up) {
        (QuietKind::Ci, false) => ThreadIndicatorView::CiWaiting,
        (QuietKind::Ci, true) => ThreadIndicatorView::CiWaitingRolledUp,
        (QuietKind::Sleeping, false) => ThreadIndicatorView::Sleeping,
        (QuietKind::Sleeping, true) => ThreadIndicatorView::SleepingRolledUp,
    })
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

fn pill_indicator(p: &TaskThread) -> ThreadIndicatorView {
    if p.needs_you {
        ThreadIndicatorView::Waiting
    } else if p.status == ThreadStatus::Running {
        ThreadIndicatorView::Running
    } else if p.rolled_up_running {
        ThreadIndicatorView::RunningRolledUp
    } else if let Some(mark) = quiet_indicator(p.quiet_mark.as_ref()) {
        mark
    } else if p.status == ThreadStatus::Failed {
        ThreadIndicatorView::Failed
    } else {
        ThreadIndicatorView::None
    }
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
