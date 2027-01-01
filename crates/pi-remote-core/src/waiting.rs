//! Sending the messages that wait for a connection. The shared client core holds the list; this
//! module decides when each one goes and keeps the attachments by message id.

use crate::app::{Cmd, Model};
use crate::connection::NOT_CONFIRMED;
use crate::effects::{Event, TimerOperation, WaitingStoreOperation, WaitingStoreOutput};
use crate::uploads::Draft;
use crate::view::{FailedMessageView, WaitingMessageView};
use crux_core::Command;
use pi_client_core::outgoing::{Failed, Listing, RowState, Waiting, WaitingAction, above};
use pi_remote_protocol::{FrameError, MESSAGE_ID_SINCE_VERSION, Message, ThreadAction};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

/// Where the read of the saved messages stands. Nothing is written before it worked.
#[derive(Default, Clone, Copy, PartialEq, Eq)]
enum Read {
    #[default]
    NotAsked,
    Running,
    Failed,
    Done,
}

/// What was last asked to be stored.
#[derive(Default, PartialEq, Eq)]
enum Stored {
    #[default]
    Unknown,
    Nothing,
    Value(Vec<u8>),
}

impl From<Option<Vec<u8>>> for Stored {
    fn from(value: Option<Vec<u8>>) -> Self {
        value.map_or(Self::Nothing, Self::Value)
    }
}

/// The store of the waiting messages. It has its own flags, so it never delays or replaces a write
/// of the credentials.
#[derive(Default)]
pub(crate) struct WaitingSaved {
    read: Read,
    busy: bool,
    asked: Stored,
    write_failed: bool,
    /// The ids of all waiting messages at the last write.
    asked_for: Vec<String>,
    /// The ids read back from storage. Such a message may have left before the restart.
    restored: HashSet<String>,
    /// The pairing ended while the read ran, so its value is dropped.
    discard: bool,
}

/// The saved value. The owner is the phone id of the pairing, so another pairing never sends it.
#[derive(Serialize, Deserialize)]
struct SavedList {
    owner: String,
    messages: Vec<Saved>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    failed: Vec<SavedFailed>,
}

#[derive(Serialize, Deserialize)]
struct SavedFailed {
    id: String,
    thread: String,
    text: String,
    reason: String,
    /// It had attachments, which are not saved, so it cannot be sent again as it was.
    lost: bool,
}

#[derive(Serialize, Deserialize)]
struct Saved {
    id: String,
    thread: String,
    text: String,
    left: bool,
}

const GONE: &str = "The attachments are gone.";

fn restored_failed(saved: SavedFailed) -> Failed {
    let reason = if saved.lost && !saved.reason.ends_with(GONE) {
        format!("{} {GONE}", saved.reason)
    } else {
        saved.reason
    };
    Failed {
        id: saved.id,
        thread: saved.thread,
        text: saved.text,
        reason,
        attachments: Vec::new(),
        retryable: !saved.lost,
    }
}

const UNLISTED: &str = "Not sent: the desktop does not list the thread.";
const OPEN_QUESTION: &str = "Not sent: the thread has an open question.";
/// How long after a snapshot a thread it did not list may still arrive in a later change.
const UNLISTED_GRACE_MS: u32 = 5000;

/// The wait for threads the snapshot of this session did not list.
#[derive(Default, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Grace {
    #[default]
    NotStarted,
    Running,
    Over,
}

fn action_of(action: WaitingAction, text: String, attachments: Vec<String>) -> ThreadAction {
    match action {
        WaitingAction::Send => ThreadAction::Send { text, attachments },
        WaitingAction::Steer => ThreadAction::Steer { text, attachments },
        WaitingAction::Queue => ThreadAction::Queue { text, attachments },
    }
}

impl Model {
    /// Whether a new message for `thread` has to wait instead of going out now.
    pub(crate) fn must_wait(&self, thread: &str) -> bool {
        self.stale() || self.check.is_some() || self.has_waiting(thread)
    }

