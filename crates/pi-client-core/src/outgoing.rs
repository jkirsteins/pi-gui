//! Outgoing messages: the sends waiting for the host, the messages waiting for a connection, the
//! messages the host did not take, every row that shows after the transcript, what a failed command
//! puts back, and the attachments hidden while a send is in flight.

use crate::queue_changes::Queued;

const NOT_SENT: &str = "The message was not sent.";

/// A message the host did not take.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Failed {
    /// The message id of the send.
    pub id: String,
    /// The thread it was sent for.
    pub thread: String,
    /// The text sent.
    pub text: String,
    /// Why it was not taken.
    pub reason: String,
    /// The ids of its attachments, as the surface knows them.
    pub attachments: Vec<String>,
    /// Whether it can be sent again as it was; not when its attachments are gone.
    pub retryable: bool,
}

/// Where a message stands that the transcript does not show yet.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RowState {
    /// pi took it from the queue, and the transcript does not show it yet.
    Started,
    /// It is in the host's queue.
    Queued,
    /// It is in the host's queue and steers the running turn.
    Steering,
    /// The host did not take it, for this reason.
    Failed(String),
    /// It is on its way.
    Sending,
    /// It waits for a connection.
    Waiting {
        /// Whether it may have reached the host before.
        left: bool,
    },
}

/// A message that shows after the transcript.
#[derive(Debug, Clone, PartialEq, Eq)]
#[allow(
    clippy::struct_excessive_bools,
    reason = "each flag is a separate action"
)]
pub struct Row {
    /// The message id.
    pub id: String,
    /// The text.
    pub text: String,
    /// The ids of its attachments, as the surface knows them.
    pub attachments: Vec<String>,
    /// Where it stands.
    pub state: RowState,
    /// Whether Retry is offered.
    pub can_retry: bool,
    /// Whether Edit is offered.
    pub can_edit: bool,
    /// Whether Cancel is offered.
    pub can_cancel: bool,
    /// Whether Steer is offered.
    pub can_steer: bool,
    /// Whether Delete is offered.
    pub can_delete: bool,
    /// Why the last change of a queued message failed.
    pub error: Option<String>,
    /// The option a card answer picked.
    pub option: Option<String>,
}

/// What the host and the card answers say about the rows after the transcript.
pub struct Listing<'a> {
    /// Whether the host's transcript has the message id.
    pub shown: &'a dyn Fn(&str) -> bool,
    /// The host's queue, with the open changes on it, in queue order.
    pub queue: &'a [Queued],
    /// The messages pi took from the queue that the transcript does not show yet.
    pub started: &'a [Queued],
    /// The failed messages the host keeps.
    pub failed: &'a [Failed],
    /// The rows of the card answers on their way, oldest first.
    pub answers: Vec<Row>,
    /// Whether the composer is in use for a queued message.
    pub editing: bool,
}

/// `top` above `bottom` with a blank line between; the blank one of the two is left out.
#[must_use]
pub fn above(top: &str, bottom: &str) -> String {
    [top, bottom]
        .into_iter()
        .filter(|part| !part.trim().is_empty())
        .collect::<Vec<_>>()
        .join("\n\n")
}

/// How a waiting message is meant to reach its thread.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub enum WaitingAction {
    /// Sends it, or queues it behind the running turn.
    #[default]
    Send,
    /// Steers the running turn.
    Steer,
    /// Queues it.
    Queue,
}

/// A message that waits for a connection.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Waiting {
    /// The message id.
    pub id: String,
    /// The thread it was sent for.
    pub thread: String,
    /// The text sent.
    pub text: String,
    /// How it goes out. Only a message the thread did not change under keeps steer or queue.
    pub action: WaitingAction,
    /// Whether it ever left this surface, so the host may have it.
    pub left: bool,
    /// Whether it is on its way in the current session.
    pub sending: bool,
}

/// A send the host has not answered yet.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Pending {
    /// The id of the send.
    pub id: String,
    /// The thread it was sent for.
    pub thread: String,
    /// The text sent.
    pub text: String,
    message_id: String,
    attachments: Vec<String>,
    shows_row: bool,
    watch: Option<(String, String)>,
}

