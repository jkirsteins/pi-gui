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
}

impl<R> Default for Transcript<R> {
    fn default() -> Self {
        Self {
            thread: None,
            start: 0,
            rows: Vec::new(),
            older_in_flight: None,
        }
    }
}

impl<R> Transcript<R> {
    /// Opens a thread, or closes the open one: the rows are cleared.
    pub fn open(&mut self, thread: Option<String>) {
        self.thread = thread;
        self.clear_rows();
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

    /// Clears the rows for a snapshot: no rows, start 0, no older page in flight.
    pub fn clear_rows(&mut self) {
        self.start = 0;
        self.rows.clear();
        self.older_in_flight = None;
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