    fn has_waiting(&self, thread: &str) -> bool {
        self.outgoing.waiting().iter().any(|w| w.thread == thread)
    }

    pub(crate) fn add_waiting(
        &mut self,
        id: &str,
        thread: &str,
        action: ThreadAction,
        drafts: Vec<Draft>,
    ) {
        let (text, mut wanted) = match action {
            ThreadAction::Send { text, .. } => (text, WaitingAction::Send),
            ThreadAction::Steer { text, .. } => (text, WaitingAction::Steer),
            ThreadAction::Queue { text, .. } => (text, WaitingAction::Queue),
            _ => return,
        };
        // A message sent from a stale view must not steer a run the user could not see.
        if self.stale() {
            wanted = WaitingAction::Send;
        }
        if !drafts.is_empty() {
            self.attached.insert(id.to_owned(), drafts);
        }
        self.outgoing.wait(id, thread, &text, wanted);
    }

    /// Sends what may go now.
    pub(crate) fn pump_waiting(&mut self) -> Cmd {
        let mut command = Command::done();
        if self.session.is_none() || self.stale() || self.check.is_some() {
            return command;
        }
        command = command.and(self.send_card_answers());
        loop {
            let before = self.outgoing.waiting().len();
            for id in self.outgoing.next_waiting() {
                // A thread's answer goes before its messages, which wait for its result.
                if !self.waits_for_answer(&id) {
                    command = command.and(self.send_waiting(&id));
                }
            }
            // A message that failed lets the next one of its thread go.
            if self.outgoing.waiting().len() == before {
                return command;
            }
        }
    }

    fn ask_waiting_store(&mut self, operation: WaitingStoreOperation) -> Cmd {
        self.saved.busy = true;
        Command::request_from_shell(operation).then_send(Event::WaitingStored)
    }

    pub(crate) fn load_waiting(&mut self) -> Cmd {
        if self.saved.busy || self.saved.read == Read::Done {
            return Command::done();
        }
        self.saved.read = Read::Running;
        self.ask_waiting_store(WaitingStoreOperation::Load)
    }

    /// Writes the waiting and failed messages when they differ from what was asked to be stored
    /// last. A waiting message with attachments is not saved; a failed one is, without them.
    pub(crate) fn save_waiting(&mut self) -> Cmd {
        if self.saved.busy || self.saved.read != Read::Done {
            return Command::done();
        }
        let list: Vec<Saved> = self
            .outgoing
            .waiting()
            .iter()
            .filter(|w| !self.attached.contains_key(&w.id))
            .map(|w| Saved {
                id: w.id.clone(),
                thread: w.thread.clone(),
                text: w.text.clone(),
                left: w.left,
            })
            .collect();
        let failed: Vec<SavedFailed> = self
            .outgoing
            .all_failed()
            .iter()
            .map(|f| SavedFailed {
                id: f.id.clone(),
                thread: f.thread.clone(),
                text: f.text.clone(),
                reason: f.reason.clone(),
                lost: !f.retryable || self.attached.contains_key(&f.id),
            })
            .collect();
        let ids: Vec<String> = self
            .outgoing
            .waiting()
            .iter()
            .map(|w| w.id.clone())
            .chain(failed.iter().map(|f| f.id.clone()))
            .collect();
        let owner = self
            .creds
            .as_ref()
            .map(|c| c.phone_id.clone())
            .unwrap_or_default();
        let saved = SavedList {
            owner,
            messages: list,
            failed,
        };
        let value = (!saved.messages.is_empty() || !saved.failed.is_empty())
            .then(|| serde_json::to_vec(&saved).expect("saved messages always serialize"));
        let wanted = Stored::from(value.clone());
        // The bytes leave out messages with attachments, but such a change retries a failed write.
        let retry = self.saved.write_failed && self.saved.asked_for != ids;
        if self.saved.asked == wanted && !retry {
            return Command::done();
        }
        self.saved.asked = wanted;
        self.saved.asked_for = ids;
        self.ask_waiting_store(match value {
            Some(value) => WaitingStoreOperation::Save { value },
            None => WaitingStoreOperation::Delete,
        })
    }