/// A send the host answered.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Settled {
    /// The message id of the send.
    pub message_id: String,
    /// The thread the send was for.
    pub thread: String,
    /// The text sent.
    pub text: String,
}

#[derive(Debug)]
struct Rollback {
    key: String,
    seq: u32,
    text: String,
    edit_count: u64,
}

/// The sends in flight.
#[derive(Debug, Default)]
pub struct Outgoing {
    /// The host's failed messages that went into the composer and the host may still list.
    edited: Vec<String>,
    pending: Vec<Pending>,
    waiting: Vec<Waiting>,
    failed: Vec<Failed>,
    rollback: Option<Rollback>,
    /// The attachments hidden, by the send or removal that hides them.
    hidden: Vec<(String, Vec<String>)>,
    /// All of `hidden` in one list.
    hidden_ids: Vec<String>,
}

impl Row {
    pub(crate) fn on_its_way(
        id: &str,
        text: &str,
        attachments: Vec<String>,
        state: RowState,
    ) -> Self {
        Self {
            id: id.to_owned(),
            text: text.to_owned(),
            attachments,
            state,
            can_retry: false,
            can_edit: false,
            can_cancel: false,
            can_steer: false,
            can_delete: false,
            error: None,
            option: None,
        }
    }

    fn queued(message: &Queued, editing: bool) -> Self {
        let state = if message.steering {
            RowState::Steering
        } else {
            RowState::Queued
        };
        let mut row = Self::on_its_way(
            &message.id,
            &message.text,
            message.attachments.clone(),
            state,
        );
        row.can_steer = message.can_steer;
        row.can_edit = message.can_edit && !editing;
        row.can_delete = message.can_delete;
        row.error.clone_from(&message.error);
        row
    }
}

impl Outgoing {
    /// Records a send of `text` for `thread` under `id`; the message carries `message_id`.
    pub fn begin(&mut self, thread: &str, id: &str, message_id: &str, text: &str) {
        self.edited.retain(|id| id != message_id);
        self.pending.push(Pending {
            id: id.to_owned(),
            thread: thread.to_owned(),
            text: text.to_owned(),
            message_id: message_id.to_owned(),
            attachments: Vec::new(),
            shows_row: true,
            watch: None,
        });
    }

    /// The attachments the send `id` carries.
    pub fn attach(&mut self, id: &str, attachments: Vec<String>) {
        if let Some(p) = self.pending.iter_mut().find(|p| p.id == id) {
            p.attachments = attachments;
        }
    }

    /// The send `id` is not a message, so it gets no row while it is on its way.
    pub fn without_row(&mut self, id: &str) {
        if let Some(p) = self.pending.iter_mut().find(|p| p.id == id) {
            p.shows_row = false;
        }
    }

    /// Whether the message `id` waits, waits for the host's answer or failed.
    #[must_use]
    pub fn holds(&self, id: &str) -> bool {
        self.in_flight(id) || self.failed.iter().any(|f| f.id == id)
    }

    fn in_flight(&self, id: &str) -> bool {
        self.waiting.iter().any(|w| w.id == id) || self.pending.iter().any(|p| p.message_id == id)
    }

    /// Forgets a send that never left.
    pub fn cancel(&mut self, id: &str) {
        self.pending.retain(|p| p.id != id);
    }

    /// Ends the send `id` with the host's answer. None when no such send is waiting. A refused
    /// one is kept as failed; a surface whose host keeps it, or for which it is no message, drops
    /// it again.
    pub fn settle(&mut self, id: &str, ok: bool, error: Option<&str>) -> Option<Settled> {
        let at = self.pending.iter().position(|p| p.id == id)?;
        let pending = self.pending.remove(at);
        if !ok {
            self.fail(
                &pending.message_id,
                &pending.thread,
                &pending.text,
                error.unwrap_or(NOT_SENT),
                pending.attachments,
            );
        }
        Some(Settled {
            message_id: pending.message_id,
            thread: pending.thread,
            text: pending.text,
        })
    }

    /// Keeps a message the host did not take.
    pub fn fail(
        &mut self,
        id: &str,
        thread: &str,
        text: &str,
        reason: &str,
        attachments: Vec<String>,
    ) {
        self.failed.retain(|f| f.id != id);
        self.failed.push(Failed {
            id: id.to_owned(),
            thread: thread.to_owned(),
            text: text.to_owned(),
            reason: reason.to_owned(),
            attachments,
            retryable: true,
        });
    }

