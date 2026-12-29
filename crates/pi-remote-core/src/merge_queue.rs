//! The merge queue the desktop sends: its lanes, the open thread's place, and the two actions.

use crate::app::{Cmd, Model};
use crate::connection::NOT_CONFIRMED;
use crate::view::{
    ConnectionView, MergeActivityView, MergeChipKindView, MergeChipView, MergeEntryView,
    MergeLaneView, MergePlaceView, MergeQueueRowView, QueueMarkView,
};
use crux_core::Command;
use pi_client_core::merge_queue::{ChipKind, Entry, Lane, Place, RowState, mark};
use pi_remote_protocol::{
    MERGE_QUEUE_SINCE_VERSION, MergeActivity, MergeEntry, MergeLane, Message, ThreadAction,
};

/// A merge queue command sent and not answered yet.
pub(crate) struct PendingMergeCommand {
    pub id: String,
}

/// A task with no place in its lane's order is being fixed.
fn fixing(entry: &MergeEntry) -> bool {
    entry.position.is_none()
}

/// The task as the shared client core counts it.
fn counted(entry: &MergeEntry) -> Entry {
    Entry {
        head: entry.head,
        fixing: fixing(entry),
    }
}

fn chip_kind_view(kind: ChipKind) -> MergeChipKindView {
    match kind {
        ChipKind::Paused => MergeChipKindView::Paused,
        ChipKind::Merging => MergeChipKindView::Merging,
        ChipKind::Waiting => MergeChipKindView::Waiting,
        ChipKind::Fixing => MergeChipKindView::Fixing,
    }
}

/// The queue mark of a thread that is in one of the lanes, by the shared client core's rule.
pub(crate) fn queue_mark(lanes: &[MergeLane], thread: &str) -> Option<QueueMarkView> {
    let entry = lanes
        .iter()
        .flat_map(|lane| lane.entries.iter())
        .find(|entry| entry.thread == thread)?;
    let place = Place {
        fixing: fixing(entry),
        head: entry.head,
        position: entry.position,
    };
    let mark = mark(&place, "");
    Some(QueueMarkView {
        text: mark.text,
        attention: mark.attention,
    })
}

impl Model {
    /// The Merge queue row: the shared client core's summary of the lanes, and whether it is open.
    pub(crate) fn merge_queue_row_view(&self) -> MergeQueueRowView {
        let lanes: Vec<Lane> = self
            .mirror
            .merge_queue
            .iter()
            .map(|lane| Lane {
                paused: lane.activity == MergeActivity::Paused,
                entries: lane.entries.iter().map(counted).collect(),
            })
            .collect();
        // The protocol carries no merged records, so an empty queue reads "Empty".
        let row = self.merge_row.view(&lanes, &[]);
        MergeQueueRowView {
            summary_text: row.summary.text,
            attention: row.summary.attention,
            chips: row
                .summary
                .chips
                .iter()
                .map(|chip| MergeChipView {
                    kind: chip_kind_view(chip.kind),
                    count: chip.count,
                })
                .collect(),
            open: row.state == RowState::Open,
        }
    }

    /// Whether Leave queue and Resume are possible now.
    fn can_change_merge_queue(&self) -> bool {
        self.merge_pending.is_empty()
            && self.state == ConnectionView::Online
            && !self.stale()
            && self.session_version() >= Some(MERGE_QUEUE_SINCE_VERSION)
    }

    /// The lanes as the view shows them, with the actions the gates allow.
    pub(crate) fn merge_queue_view(&self) -> Vec<MergeLaneView> {
        let allowed = self.can_change_merge_queue();
        self.mirror
            .merge_queue
            .iter()
            .map(|lane| MergeLaneView {
                id: lane.id.clone(),
                label: lane.label.clone(),
                activity: match lane.activity {
                    MergeActivity::Active => MergeActivityView::Active,
                    MergeActivity::Waiting => MergeActivityView::Waiting,
                    MergeActivity::Paused => MergeActivityView::Paused,
                },
                paused_text: lane.paused_text.clone(),
                can_resume: allowed && lane.activity == MergeActivity::Paused,
                entries: lane
                    .entries
                    .iter()
                    .map(|entry| MergeEntryView {
                        thread: entry.thread.clone(),
                        title: entry.title.clone(),
                        position: entry.position,
                        head: entry.head,
                        step_text: entry.step_text.clone(),
                        step_since: entry.step_since.clone(),
                        can_leave: allowed,
                        kind: chip_kind_view(counted(entry).chip_kind()),
                    })
                    .collect(),
            })
            .collect()
    }

    /// The place of the open thread in the merge queue, when it is in it.
    pub(crate) fn merge_place_view(&self) -> Option<MergePlaceView> {
        let open = self.mirror.open()?;
        let allowed = self.can_change_merge_queue();
        let (lane, entry) = self.mirror.merge_queue.iter().find_map(|lane| {
            lane.entries
                .iter()
                .find(|entry| entry.thread == open)
                .map(|entry| (lane, entry))
        })?;
        let status_text = self
            .mirror
            .open_summary()
            .and_then(|summary| summary.merge_status.clone())
            .unwrap_or_else(|| entry.step_text.clone());
        Some(MergePlaceView {
            label: lane.label.clone(),
            status_text,
            head: entry.head,
            step_since: entry.step_since.clone(),
            can_leave: allowed,
        })
    }

    fn send_merge_command(&mut self, message: impl FnOnce(String) -> Message) -> Cmd {
        let id = format!("c{}", self.command_counter + 1);
        // The command is pending before it is sent.
        self.merge_pending
            .push(PendingMergeCommand { id: id.clone() });
        if let Ok(send) = self.transmit(&message(id.clone())) {
            self.command_counter += 1;
            send
        } else {
            self.merge_pending.retain(|command| command.id != id);
            Command::done()
        }
    }

    pub(crate) fn leave_merge_queue(&mut self, thread: String) -> Cmd {
        let queued = self
            .mirror
            .merge_queue
            .iter()
            .any(|lane| lane.entries.iter().any(|entry| entry.thread == thread));
        if !self.can_change_merge_queue() || !queued {
            return Command::done();
        }
        self.send_merge_command(|id| Message::Command {
            id,
            thread,
            action: ThreadAction::LeaveMergeQueue,
        })
    }

    pub(crate) fn resume_merge_lane(&mut self, lane: String) -> Cmd {
        let paused =
            self.mirror.merge_queue.iter().any(|candidate| {
                candidate.id == lane && candidate.activity == MergeActivity::Paused
            });
        if !self.can_change_merge_queue() || !paused {
            return Command::done();
        }
        self.send_merge_command(|id| Message::ResumeMergeLane { id, lane })
    }

    /// Takes the answer of a merge queue command; false when the id is not one.
    pub(crate) fn on_merge_result(&mut self, id: &str, ok: bool, error: Option<String>) -> bool {
        let Some(at) = self.merge_pending.iter().position(|c| c.id == id) else {
            return false;
        };
        self.merge_pending.remove(at);
        self.merge_error = if ok {
            None
        } else {
            Some(error.unwrap_or_else(|| "The desktop refused the command.".to_owned()))
        };
        true
    }

    /// Ends every pending merge queue command as not confirmed.
    pub(crate) fn end_merge_commands(&mut self) {
        if !self.merge_pending.is_empty() {
            self.merge_pending.clear();
            self.merge_error = Some(NOT_CONFIRMED.into());
        }
    }
}
