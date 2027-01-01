//! The open thread's queue, its changes on their way, and the phone's own edit of a queued message.

use crate::app::{Cmd, Model, PendingCommand};
use crate::view::{ConnectionView, QueuedItemView};
use crux_core::Command;
use pi_client_core::queue_changes::{QueueChange, Queued};
use pi_remote_protocol::{QUEUE_SINCE_VERSION, QueuedMessage, ThreadAction};

/// The phone's own edit of a queued message.
pub(crate) struct QueuedEdit {
    pub thread: String,
    pub message: String,
    /// The draft the composer had when the edit started.
    pub restore: String,
}

impl Model {
    /// Whether the queue actions are possible on the open thread now.
    pub(crate) fn can_change_queue(&self) -> bool {
        let Some(summary) = self.mirror.open_summary() else {
            return false;
        };
        summary.task_lead.is_none()
            && summary.workflow_thread.is_none()
            && !summary.workflow_archived
            && self.state == ConnectionView::Online
            && !self.stale()
            && self.session_version() >= Some(QUEUE_SINCE_VERSION)
    }

    /// The desktop's queue of the open thread, as the shared client core takes it.
    fn host_queue(&self) -> Vec<Queued> {
        self.mirror
            .queue
            .iter()
            .map(|m| Queued {
                id: m.id.clone(),
                text: m.text.clone(),
                steering: m.steering,
                can_steer: m.can_steer,
                can_edit: m.can_edit,
                can_delete: true,
                ..Queued::default()
            })
            .collect()
    }

    /// The open thread's queue as the view shows it: with the changes on their way.
    pub(crate) fn queue_view(&self) -> Vec<QueuedItemView> {
        let allowed = self.can_change_queue();
        let editing = self.open_edit().is_some();
        let editing_id = self.open_edit().map(|e| e.message.as_str());
        self.queue_changes
            .apply(self.host_queue())
            .into_iter()
            .zip(&self.mirror.queue)
            .filter(|(shown, _)| !shown.deleted)
            .map(|(shown, held)| QueuedItemView {
                editing: editing_id == Some(shown.id.as_str()),
                id: shown.id,
                text: shown.text,
                attachments: held.attachments,
                can_steer: allowed && shown.can_steer,
                can_edit: allowed && shown.can_edit && !editing,
                can_delete: allowed && shown.can_delete,
                steering: shown.steering,
                error: shown.error,
            })
            .collect()
    }

    /// Takes in the desktop's queue: ends the changes it shows.
    pub(crate) fn follow_queue(&mut self) {
        if !self.mirror.open_snapshot_seen {
            return;
        }
        let Some(open) = self.mirror.open().map(str::to_owned) else {
            return;
        };
        let queue = self.host_queue();
        self.queue_changes.follow(&open, &queue);
    }

    /// Which of send, steer, queue and stop the composer offers; an edit leaves only Queue and Stop.
    pub(crate) fn composer_allows(&self) -> [bool; 4] {
        let [send, steer, queue, mut stop] = self.allowed();
        stop &= !self
            .mirror
            .open_summary()
            .is_some_and(|summary| self.stopping(summary));
        if self.open_edit().is_some() {
            [
                false,
                false,
                self.can_change_queue() && !self.changing_edited(),
                stop,
            ]
        } else {
            [send, steer, queue, stop]
        }
    }

    fn queued(&self, message: &str) -> Option<&QueuedMessage> {
        self.mirror.queue.iter().find(|m| m.id == message)
    }

    /// Whether the edited message still has a change on its way.
    fn changing_edited(&self) -> bool {
        self.open_edit()
            .is_some_and(|e| self.queue_changes.is_open(&e.message))
    }

    /// Shows `change` of `message` at once and asks the desktop for it. False when nothing went.
    fn change_queue(&mut self, message: String, change: QueueChange) -> (Cmd, bool) {
        let open = self.mirror.open().map(str::to_owned);
        let queued = self.host_queue().into_iter().find(|q| q.id == message);
        let (Some(open), Some(queued)) = (open, queued) else {
            return (Command::done(), false);
        };
        let action = match &change {
            QueueChange::Steer => ThreadAction::SteerQueued { message },
            QueueChange::Delete => ThreadAction::RemoveQueued { message },
            QueueChange::Edit { text, .. } => ThreadAction::EditQueued {
                message,
                text: text.clone(),
            },
        };
        let id = format!("c{}", self.command_counter + 1);
        if !self.queue_changes.start(&id, &open, &queued, change) {
            return (Command::done(), false);
        }
        let (frame, accepted) = self.send_command_as(&id, &open, open.clone(), None, action);
        if accepted {
            self.command_counter += 1;
        } else {
            let queue = self.host_queue();
            self.queue_changes.refuse(&id, "Not sent.", &queue);
        }
        (frame, accepted)
    }

