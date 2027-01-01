//! The changes of queued messages the host has not shown yet. The queue is drawn with them on
//! top, so Steer, Edit and Delete show their result at once and a refusal brings the row back.

use crate::pending_values::PendingValues;
use std::collections::BTreeMap;

/// A queued message as a surface draws it.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
#[allow(
    clippy::struct_excessive_bools,
    reason = "each flag is a separate fact"
)]
pub struct Queued {
    /// The message id.
    pub id: String,
    /// The text.
    pub text: String,
    /// The ids of its attachments, as the surface knows them; empty where it knows only a count.
    pub attachments: Vec<String>,
    /// Whether it steers the running turn.
    pub steering: bool,
    /// Whether Steer is allowed.
    pub can_steer: bool,
    /// Whether Edit is allowed.
    pub can_edit: bool,
    /// Whether Delete is allowed.
    pub can_delete: bool,
    /// Whether a Delete is on its way: the message is listed and has no row.
    pub deleted: bool,
    /// Why its last change failed.
    pub error: Option<String>,
}

/// One change of a queued message.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum QueueChange {
    /// It steers the running turn now.
    Steer,
    /// It has a new text, and new attachments where the surface can change them.
    Edit {
        /// The new text.
        text: String,
        /// The new attachments; None keeps those of the message.
        attachments: Option<Vec<String>>,
    },
    /// It leaves the queue.
    Delete,
}

#[derive(Debug)]
struct Open {
    change: QueueChange,
    /// The message as it was when the change started.
    before: Queued,
    /// The thread of the queue.
    thread: String,
}

impl Open {
    /// Whether the host's queue shows the result of the change.
    fn shown_by(&self, queue: &[Queued]) -> bool {
        let Some(now) = queue.iter().find(|q| q.id == self.before.id) else {
            return true;
        };
        match &self.change {
            QueueChange::Steer => now.steering,
            QueueChange::Delete => false,
            // The host may trim the text, so any other state than the one before counts.
            QueueChange::Edit { text, attachments } => {
                let wanted = attachments.as_ref().unwrap_or(&self.before.attachments);
                (now.text.trim() == text.trim() && &now.attachments == wanted)
                    || now.text != self.before.text
                    || now.attachments != self.before.attachments
            }
        }
    }
}

/// The open changes, at most one per message, and the error of each refused one.
#[derive(Debug, Default)]
pub struct QueueChanges {
    open: PendingValues<String, String, Open>,
    /// The error of a message's last refused change, by message id: thread and text.
    errors: BTreeMap<String, (String, String)>,
}

impl QueueChanges {
    /// Records `change` of `message`, asked by `request`. False while the message has a change.
    pub fn start(
        &mut self,
        request: &str,
        thread: &str,
        message: &Queued,
        change: QueueChange,
    ) -> bool {
        if self.is_open(&message.id) {
            return false;
        }
        self.errors.remove(&message.id);
        self.open.start(
            message.id.clone(),
            request.to_owned(),
            Open {
                change,
                before: message.clone(),
                thread: thread.to_owned(),
            },
        );
        true
    }

    /// Whether the message has a change the host did not show yet.
    #[must_use]
    pub fn is_open(&self, message: &str) -> bool {
        self.open.shown(&message.to_owned()).is_some()
    }

    /// The message whose change `request` asked for.
    #[must_use]
    pub fn message_of(&self, request: &str) -> Option<&str> {
        self.open.key_of(&request.to_owned()).map(String::as_str)
    }

    /// The host took the change. It stays on the queue until the queue shows it.
    pub fn accept(&mut self, request: &str, queue: &[Queued]) {
        self.open.accept(&request.to_owned());
        if let Some(message) = self.message_of(request).map(str::to_owned) {
            self.follow_message(&message, queue);
        }
    }

    /// The host refused the change: drops it and keeps `reason` on the row. None for a request
    /// that is no open change; otherwise whether the queue still has the row. When it does not,
    /// the surface shows the reason under its composer.
    pub fn refuse(&mut self, request: &str, reason: &str, queue: &[Queued]) -> Option<bool> {
        let message = self.message_of(request)?.to_owned();
        let thread = self.open.shown(&message)?.thread.clone();
        self.open.fail(&request.to_owned());
        let on_row = queue.iter().any(|q| q.id == message);
        if on_row {
            self.errors.insert(message, (thread, reason.to_owned()));
        }
        Some(on_row)
    }

    /// Keeps `reason` on the row of `message`, for a call that is no change.
    pub fn set_error(&mut self, thread: &str, message: &str, reason: &str) {
        self.errors
            .insert(message.to_owned(), (thread.to_owned(), reason.to_owned()));
    }

