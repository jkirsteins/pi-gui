//! Outgoing messages: the sends waiting for the host, the messages waiting for a connection, the
//! messages the host did not take, what a failed send puts back, and the attachments hidden while a
//! send is in flight.

const MAX_FAILED: usize = 50;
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
    /// Whether it had waited for a connection; such a message is never dropped for a newer one.
    pub waited: bool,
}

/// What a failed send does on this surface.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub enum SendFailure {
    /// The window puts the text back into the composer.
    RestoreText,
    /// The phone shows the host's error under the composer.
    #[default]
    ShowError,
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
    /// The host's error to show, when it refused and this surface shows it.
    pub error: Option<String>,
    /// The text to put back into the composer, when it refused and this surface puts it back.
    pub restore: Option<String>,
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
    failure: SendFailure,
    pending: Vec<Pending>,
    waiting: Vec<Waiting>,
    failed: Vec<Failed>,
    rollback: Option<Rollback>,
    hidden: Option<(String, Vec<String>)>,
}

impl Outgoing {
    /// An empty list for a surface with the given failure rule.
    #[must_use]
    pub fn new(failure: SendFailure) -> Self {
        Self {
            failure,
            pending: Vec::new(),
            waiting: Vec::new(),
            failed: Vec::new(),
            rollback: None,
            hidden: None,
        }
    }

    /// Records a send of `text` for `thread` under `id`; the message carries `message_id`.
    pub fn begin(&mut self, thread: &str, id: &str, message_id: &str, text: &str) {
        self.pending.push(Pending {
            id: id.to_owned(),
            thread: thread.to_owned(),
            text: text.to_owned(),
            message_id: message_id.to_owned(),
            watch: None,
        });
    }

    /// Whether the message `id` waits, or waits for the host's answer.
    #[must_use]
    pub fn holds(&self, id: &str) -> bool {
        self.waiting.iter().any(|w| w.id == id) || self.pending.iter().any(|p| p.message_id == id)
    }

    /// Forgets a send that never left.
    pub fn cancel(&mut self, id: &str) {
        self.pending.retain(|p| p.id != id);
    }

    /// Ends the send `id` with the host's answer. None when no such send is waiting.
    pub fn settle(&mut self, id: &str, ok: bool, error: Option<String>) -> Option<Settled> {
        let at = self.pending.iter().position(|p| p.id == id)?;
        let pending = self.pending.remove(at);
        let shows = !ok && self.failure == SendFailure::ShowError;
        let restores = !ok && self.failure == SendFailure::RestoreText;
        if !ok {
            self.add_failed(
                &pending.message_id,
                &pending.thread,
                &pending.text,
                error.as_deref().unwrap_or(NOT_SENT),
                false,
            );
        }
        Some(Settled {
            message_id: pending.message_id,
            thread: pending.thread,
            restore: restores.then(|| pending.text.clone()),
            text: pending.text,
            error: if shows { error } else { None },
        })
    }

    fn add_failed(&mut self, id: &str, thread: &str, text: &str, reason: &str, waited: bool) {
        if text.trim().is_empty() {
            return;
        }
        self.failed.push(Failed {
            id: id.to_owned(),
            thread: thread.to_owned(),
            text: text.to_owned(),
            reason: reason.to_owned(),
            waited,
        });
        if self.failed.iter().filter(|f| !f.waited).count() > MAX_FAILED
            && let Some(oldest) = self.failed.iter().position(|f| !f.waited)
        {
            self.failed.remove(oldest);
        }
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
        self.add_failed(&waiting.id, &waiting.thread, &waiting.text, reason, true);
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

    /// Hides attachments while the send `send` is in flight; a newer send replaces the older one's.
    pub fn hide(&mut self, send: &str, ids: Vec<String>) {
        self.hidden = Some((send.to_owned(), ids));
    }

    /// Shows the attachments again when `send` still owns the hiding.
    pub fn unhide(&mut self, send: &str) -> bool {
        if self.hidden.as_ref().is_some_and(|(owner, _)| owner == send) {
            self.hidden = None;
            return true;
        }
        false
    }

    /// The ids of the hidden attachments.
    #[must_use]
    pub fn hidden(&self) -> &[String] {
        self.hidden.as_ref().map_or(&[], |(_, ids)| ids)
    }
}
