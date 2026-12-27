//! Outgoing messages: the sends waiting for the host, what a failed send puts back, and the
//! attachments hidden while a send is in flight.

/// What a failed send does on this surface.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub enum SendFailure {
    /// The window puts the text back into the composer.
    RestoreText,
    /// The phone shows the host's error under the composer.
    #[default]
    ShowError,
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
    watch: Option<(String, String)>,
}

/// A send the host answered.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Settled {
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
            rollback: None,
            hidden: None,
        }
    }

    /// Records a send of `text` for `thread` under `id`.
    pub fn begin(&mut self, thread: &str, id: &str, text: &str) {
        self.pending.push(Pending {
            id: id.to_owned(),
            thread: thread.to_owned(),
            text: text.to_owned(),
            watch: None,
        });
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
        Some(Settled {
            thread: pending.thread,
            restore: restores.then(|| pending.text.clone()),
            text: pending.text,
            error: if shows { error } else { None },
        })
    }

    /// Whether a send for `thread` waits for the host.
    #[must_use]
    pub fn is_pending(&self, thread: &str) -> bool {
        self.pending.iter().any(|p| p.thread == thread)
    }

    /// Forgets every send, as a lost connection does.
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
