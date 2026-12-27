//! The open thread's transcript: which thread is open, the first row held and the rows.

/// A row that knows its position in the thread.
pub trait Indexed {
    /// The position of the row in the thread.
    fn index(&self) -> u32;
}

/// Whether a splice fitted what is held.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Splice {
    /// The rows were replaced.
    Fits,
    /// Nothing changed; the whole transcript is needed.
    DoesNotFit,
}

/// The rows of the open thread.
#[derive(Debug)]
pub struct Transcript<R> {
    thread: Option<String>,
    start: u32,
    rows: Vec<R>,
    older_in_flight: Option<u32>,
    known: bool,
    confirmed: bool,
}

impl<R> Default for Transcript<R> {
    fn default() -> Self {
        Self {
            thread: None,
            start: 0,
            rows: Vec::new(),
            older_in_flight: None,
            known: false,
            confirmed: false,
        }
    }
}

impl<R> Transcript<R> {
    /// Opens a thread, or closes the open one: the rows are cleared.
    pub fn open(&mut self, thread: Option<String>) {
        self.thread = thread;
        self.start = 0;
        self.rows.clear();
        self.older_in_flight = None;
        self.known = false;
    }

    /// Opens `thread` with the rows `held` (first index and rows) or with none, and returns the
    /// thread left: its first index and rows, when they came from a cache or a host answer.
    pub fn switch(
        &mut self,
        thread: Option<String>,
        held: Option<(u32, Vec<R>)>,
    ) -> Option<(String, u32, Vec<R>)> {
        let left = self.thread.take().filter(|_| self.known);
        let left_start = self.start;
        let left_rows = std::mem::take(&mut self.rows);
        self.known = held.is_some();
        self.confirmed = false;
        self.thread = thread;
        self.older_in_flight = None;
        match held {
            Some((start, rows)) => {
                self.start = start;
                self.rows = rows;
            }
            None => self.start = 0,
        }
        left.map(|t| (t, left_start, left_rows))
    }

    /// Whether a host page confirmed the rows since the thread opened or since `unconfirm`.
    #[must_use]
    pub fn confirmed(&self) -> bool {
        self.confirmed
    }

    /// The rows stay, but no host page confirms them any more: a new session began.
    pub fn unconfirm(&mut self) {
        self.confirmed = false;
    }

    /// Whether the rows come from a cache entry or from a host answer since the thread opened.
    #[must_use]
    pub fn known(&self) -> bool {
        self.known
    }

    /// The open thread.
    #[must_use]
    pub fn thread(&self) -> Option<&str> {
        self.thread.as_deref()
    }

    /// The rows held.
    #[must_use]
    pub fn rows(&self) -> &[R] {
        &self.rows
    }

    /// The index of the first row held.
    #[must_use]
    pub fn start(&self) -> u32 {
        self.start
    }

    /// The `before` value of the older page in flight.
    #[must_use]
    pub fn older_in_flight(&self) -> Option<u32> {
        self.older_in_flight
    }

    /// Forgets the older page in flight.
    pub fn cancel_older(&mut self) {
        self.older_in_flight = None;
    }

    /// Replaces every row of `thread`. False when another thread is open.
    pub fn replace_all(&mut self, thread: &str, rows: Vec<R>) -> bool {
        if self.thread.as_deref() != Some(thread) {
            return false;
        }
        self.rows = rows;
        self.start = 0;
        self.known = true;
        self.confirmed = true;
        true
    }

    /// Replaces `delete` rows at `start` with `rows`, when the patch was made against `base_len` rows.
    pub fn splice(
        &mut self,
        thread: &str,
        base_len: usize,
        start: usize,
        delete: usize,
        rows: Vec<R>,
    ) -> Splice {
        if self.thread.as_deref() != Some(thread)
            || self.rows.len() != base_len
            || start.saturating_add(delete) > base_len
        {
            return Splice::DoesNotFit;
        }
        self.rows.splice(start..start + delete, rows);
        self.known = true;
        self.confirmed = true;
        Splice::Fits
    }

    /// The `before` index to ask for, when older rows can be requested now.
    pub fn older_request(&mut self, can_ask: bool, thread_listed: bool) -> Option<(String, u32)> {
        let thread = self.thread.clone()?;
        if !can_ask || self.start == 0 || self.older_in_flight.is_some() || !thread_listed {
            return None;
        }
        self.older_in_flight = Some(self.start);
        Some((thread, self.start))
    }
}

impl<R: Indexed> Transcript<R> {
    /// Keeps the rows before `start` and appends `rows`, when `thread` is open.
    pub fn replace_from(&mut self, thread: &str, start: u32, rows: Vec<R>) {
        if self.thread.as_deref() != Some(thread) {
            return;
        }
        self.rows.retain(|r| r.index() < start);
        self.rows.extend(rows);
        self.start = self.rows.first().map_or(start, Indexed::index);
        self.known = true;
        self.confirmed = true;
    }

    /// Merges a snapshot's page of `thread` into the rows held: the rows before `start` stay and
    /// the page replaces the rest. A page that starts after the end of the rows held replaces all rows.
    /// True when an older page was in flight: its request is dropped and must be asked again.
    #[allow(
        clippy::cast_possible_truncation,
        reason = "a transcript page holds at most a few hundred rows, far below 2^32"
    )]
    pub fn merge_page(&mut self, thread: &str, start: u32, rows: Vec<R>) -> bool {
        if self.thread.as_deref() != Some(thread) {
            return false;
        }
        let dropped = self.older_in_flight.take().is_some();
        if start > self.start + self.rows.len() as u32 {
            self.rows = rows;
            self.start = start;
            self.known = true;
            self.confirmed = true;
        } else {
            self.replace_from(thread, start, rows);
        }
        dropped
    }

    /// Joins the older page asked for in front of the rows held.
    #[allow(
        clippy::cast_possible_truncation,
        reason = "a transcript page holds at most a few hundred rows, far below 2^32"
    )]
    pub fn apply_older(&mut self, thread: &str, start: u32, rows: Vec<R>) {
        let end = start + rows.len() as u32;
        if self.thread.as_deref() != Some(thread) || self.older_in_flight != Some(end) {
            return;
        }
        self.older_in_flight = None;
        if start >= self.start || start + (rows.len() as u32) < self.start {
            return;
        }
        let held = self.start;
        let mut joined: Vec<_> = rows.into_iter().filter(|r| r.index() < held).collect();
        joined.append(&mut self.rows);
        self.rows = joined;
        self.start = start;
    }
}
