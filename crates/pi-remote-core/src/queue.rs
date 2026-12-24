//! The open thread's queue and the phone's own edit of a queued message.

use crate::app::{Cmd, Model};
use crate::view::{ComposerFillView, ConnectionView, QueuedItemView};
use crux_core::Command;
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
        let Some(open) = self.mirror.open.as_deref() else {
            return false;
        };
        let Some(summary) = self.mirror.open_summary() else {
            return false;
        };
        summary.task_lead.is_none()
            && summary.workflow_thread.is_none()
            && !summary.workflow_archived
            && !self.commands.iter().any(|c| c.open == open)
            && (self.state == ConnectionView::Demo
                || (self.state == ConnectionView::Online
                    && !self.stale()
                    && self.session_version() >= Some(QUEUE_SINCE_VERSION)))
    }

    /// The open thread's queue as the view shows it.
    pub(crate) fn queue_view(&self) -> Vec<QueuedItemView> {
        let allowed = self.can_change_queue();
        let editing = self.open_edit().is_some();
        let editing_id = self.open_edit().map(|e| e.message.as_str());
        self.mirror
            .queue
            .iter()
            .map(|m| QueuedItemView {
                id: m.id.clone(),
                text: m.text.clone(),
                attachments: m.attachments,
                can_steer: allowed && m.can_steer,
                can_edit: allowed && m.can_edit && !editing,
                can_delete: allowed,
                editing: editing_id == Some(m.id.as_str()),
            })
            .collect()
    }

    /// Which of send, steer, queue and stop the composer offers; an edit leaves only Queue and Stop.
    pub(crate) fn composer_allows(&self) -> [bool; 4] {
        let [send, steer, queue, stop] = self.allowed();
        if self.open_edit().is_some() {
            [false, false, self.can_change_queue(), stop]
        } else {
            [send, steer, queue, stop]
        }
    }

    fn queued(&self, message: &str) -> Option<&QueuedMessage> {
        self.mirror.queue.iter().find(|m| m.id == message)
    }

    fn fill(&mut self, text: String) {
        self.fill_counter += 1;
        self.composer_fill = Some(ComposerFillView {
            id: self.fill_counter,
            text,
        });
    }

    fn queue_action(&mut self, action: ThreadAction) -> Cmd {
        match self.mirror.open.clone() {
            Some(open) => self.send_command(open, None, action),
            None => Command::done(),
        }
    }

    pub(crate) fn steer_queued(&mut self, message: String) -> Cmd {
        if !self.can_change_queue() || !self.queued(&message).is_some_and(|m| m.can_steer) {
            return Command::done();
        }
        self.queue_action(ThreadAction::SteerQueued { message })
    }

    pub(crate) fn remove_queued(&mut self, message: String) -> Cmd {
        if !self.can_change_queue() || self.queued(&message).is_none() {
            return Command::done();
        }
        self.queue_action(ThreadAction::RemoveQueued { message })
    }

    pub(crate) fn edit_queued(&mut self, message: String, draft: String) -> Cmd {
        if self.queued_edit.is_some()
            || !self.can_change_queue()
            || !self.queued(&message).is_some_and(|m| m.can_edit)
        {
            return Command::done();
        }
        let Some(thread) = self.mirror.open.clone() else {
            return Command::done();
        };
        let text = self
            .queued(&message)
            .map(|m| m.text.clone())
            .unwrap_or_default();
        self.queued_edit = Some(QueuedEdit {
            thread,
            message,
            restore: draft,
        });
        self.fill(text);
        Command::done()
    }

    pub(crate) fn cancel_queued_edit(&mut self) -> Cmd {
        if let Some(edit) = self.queued_edit.take() {
            self.fill(edit.restore);
        }
        Command::done()
    }

    /// The edit the open thread has, when it is on this thread.
    pub(crate) fn open_edit(&self) -> Option<&QueuedEdit> {
        let open = self.mirror.open.as_deref()?;
        self.queued_edit.as_ref().filter(|e| e.thread == open)
    }

    /// Queue while editing: sends the new text for the edited message and ends the edit.
    pub(crate) fn finish_queued_edit(&mut self, text: &str) -> Cmd {
        if text.trim().is_empty() || !self.can_change_queue() {
            return Command::done();
        }
        let Some(edit) = self.queued_edit.take() else {
            return Command::done();
        };
        self.queue_action(ThreadAction::EditQueued {
            message: edit.message,
            text: text.to_owned(),
        })
    }

    /// Ends the edit, with no fill, when its message left the queue or its thread is not open.
    pub(crate) fn end_lost_edit(&mut self) {
        let lost = match &self.queued_edit {
            Some(edit) => {
                self.mirror.open.as_deref() != Some(edit.thread.as_str())
                    || !self.queued(&edit.message).is_some_and(|m| m.can_edit)
            }
            None => false,
        };
        if lost {
            self.queued_edit = None;
        }
    }
}