    /// Puts the failed messages saved before a restart in front of the newer ones.
    pub fn restore_failed(&mut self, saved: Vec<Failed>) {
        let newer = std::mem::take(&mut self.failed);
        self.failed.extend(
            saved
                .into_iter()
                .filter(|s| !newer.iter().any(|f| f.id == s.id)),
        );
        self.failed.extend(newer);
    }

    /// Every failed message the core keeps, oldest first.
    #[must_use]
    pub fn all_failed(&self) -> &[Failed] {
        &self.failed
    }

    /// Every row of `thread` that follows the transcript: the messages pi just took, the queued
    /// ones in queue order, the failed ones, then those being sent or waiting, each oldest first.
    /// A message id shows once, as the first of these it has: the transcript entry, the queued
    /// row, the started row, the sending row.
    #[must_use]
    pub fn rows(&self, thread: &str, list: Listing<'_>) -> Vec<Row> {
        let Listing {
            shown,
            queue,
            started,
            failed: host,
            answers,
            editing,
        } = list;
        let queued = |id: &str| queue.iter().any(|q| q.id == id);
        let listed = |id: &str| shown(id) || queued(id) || started.iter().any(|s| s.id == id);
        let taken = started
            .iter()
            .filter(|s| !shown(&s.id) && !queued(&s.id))
            .map(|s| Row::on_its_way(&s.id, &s.text, s.attachments.clone(), RowState::Started));
        let in_queue = queue
            .iter()
            .filter(|q| !q.deleted && !shown(&q.id))
            .map(|q| Row::queued(q, editing));
        let pending = self.is_pending(thread);
        let own = self
            .failed
            .iter()
            .filter(|f| !host.iter().any(|h| h.id == f.id));
        let failed = host
            .iter()
            .filter(|f| !self.edited.contains(&f.id))
            .chain(own)
            .filter(|f| f.thread == thread && !self.in_flight(&f.id) && !listed(&f.id))
            .map(|f| {
                let mut row = Row::on_its_way(
                    &f.id,
                    &f.text,
                    f.attachments.clone(),
                    RowState::Failed(f.reason.clone()),
                );
                row.can_retry = f.retryable && !pending;
                row.can_edit = !editing;
                row
            });
        let answers = answers
            .into_iter()
            .filter(|a| !listed(&a.id) && !host.iter().any(|h| h.id == a.id));
        let sending = self
            .pending
            .iter()
            .filter(|p| p.thread == thread && p.shows_row && !listed(&p.message_id))
            .map(|p| {
                Row::on_its_way(
                    &p.message_id,
                    &p.text,
                    p.attachments.clone(),
                    RowState::Sending,
                )
            });
        let waiting = self
            .waiting
            .iter()
            .filter(|w| w.thread == thread && !listed(&w.id))
            .map(|w| {
                let state = if w.sending {
                    RowState::Sending
                } else {
                    RowState::Waiting { left: w.left }
                };
                let mut row = Row::on_its_way(&w.id, &w.text, Vec::new(), state);
                row.can_cancel = !w.left && !w.sending;
                row
            });
        taken
            .chain(in_queue)
            .chain(failed)
            .chain(answers)
            .chain(sending)
            .chain(waiting)
            .collect()
    }

    /// Keeps a failed message the host does not keep.
    pub fn keep_failed(&mut self, failed: Failed) {
        self.failed.retain(|f| f.id != failed.id);
        self.failed.push(failed);
    }

    /// Takes the failed message `id` of `thread` to send it again. None while another send of
    /// that thread waits for the host, and when it cannot be sent as it was.
    pub fn take_for_retry(&mut self, id: &str, thread: &str, host: &[Failed]) -> Option<Failed> {
        let failed = self.find_failed(id, thread, host)?;
        if !failed.retryable || self.is_pending(thread) || self.in_flight(id) {
            return None;
        }
        self.drop_failed(id);
        Some(failed)
    }

