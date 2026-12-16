use crate::markdown;
use crate::view::{BlockView, EntryKindView, EntryView, ProjectView, ThreadRow, ThreadStatusView};
use pi_remote_protocol::{
    EntryKind, Project, StateChange, StateSnapshot, ThreadStatus, ThreadSummary, TranscriptEntry,
    TranscriptPage,
};

use std::collections::HashMap;

/// The parsed blocks of an assistant entry, with the text and flag they came from.
pub(crate) struct CachedReply {
    text: String,
    streaming: bool,
    pub blocks: Vec<BlockView>,
}

#[derive(Default)]
pub(crate) struct Mirror {
    pub projects: Vec<Project>,
    pub threads: Vec<ThreadSummary>,
    pub seq: u32,
    pub fresh: bool,
    pub resync_sent: bool,
    pub open: Option<String>,
    pub start: u32,
    pub entries: Vec<TranscriptEntry>,
    /// The `before` value of the one older-page request in flight.
    pub older_in_flight: Option<u32>,
    pub replies: HashMap<u32, CachedReply>,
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
        self.older_in_flight = None;
    }

    pub fn end_session(&mut self) {
        self.fresh = false;
        self.older_in_flight = None;
    }

    pub fn open_thread(&mut self, thread: Option<String>) {
        self.open = thread;
        self.start = 0;
        self.entries.clear();
        self.older_in_flight = None;
    }

    pub fn apply_snapshot(&mut self, snapshot: StateSnapshot) {
        self.projects = snapshot.projects;
        self.threads = snapshot.threads;
        self.seq = snapshot.seq;
        self.fresh = true;
        self.resync_sent = false;
        self.older_in_flight = None;
        self.start = 0;
        self.entries.clear();
        if let Some(page) = snapshot.transcript {
            self.apply_transcript(page);
        }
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
        if let Some(page) = change.transcript {
            self.apply_transcript(page);
        }
        ChangeOutcome::Applied
    }

    fn apply_transcript(&mut self, page: TranscriptPage) {
        if self.open.as_deref() != Some(page.thread.as_str()) {
            return;
        }
        self.entries.retain(|e| e.index < page.start);
        self.entries.extend(page.entries);
        self.start = self.entries.first().map_or(page.start, |e| e.index);
    }

    /// Parses each assistant entry whose text or streaming flag changed, and forgets replies of gone entries.
    pub fn refresh_replies(&mut self) {
        for entry in &self.entries {
            if entry.kind != EntryKind::Assistant {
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
        let entries = &self.entries;
        self.replies.retain(|index, _| {
            entries
                .iter()
                .any(|e| e.index == *index && e.kind == EntryKind::Assistant)
        });
    }

    /// The `before` index to ask for, when older entries can be requested now.
    pub fn older_request(&mut self, can_ask: bool) -> Option<(String, u32)> {
        let thread = self.open.clone()?;
        if !can_ask
            || self.start == 0
            || self.older_in_flight.is_some()
            || !self.has_thread(&thread)
        {
            return None;
        }
        self.older_in_flight = Some(self.start);
        Some((thread, self.start))
    }

    #[allow(
        clippy::cast_possible_truncation,
        reason = "a transcript page holds at most a few hundred entries, far below 2^32"
    )]
    pub fn apply_page(&mut self, page: TranscriptPage) {
        let end = page.start + page.entries.len() as u32;
        if self.open.as_deref() != Some(page.thread.as_str()) || self.older_in_flight != Some(end) {
            return;
        }
        self.older_in_flight = None;
        if page.start >= self.start || page.start + (page.entries.len() as u32) < self.start {
            return;
        }
        let mut entries: Vec<_> = page
            .entries
            .into_iter()
            .filter(|e| e.index < self.start)
            .collect();
        entries.append(&mut self.entries);
        self.entries = entries;
        self.start = page.start;
    }

    pub fn has_thread(&self, id: &str) -> bool {
        self.threads.iter().any(|t| t.id == id)
    }

    pub fn open_summary(&self) -> Option<&ThreadSummary> {
        let open = self.open.as_deref()?;
        self.threads.iter().find(|t| t.id == open)
    }

    pub fn projects_view(&self) -> Vec<ProjectView> {
        self.projects
            .iter()
            .map(|project| ProjectView {
                id: project.id.clone(),
                name: project.name.clone(),
                threads: self
                    .threads
                    .iter()
                    .filter(|t| t.project_id == project.id)
                    .map(|t| ThreadRow {
                        id: t.id.clone(),
                        title: t.title.clone(),
                        status: status_view(t.status),
                        stage: t.stage.clone(),
                        backlog_task: t.backlog_task.clone(),
                        needs_you: t.needs_you,
                    })
                    .collect(),
            })
            .collect()
    }

    pub fn entries_view(&self) -> Vec<EntryView> {
        self.entries
            .iter()
            .filter_map(|e| {
                let kind = match e.kind {
                    EntryKind::User => EntryKindView::User,
                    EntryKind::Assistant => EntryKindView::Assistant,
                    EntryKind::Tool => EntryKindView::Tool,
                    EntryKind::Question => return None,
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

pub(crate) fn status_view(status: ThreadStatus) -> ThreadStatusView {
    match status {
        ThreadStatus::Idle => ThreadStatusView::Idle,
        ThreadStatus::Running => ThreadStatusView::Running,
        ThreadStatus::Failed => ThreadStatusView::Failed,
    }
}
