//! Values the user picked that the desktop has not confirmed yet, at most one per setting.

use std::collections::BTreeMap;

#[derive(Debug)]
struct Pending<I, V> {
    id: I,
    value: V,
    accepted: bool,
}

/// The held values: `K` names the setting, `I` the request that set the value.
#[derive(Debug)]
pub struct PendingValues<K, I, V> {
    entries: BTreeMap<K, Pending<I, V>>,
}

impl<K, I, V> Default for PendingValues<K, I, V> {
    fn default() -> Self {
        Self {
            entries: BTreeMap::new(),
        }
    }
}

impl<K: Ord + Clone, I: PartialEq, V> PendingValues<K, I, V> {
    /// Holds `value` for `key`, replacing an older one.
    pub fn start(&mut self, key: K, id: I, value: V) {
        self.entries.insert(
            key,
            Pending {
                id,
                value,
                accepted: false,
            },
        );
    }

    /// The setting whose held value the request `id` set; None once it was replaced or dropped.
    #[must_use]
    pub fn key_of(&self, id: &I) -> Option<&K> {
        self.entries
            .iter()
            .find(|(_, pending)| pending.id == *id)
            .map(|(key, _)| key)
    }

    /// The desktop took the request.
    pub fn accept(&mut self, id: &I) {
        if let Some(pending) = self.entries.values_mut().find(|p| p.id == *id) {
            pending.accepted = true;
        }
    }

    /// Drops the value the failed request set. False when it was replaced already.
    pub fn fail(&mut self, id: &I) -> bool {
        let before = self.entries.len();
        self.entries.retain(|_, pending| pending.id != *id);
        self.entries.len() != before
    }

    /// The desktop's state has the value now: stops holding an accepted one.
    pub fn confirm(&mut self, key: &K) {
        if self.entries.get(key).is_some_and(|p| p.accepted) {
            self.entries.remove(key);
        }
    }

    /// Stops holding every accepted value.
    pub fn confirm_all(&mut self) {
        self.entries.retain(|_, pending| !pending.accepted);
    }

    /// Stops holding the accepted value of request `id`.
    pub fn expire(&mut self, id: &I) {
        self.entries
            .retain(|_, pending| !(pending.accepted && pending.id == *id));
    }

    /// Drops every value whose request was not answered, and returns their settings.
    pub fn drop_unanswered(&mut self) -> Vec<K> {
        let dropped: Vec<K> = self
            .entries
            .iter()
            .filter(|(_, pending)| !pending.accepted)
            .map(|(key, _)| key.clone())
            .collect();
        self.entries.retain(|_, pending| pending.accepted);
        dropped
    }

    /// Stops holding the value of a setting, answered or not.
    pub fn remove(&mut self, key: &K) {
        self.entries.remove(key);
    }

    /// The held value of a setting.
    #[must_use]
    pub fn shown(&self, key: &K) -> Option<&V> {
        self.entries.get(key).map(|pending| &pending.value)
    }

    /// The settings that hold a value.
    pub fn keys(&self) -> impl Iterator<Item = &K> {
        self.entries.keys()
    }
}