    pub(crate) fn on_waiting_stored(&mut self, output: WaitingStoreOutput) -> Cmd {
        self.saved.busy = false;
        if self.saved.read != Read::Running {
            self.saved.write_failed = output == WaitingStoreOutput::Failed;
            return Command::done();
        }
        if std::mem::take(&mut self.saved.discard) {
            self.saved.read = Read::NotAsked;
            self.discard_saved();
            return Command::done();
        }
        let WaitingStoreOutput::Loaded { value } = output else {
            self.saved.read = Read::Failed;
            return Command::done();
        };
        self.saved.read = Read::Done;
        self.saved.asked = value.clone().into();
        let owner = self.creds.as_ref().map(|c| c.phone_id.as_str());
        let list = value
            .and_then(|value| serde_json::from_slice::<SavedList>(&value).ok())
            .filter(|saved| Some(saved.owner.as_str()) == owner);
        let (list, failed) = list
            .map(|saved| (saved.messages, saved.failed))
            .unwrap_or_default();
        self.outgoing
            .restore_failed(failed.into_iter().map(restored_failed).collect());
        self.saved
            .restored
            .extend(list.iter().map(|s| s.id.clone()));
        self.outgoing.restore_waiting(
            list.into_iter()
                .map(|s| (s.id, s.thread, s.text, s.left))
                .collect(),
        );
        Command::done()
    }

    /// A foreground report reads or writes again what did not work.
    pub(crate) fn retry_waiting_store(&mut self) -> Cmd {
        if std::mem::take(&mut self.saved.write_failed) {
            self.saved.asked = Stored::Unknown;
        }
        if self.saved.read == Read::Failed {
            return self.load_waiting();
        }
        Command::done()
    }

    /// Deletes the saved messages, also ones that were never read, as the end of a pairing and a
    /// first pairing do.
    pub(crate) fn discard_saved(&mut self) {
        if self.saved.read == Read::Running && self.saved.busy {
            self.saved.discard = true;
            return;
        }
        self.saved.read = Read::Done;
        self.saved.asked = Stored::Unknown;
    }

    fn has_open_question(&self, thread: &str) -> bool {
        if self.mirror.open() == Some(thread) && self.mirror.open_snapshot_seen {
            self.shown_card().is_some()
        } else {
            self.mirror
                .threads
                .iter()
                .any(|t| t.id == thread && t.needs_you)
        }
    }

    fn listed(&self, thread: &str) -> bool {
        self.mirror.threads.iter().any(|t| t.id == thread)
    }

    fn send_waiting(&mut self, id: &str) -> Cmd {
        let Some(waiting) = self.outgoing.waiting_message(id).cloned() else {
            return Command::done();
        };
        if self.has_open_question(&waiting.thread) {
            self.fail_waiting_message(id, OPEN_QUESTION);
            return Command::done();
        }
        // It may have left before, also before a restart, and the desktop cannot tell a repeat apart.
        if self.peer_version < Some(MESSAGE_ID_SINCE_VERSION)
            && (waiting.left || self.saved.restored.contains(id))
        {
            self.fail_waiting_message(id, NOT_CONFIRMED);
            return Command::done();
        }
        if !self.listed(&waiting.thread) {
            if self.grace == Grace::Over {
                self.fail_waiting_message(id, UNLISTED);
                return Command::done();
            }
            return self.start_grace();
        }
        if let Some(drafts) = self.attached.get(id) {
            if self.uploads.running() {
                return Command::done();
            }
            let drafts = drafts.clone();
            self.outgoing.start_waiting(id, false);
            return self.start_waiting_upload(waiting, drafts);
        }
        self.transmit_waiting(&waiting, Vec::new())
    }