    /// Takes the failed message `id` of `thread` to move it into the composer.
    pub fn take_for_edit(&mut self, id: &str, thread: &str, host: &[Failed]) -> Option<Failed> {
        let failed = self.find_failed(id, thread, host)?;
        self.drop_failed(id);
        if host.iter().any(|h| h.id == id) {
            self.edited.push(id.to_owned());
        }
        Some(failed)
    }

    fn find_failed(&self, id: &str, thread: &str, host: &[Failed]) -> Option<Failed> {
        host.iter()
            .filter(|f| !self.edited.iter().any(|e| e == id && f.id == id))
            .chain(&self.failed)
            .find(|f| f.id == id && f.thread == thread)
            .cloned()
    }

    /// Adds a message behind the waiting ones.
    pub fn wait(&mut self, id: &str, thread: &str, text: &str, action: WaitingAction) {
        self.waiting.push(Waiting {
            id: id.to_owned(),
            thread: thread.to_owned(),
            text: text.to_owned(),
            action,
            left: false,
            sending: false,
        });
    }

    /// Puts the messages saved before a restart, as (id, thread, text, left), in front of the newer
    /// ones. An id already held keeps the one in memory.
    pub fn restore_waiting(&mut self, saved: Vec<(String, String, String, bool)>) {
        let newer = std::mem::take(&mut self.waiting);
        for (id, thread, text, left) in saved {
            if !newer.iter().any(|w| w.id == id) {
                self.waiting.push(Waiting {
                    id,
                    thread,
                    text,
                    action: WaitingAction::Send,
                    left,
                    sending: false,
                });
            }
        }
        self.waiting.extend(newer);
    }

    /// Every waiting message, oldest first.
    #[must_use]
    pub fn waiting(&self) -> &[Waiting] {
        &self.waiting
    }

    /// The waiting message `id`.
    #[must_use]
    pub fn waiting_message(&self, id: &str) -> Option<&Waiting> {
        self.waiting.iter().find(|w| w.id == id)
    }

    /// The ids of the messages that may go now: the oldest of each thread, when no other message
    /// of that thread is on its way.
    #[must_use]
    pub fn next_waiting(&self) -> Vec<String> {
        let sending = self.waiting.iter().filter(|w| w.sending);
        let mut seen: Vec<&str> = self
            .pending
            .iter()
            .map(|p| p.thread.as_str())
            .chain(sending.map(|w| w.thread.as_str()))
            .collect();
        let mut next = Vec::new();
        for waiting in &self.waiting {
            if !seen.contains(&waiting.thread.as_str()) {
                seen.push(&waiting.thread);
                next.push(waiting.id.clone());
            }
        }
        next
    }

    /// Marks the message `id` as on its way; `left` once the host may have it.
    pub fn start_waiting(&mut self, id: &str, left: bool) {
        if let Some(waiting) = self.waiting.iter_mut().find(|w| w.id == id) {
            waiting.sending = true;
            waiting.left |= left;
        }
    }

    /// Takes the message `id` out of the waiting ones, as the host's answer does.
    pub fn take_waiting(&mut self, id: &str) -> Option<Waiting> {
        let at = self.waiting.iter().position(|w| w.id == id)?;
        Some(self.waiting.remove(at))
    }

    /// Cancels the message `id`, which only one the host cannot have allows. True when it was removed.
    pub fn cancel_waiting(&mut self, id: &str) -> bool {
        let cancellable = self
            .waiting_message(id)
            .is_some_and(|w| !w.left && !w.sending);
        cancellable && self.take_waiting(id).is_some()
    }

    /// Records that a message taken out of the waiting ones was not taken.
    pub fn fail_waiting(&mut self, waiting: &Waiting, reason: &str) {
        self.fail(
            &waiting.id,
            &waiting.thread,
            &waiting.text,
            reason,
            Vec::new(),
        );
    }

    /// Ends the session. With `repeatable`, the sends the host did not answer wait again under
    /// their message ids, ahead of the newer ones. Without it, every message the host may have
    /// fails with `reason`.
    pub fn end_session(&mut self, repeatable: bool, reason: &str) {
        let mut unanswered: Vec<Waiting> = std::mem::take(&mut self.pending)
            .into_iter()
            .map(|p| Waiting {
                id: p.message_id,
                thread: p.thread,
                text: p.text,
                action: WaitingAction::Send,
                left: true,
                sending: false,
            })
            .collect();
        unanswered.append(&mut self.waiting);
        for mut waiting in unanswered {
            waiting.sending = false;
            waiting.action = WaitingAction::Send;
            if waiting.left && !repeatable {
                self.fail_waiting(&waiting, reason);
            } else {
                self.waiting.push(waiting);
            }
        }
    }