    /// Takes the error of a message away, as its next action does.
    pub fn clear_error(&mut self, message: &str) {
        self.errors.remove(message);
    }

    fn follow_message(&mut self, message: &str, queue: &[Queued]) {
        let key = message.to_owned();
        if self.open.shown(&key).is_some_and(|o| o.shown_by(queue)) {
            self.open.confirm(&key);
        }
    }

    /// Takes in the host's queue of `thread`: ends the accepted changes it shows, and drops the
    /// errors of the messages that left it.
    pub fn follow(&mut self, thread: &str, queue: &[Queued]) {
        let open: Vec<String> = self
            .open
            .keys()
            .filter(|key| self.open.shown(key).is_some_and(|o| o.thread == thread))
            .cloned()
            .collect();
        for message in open {
            self.follow_message(&message, queue);
        }
        self.errors
            .retain(|message, (t, _)| t != thread || queue.iter().any(|q| &q.id == message));
    }

    /// The queue with the open changes of its messages on top. A message with a change offers no
    /// action.
    #[must_use]
    pub fn apply(&self, queue: Vec<Queued>) -> Vec<Queued> {
        queue
            .into_iter()
            .map(|mut message| {
                if let Some(open) = self.open.shown(&message.id) {
                    match &open.change {
                        QueueChange::Steer => message.steering = true,
                        QueueChange::Edit { text, attachments } => {
                            message.text.clone_from(text);
                            if let Some(attachments) = attachments {
                                message.attachments.clone_from(attachments);
                            }
                        }
                        QueueChange::Delete => message.deleted = true,
                    }
                    message.can_steer = false;
                    message.can_edit = false;
                    message.can_delete = false;
                }
                message.error = self.errors.get(&message.id).map(|(_, e)| e.clone());
                message
            })
            .collect()
    }

    /// Drops every change the host did not answer, and returns the thread of each. An accepted
    /// one stays until the queue shows it.
    pub fn end_session(&mut self) -> Vec<String> {
        let threads: Vec<(String, String)> = self
            .open
            .keys()
            .filter_map(|key| Some((key.clone(), self.open.shown(key)?.thread.clone())))
            .collect();
        let dropped = self.open.drop_unanswered();
        threads
            .into_iter()
            .filter(|(key, _)| dropped.contains(key))
            .map(|(_, thread)| thread)
            .collect()
    }

    /// Forgets everything, as the end of a pairing does.
    pub fn clear(&mut self) {
        *self = Self::default();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn queued(id: &str, text: &str) -> Queued {
        Queued {
            id: id.into(),
            text: text.into(),
            can_steer: true,
            can_edit: true,
            can_delete: true,
            ..Queued::default()
        }
    }

    fn edit(text: &str) -> QueueChange {
        QueueChange::Edit {
            text: text.into(),
            attachments: None,
        }
    }

    #[test]
    fn an_accepted_change_stays_until_the_queue_shows_it() {
        let mut changes = QueueChanges::default();
        let old = vec![queued("m", "old")];
        assert!(changes.start("r", "t", &old[0], edit("new")));
        assert!(!changes.start("s", "t", &old[0], QueueChange::Delete));
        changes.accept("r", &old);
        changes.follow("t", &old);
        assert_eq!(changes.apply(old.clone())[0].text, "new");
        changes.follow("t", &[queued("m", "new")]);
        assert!(!changes.is_open("m"));
    }

    #[test]
    fn an_edit_keeps_the_attachments_it_does_not_change() {
        let mut changes = QueueChanges::default();
        let mut message = queued("m", "old");
        message.attachments = vec!["a".into()];
        changes.start("r", "t", &message, edit("new"));
        assert_eq!(
            changes.apply(vec![message.clone()])[0].attachments,
            ["a".to_owned()]
        );
    }

    #[test]
    fn a_refusal_brings_the_row_back_with_the_error() {
        let mut changes = QueueChanges::default();
        let queue = vec![queued("m", "old")];
        changes.start("r", "t", &queue[0], QueueChange::Delete);
        assert!(changes.apply(queue.clone())[0].deleted);
        assert_eq!(changes.refuse("r", "no", &queue), Some(true));
        assert_eq!(changes.apply(queue.clone())[0].error.as_deref(), Some("no"));
        changes.follow("t", &[]);
        assert_eq!(changes.apply(queue)[0].error, None);
    }

    #[test]
    fn a_refusal_of_a_message_that_left_is_not_on_a_row() {
        let mut changes = QueueChanges::default();
        changes.start("r", "t", &queued("m", "old"), QueueChange::Steer);
        assert_eq!(changes.refuse("r", "gone", &[]), Some(false));
        assert_eq!(changes.refuse("r", "gone", &[]), None);
    }
}