    /// Sends the command of a waiting message, with the ids of its uploads.
    pub(crate) fn transmit_waiting(&mut self, waiting: &Waiting, uploads: Vec<String>) -> Cmd {
        // Its row is what shows an open question, so without one nothing may go to it.
        if !self.listed(&waiting.thread) {
            self.fail_waiting_message(&waiting.id, UNLISTED);
            return Command::done();
        }
        if self.has_open_question(&waiting.thread) {
            self.fail_waiting_message(&waiting.id, OPEN_QUESTION);
            return Command::done();
        }
        let message = Message::Command {
            id: waiting.id.clone(),
            thread: waiting.thread.clone(),
            action: action_of(waiting.action, waiting.text.clone(), uploads),
        };
        match self.transmit(&message) {
            Ok(send) => {
                self.outgoing.start_waiting(&waiting.id, true);
                send
            }
            Err(FrameError::TooLarge) => {
                self.fail_waiting_message(&waiting.id, "Too long to send.");
                Command::done()
            }
            Err(_) => Command::done(),
        }
    }

    fn start_grace(&mut self) -> Cmd {
        if self.grace != Grace::NotStarted {
            return Command::done();
        }
        self.grace = Grace::Running;
        self.grace_gen += 1;
        let generation = self.grace_gen;
        Command::request_from_shell(TimerOperation {
            ms: UNLISTED_GRACE_MS,
        })
        .then_send(move |()| Event::GraceDue(generation))
    }

    pub(crate) fn on_grace_due(&mut self, generation: u32) -> Cmd {
        if generation == self.grace_gen && self.grace == Grace::Running {
            self.grace = Grace::Over;
        }
        Command::done()
    }

    /// Ends a waiting message the thread cannot take; its text and attachments are kept.
    pub(crate) fn fail_waiting_message(&mut self, id: &str, reason: &str) {
        let Some(waiting) = self.outgoing.take_waiting(id) else {
            return;
        };
        // The desktop may have it, so "not sent" would be a guess.
        let reason = if waiting.left && [OPEN_QUESTION, UNLISTED].contains(&reason) {
            NOT_CONFIRMED
        } else {
            reason
        };
        self.outgoing.fail_waiting(&waiting, reason);
    }

    /// Takes the desktop's answer to a waiting message. False when `id` is not one on its way.
    pub(crate) fn on_waiting_result(&mut self, id: &str, ok: bool, error: Option<&str>) -> bool {
        if !self.outgoing.waiting_message(id).is_some_and(|w| w.sending) {
            return false;
        }
        if ok {
            self.outgoing.take_waiting(id);
        } else {
            self.fail_waiting_message(id, error.unwrap_or("The desktop refused the command."));
        }
        true
    }

    /// Makes what the ended session left unanswered wait again, or fail on an older desktop.
    pub(crate) fn end_waiting_session(&mut self) {
        let repeatable = self.peer_version >= Some(MESSAGE_ID_SINCE_VERSION);
        self.outgoing.end_session(repeatable, NOT_CONFIRMED);
        self.grace = Grace::NotStarted;
        self.end_card_answer_session();
    }

    pub(crate) fn cancel_waiting(&mut self, id: &str) -> Cmd {
        self.outgoing.cancel_waiting(id);
        Command::done()
    }

    /// Sends a failed message again with its id and attachments; it waits when it cannot go now.
    pub(crate) fn retry_failed(&mut self, id: &str) -> Cmd {
        let Some(thread) = self.mirror.open().map(str::to_owned) else {
            return Command::done();
        };
        let waits = self.must_wait(&thread);
        let [send, _, queue, _] = self.allowed();
        if !waits && !send && !queue {
            return Command::done();
        }
        let Some(failed) = self.outgoing.take_for_retry(id, &thread, &[]) else {
            return Command::done();
        };
        let drafts = self.attached.remove(id).unwrap_or_default();
        self.viewport.follow();
        let text = failed.text;
        let attachments = Vec::new();
        let action = if queue {
            ThreadAction::Queue { text, attachments }
        } else {
            ThreadAction::Send { text, attachments }
        };
        if waits || (!drafts.is_empty() && self.uploads.running()) {
            self.add_waiting(id, &thread, action, drafts);
            Command::done()
        } else if drafts.is_empty() {
            self.send_command_as(id, &thread.clone(), thread, None, action)
                .0
        } else {
            self.start_send_upload(thread, action, drafts, Some(id.to_owned()))
        }
    }

