//! A small memory-only cache of values per thread, newest last, with a count limit.

/// How many threads viewed before the open one the cache keeps.
pub const RECENT_THREADS: usize = 10;

/// Values per thread key, newest last; the oldest goes when there are more than `capacity`.
#[derive(Debug)]
pub struct ThreadCache<T> {
    capacity: usize,
    entries: Vec<(String, T)>,
}

impl<T> ThreadCache<T> {
    /// An empty cache that keeps at most `capacity` entries.
    #[must_use]
    pub fn new(capacity: usize) -> Self {
        Self {
            capacity,
            entries: Vec::new(),
        }
    }

    /// Inserts or replaces `key` as the newest entry, then drops the oldest entries beyond `capacity`.
    pub fn put(&mut self, key: &str, value: T) {
        self.entries.retain(|(k, _)| k != key);
        self.entries.push((key.to_owned(), value));
        if self.entries.len() > self.capacity {
            let extra = self.entries.len() - self.capacity;
            self.entries.drain(..extra);
        }
    }

    /// The value held for `key`.
    #[must_use]
    pub fn get(&self, key: &str) -> Option<&T> {
        self.entries.iter().find(|(k, _)| k == key).map(|(_, v)| v)
    }

    /// Moves an existing entry to the newest place; nothing for a missing key.
    pub fn touch(&mut self, key: &str) {
        if let Some(at) = self.entries.iter().position(|(k, _)| k == key) {
            let entry = self.entries.remove(at);
            self.entries.push(entry);
        }
    }

    /// The value held for `key`, to change in place.
    pub fn get_mut(&mut self, key: &str) -> Option<&mut T> {
        self.entries
            .iter_mut()
            .find(|(k, _)| k == key)
            .map(|(_, v)| v)
    }

    /// Removes and returns the value held for `key`.
    pub fn take(&mut self, key: &str) -> Option<T> {
        let at = self.entries.iter().position(|(k, _)| k == key)?;
        Some(self.entries.remove(at).1)
    }
}