    /// Forgets every waiting message, as the end of a pairing does.
    pub fn clear_waiting(&mut self) {
        self.waiting.clear();
    }

    /// The failed messages of `thread`, oldest first.
    #[must_use]
    pub fn failed(&self, thread: &str) -> Vec<&Failed> {
        self.failed.iter().filter(|f| f.thread == thread).collect()
    }

    /// Forgets the failed message `id`.
    pub fn drop_failed(&mut self, id: &str) {
        self.failed.retain(|f| f.id != id);
    }

    /// Forgets every failed message, as the end of a pairing does.
    pub fn clear_failed(&mut self) {
        self.failed.clear();
    }

    /// Whether a send for `thread` waits for the host.
    #[must_use]
    pub fn is_pending(&self, thread: &str) -> bool {
        self.pending.iter().any(|p| p.thread == thread)
    }

    /// Forgets every waiting send, as a lost connection does.
    pub fn clear(&mut self) {
        self.pending.clear();
    }

    /// Marks the send `id` to end once the thread of workspace and session shows running.
    pub fn await_running(&mut self, id: &str, workspace: &str, session: &str) {
        if let Some(p) = self.pending.iter_mut().find(|p| p.id == id) {
            p.watch = Some((workspace.to_owned(), session.to_owned()));
        }
    }

    /// The workspace and session of every send that waits for its thread to run.
    #[must_use]
    pub fn watched(&self) -> Vec<(String, String)> {
        let mut watched: Vec<(String, String)> = Vec::new();
        for pending in &self.pending {
            if let Some(w) = &pending.watch
                && !watched.contains(w)
            {
                watched.push(w.clone());
            }
        }
        watched
    }

    /// Ends the waiting of every send for the thread; returns their ids.
    pub fn release_running(&mut self, workspace: &str, session: &str) -> Vec<String> {
        let mut released = Vec::new();
        for pending in &mut self.pending {
            if pending
                .watch
                .as_ref()
                .is_some_and(|(w, s)| w == workspace && s == session)
            {
                pending.watch = None;
                released.push(pending.id.clone());
            }
        }
        released
    }

    /// Whether a failed send's text may go back into the composer: it is empty, or it holds an older send's text the user did not touch.
    #[must_use]
    pub fn may_restore(
        &self,
        key: &str,
        seq: u32,
        text: &str,
        current: &str,
        edit_count: u64,
    ) -> bool {
        if text.is_empty() {
            return false;
        }
        let older = self.rollback.as_ref().is_some_and(|last| {
            last.key == key
                && last.seq < seq
                && last.edit_count == edit_count
                && current == last.text
        });
        current.is_empty() || older
    }

    /// Records the text put back, with the edit count after the put-back.
    pub fn record_restore(&mut self, key: &str, seq: u32, text: &str, edit_count: u64) {
        self.rollback = Some(Rollback {
            key: key.to_owned(),
            seq,
            text: text.to_owned(),
            edit_count,
        });
    }

    /// Hides attachments while the send or removal `owner` is in flight.
    pub fn hide(&mut self, owner: &str, ids: Vec<String>) {
        self.hidden.retain(|(o, _)| o != owner);
        self.hidden.push((owner.to_owned(), ids));
        self.collect_hidden();
    }

    /// Shows the attachments that `owner` hid again. True when it hid any.
    pub fn unhide(&mut self, owner: &str) -> bool {
        let before = self.hidden.len();
        self.hidden.retain(|(o, _)| o != owner);
        self.collect_hidden();
        self.hidden.len() != before
    }

    /// The ids of the hidden attachments.
    #[must_use]
    pub fn hidden(&self) -> &[String] {
        &self.hidden_ids
    }

    fn collect_hidden(&mut self) {
        self.hidden_ids = self
            .hidden
            .iter()
            .flat_map(|(_, ids)| ids.iter().cloned())
            .collect();
    }
}