    /// Moves a failed message's text and attachments into the composer, above what is there.
    pub(crate) fn edit_failed(&mut self, id: &str) {
        let Some(thread) = self.mirror.open().map(str::to_owned) else {
            return;
        };
        if self.open_edit().is_some() {
            return;
        }
        let Some(failed) = self.outgoing.take_for_edit(id, &thread, &[]) else {
            return;
        };
        let text = above(&failed.text, self.drafts.text(&thread).unwrap_or_default());
        self.drafts.edit(&thread, &text);
        self.composer.fill(text);
        if let Some(mut drafts) = self.attached.remove(id) {
            drafts.append(&mut self.uploads.drafts);
            self.uploads.drafts = drafts;
        }
    }

    /// Keeps a copy of attachments only while its message waits, uploads, has no answer yet or
    /// failed.
    pub(crate) fn drop_ended_attachments(&mut self) {
        let (outgoing, uploads) = (&self.outgoing, &self.uploads);
        self.attached
            .retain(|id, _| outgoing.holds(id) || uploads.is_for(id));
    }

    pub(crate) fn clear_waiting(&mut self) {
        self.outgoing.clear_waiting();
        self.waiting_send = None;
        self.card_answers.clear();
        self.queue_changes.clear();
        self.discard_saved();
    }

    fn shown_by_desktop(&self, id: &str) -> bool {
        self.mirror
            .entries()
            .any(|e| e.message_id.as_deref() == Some(id))
            || self.mirror.queue.iter().any(|q| q.id == id)
    }

    fn attachment_names(&self, id: &str) -> Vec<String> {
        self.attached
            .get(id)
            .map(|drafts| drafts.iter().map(|d| d.name().to_owned()).collect())
            .unwrap_or_default()
    }

    /// The failed messages of `thread`, and those on their way or waiting, that the desktop does
    /// not show yet.
    pub(crate) fn message_rows(
        &self,
        thread: &str,
    ) -> (Vec<FailedMessageView>, Vec<WaitingMessageView>) {
        let mut failed = Vec::new();
        let mut waiting = Vec::new();
        // The queue has its own view, so a queued message needs no row here.
        let rows = self.outgoing.rows(
            thread,
            Listing {
                shown: &|id| self.shown_by_desktop(id),
                queue: &[],
                started: &[],
                failed: &[],
                answers: self.card_answers.rows(thread),
                editing: self.open_edit().is_some(),
            },
        );
        for row in rows {
            let attachments = self.attachment_names(&row.id);
            let label = match row.state {
                RowState::Failed(reason) => {
                    failed.push(FailedMessageView {
                        id: row.id,
                        text: row.text,
                        attachments,
                        reason,
                        can_retry: row.can_retry,
                        can_edit: row.can_edit,
                    });
                    continue;
                }
                RowState::Started | RowState::Queued | RowState::Steering => continue,
                RowState::Sending => "Sending",
                RowState::Waiting { left: true } => "Not confirmed. Checks when connected",
                RowState::Waiting { left: false } => "Sends when connected",
            };
            waiting.push(WaitingMessageView {
                id: row.id,
                text: row.text,
                option: row.option,
                attachments,
                label: label.to_owned(),
                can_cancel: row.can_cancel,
            });
        }
        // A message whose attachments upload has no send yet.
        if let Some((id, text, names)) = self.uploads.uploading_message(thread)
            && !self.shown_by_desktop(id)
        {
            waiting.push(WaitingMessageView {
                id: id.to_owned(),
                text: text.to_owned(),
                option: None,
                attachments: names,
                label: "Sending".to_owned(),
                can_cancel: false,
            });
        }
        (failed, waiting)
    }
}