    pub(crate) fn steer_queued(&mut self, message: String) -> Cmd {
        if !self.can_change_queue() || !self.queued(&message).is_some_and(|m| m.can_steer) {
            return Command::done();
        }
        self.change_queue(message, QueueChange::Steer).0
    }

    pub(crate) fn remove_queued(&mut self, message: String) -> Cmd {
        if !self.can_change_queue() || self.queued(&message).is_none() {
            return Command::done();
        }
        self.change_queue(message, QueueChange::Delete).0
    }

    pub(crate) fn edit_queued(&mut self, message: String, draft: String) -> Cmd {
        if self.queued_edit.is_some()
            || !self.can_change_queue()
            || self.queue_changes.is_open(&message)
        {
            return Command::done();
        }
        let text = self
            .queued(&message)
            .filter(|m| m.can_edit)
            .map(|m| m.text.clone());
        let (Some(thread), Some(text)) = (self.mirror.open().map(str::to_owned), text) else {
            return Command::done();
        };
        self.queue_changes.clear_error(&message);
        self.queued_edit = Some(QueuedEdit {
            thread: thread.clone(),
            message,
            restore: draft,
        });
        self.fill_draft(&thread, text);
        Command::done()
    }

    pub(crate) fn cancel_queued_edit(&mut self) -> Cmd {
        if let Some(edit) = self.queued_edit.take() {
            self.fill_draft(&edit.thread, edit.restore);
        }
        Command::done()
    }

    /// The edit the open thread has, when it is on this thread.
    pub(crate) fn open_edit(&self) -> Option<&QueuedEdit> {
        let open = self.mirror.open()?;
        self.queued_edit.as_ref().filter(|e| e.thread == open)
    }

    /// Queue while editing: sends the new text for the edited message and ends the edit.
    pub(crate) fn finish_queued_edit(&mut self, text: &str) -> Cmd {
        if text.trim().is_empty() || !self.can_change_queue() || self.changing_edited() {
            return Command::done();
        }
        let Some(edit) = self.queued_edit.take() else {
            return Command::done();
        };
        let change = QueueChange::Edit {
            text: text.to_owned(),
            attachments: None,
        };
        self.fill_draft(&edit.thread, edit.restore);
        let (frame, accepted) = self.change_queue(edit.message, change);
        // Nothing went out, so the new text comes back.
        if !accepted {
            self.put_back(&edit.thread, text);
        }
        frame
    }

    /// The desktop answered the queue change `pending` asked for.
    pub(crate) fn on_queue_result(
        &mut self,
        pending: &PendingCommand,
        ok: bool,
        error: Option<String>,
    ) {
        let Some(message) = self
            .queue_changes
            .message_of(&pending.id)
            .map(str::to_owned)
        else {
            return;
        };
        let open = self.mirror.open() == Some(pending.open.as_str());
        if ok {
            let queue = if open { self.host_queue() } else { Vec::new() };
            self.queue_changes.accept(&pending.id, &queue);
            return;
        }
        let reason = error.unwrap_or_else(|| "The desktop refused the command.".to_owned());
        // Only the open thread's queue is held; another thread's row is taken to be there.
        let queue = if open {
            self.host_queue()
        } else {
            vec![Queued {
                id: message,
                ..Queued::default()
            }]
        };
        if self.queue_changes.refuse(&pending.id, &reason, &queue) == Some(false) {
            self.composer.set_error(&pending.open, &reason);
        }
        if let Some(text) = &pending.edit {
            self.put_back(&pending.open, text);
        }
    }

    /// Drops the changes the ended session left unanswered; an edit gives its text back.
    pub(crate) fn end_queue_session(&mut self) {
        let lost: Vec<(String, String)> = self
            .commands
            .iter()
            .filter(|c| self.queue_changes.message_of(&c.id).is_some())
            .filter_map(|c| Some((c.open.clone(), c.edit.clone()?)))
            .collect();
        for (thread, text) in lost {
            self.put_back(&thread, &text);
        }
        self.queue_changes.end_session();
    }

    /// Ends the edit, with no fill, when its message left the queue or its thread is not open.
    pub(crate) fn end_lost_edit(&mut self) {
        let lost = match &self.queued_edit {
            Some(edit) => {
                self.mirror.open() != Some(edit.thread.as_str())
                    || !self.queued(&edit.message).is_some_and(|m| m.can_edit)
            }
            None => false,
        };
        if lost {
            self.queued_edit = None;
        }
    }
}
