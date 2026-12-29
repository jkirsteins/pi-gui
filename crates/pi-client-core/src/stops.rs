//! The stops the user pressed, held until their run ends.

use crate::pending_values::PendingValues;
use crate::thread_actions::can_stop;

/// How long an answered stop is held for a thread that still looks running.
pub const STOP_HOLD_MS: u32 = 2000;

const STOPPING: &str = "Stopping...";

/// What a running thread's status line says: that it stops, or `live`.
#[must_use]
pub fn running_text(stopping: bool, live: &str) -> String {
    if stopping { STOPPING } else { live }.to_owned()
}

/// The held stops, at most one per thread: `K` names the thread, `I` the stop request.
#[derive(Debug)]
pub struct Stops<K, I> {
    held: PendingValues<K, I, ()>,
}

impl<K, I> Default for Stops<K, I> {
    fn default() -> Self {
        Self {
            held: PendingValues::default(),
        }
    }
}

impl<K: Ord + Clone, I: PartialEq> Stops<K, I> {
    /// Holds the stop `id`. False, with nothing held, when the thread cannot be stopped or a stop is held already.
    pub fn begin(&mut self, thread: K, id: I, running: bool, led: bool) -> bool {
        if !can_stop(running, led) || self.held.shown(&thread).is_some() {
            return false;
        }
        self.held.start(thread, id, ());
        true
    }

    /// Whether the thread runs and a stop of it is held.
    #[must_use]
    pub fn is_stopping(&self, thread: &K, running: bool) -> bool {
        running && self.held.shown(thread).is_some()
    }

    /// The host answered the stop `id`. A failed one is dropped. A successful one stays held: the
    /// surface calls `expired` after the returned milliseconds. None when the stop is not held.
    pub fn settled(&mut self, id: &I, ok: bool) -> Option<u32> {
        if !ok {
            self.held.fail(id);
            return None;
        }
        self.held.key_of(id)?;
        self.held.accept(id);
        Some(STOP_HOLD_MS)
    }

    /// The hold of an answered stop ran out.
    pub fn expired(&mut self, id: &I) {
        self.held.expire(id);
    }

    /// The thread's status is known: a thread that does not run has no stop.
    pub fn thread_status(&mut self, thread: &K, running: bool) {
        if !running {
            self.held.remove(thread);
        }
    }

    /// The threads with a held stop.
    pub fn threads(&self) -> impl Iterator<Item = &K> {
        self.held.keys()
    }

    /// The session ended: no stop is held.
    pub fn end_session(&mut self) {
        self.held = PendingValues::default();
    }
}
