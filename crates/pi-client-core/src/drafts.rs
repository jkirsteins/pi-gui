//! Drafts: the text of each thread's composer, and the window's sync of its draft with the host.

use crate::thread_cache::{RECENT_THREADS, ThreadCache};
use std::collections::HashMap;

/// The draft text of each thread the client holds.
#[derive(Debug, Default)]
pub struct Drafts {
    threads: HashMap<String, Held>,
    recent: Vec<String>,
}

#[derive(Debug, Default)]
struct Held {
    text: String,
    edits: u64,
}

impl Drafts {
    /// Records the text of a thread's composer after an edit.
    pub fn edit(&mut self, thread: &str, text: &str) {
        let held = self.threads.entry(thread.to_owned()).or_default();
        text.clone_into(&mut held.text);
        held.edits += 1;
        if !self.recent.iter().any(|t| t == thread) {
            self.recent.push(thread.to_owned());
        }
    }

    /// Empties a thread's draft, as a send does.
    pub fn clear(&mut self, thread: &str) {
        self.edit(thread, "");
    }

    /// Records `open` as the most recent thread and drops the drafts of the threads that are
    /// neither open nor among the `RECENT_THREADS` threads viewed before it.
    pub fn keep_recent(&mut self, open: Option<&str>) {
        if let Some(open) = open {
            self.recent.retain(|t| t != open);
            self.recent.push(open.to_owned());
        }
        let kept = if open.is_some() {
            RECENT_THREADS + 1
        } else {
            RECENT_THREADS
        };
        let from = self.recent.len().saturating_sub(kept);
        self.recent.drain(..from);
        let recent = &self.recent;
        self.threads.retain(|thread, _| recent.contains(thread));
    }

    /// The draft held for a thread.
    #[must_use]
    pub fn text(&self, thread: &str) -> Option<&str> {
        self.threads.get(thread).map(|h| h.text.as_str())
    }

    /// How many times a thread's draft changed.
    #[must_use]
    pub fn edit_count(&self, thread: &str) -> u64 {
        self.threads.get(thread).map_or(0, |h| h.edits)
    }

    /// Every draft held, in no order: thread and text.
    pub fn all(&self) -> impl Iterator<Item = (&str, &str)> {
        self.threads
            .iter()
            .map(|(thread, held)| (thread.as_str(), held.text.as_str()))
    }
}

/// Persist, state and command snapshots restore saved or submitted text. They must not overwrite a newer local edit.
#[must_use]
pub fn should_adopt_composer_snapshot(source: Option<&str>, local_edit_pending: bool) -> bool {
    if !local_edit_pending {
        return true;
    }
    !matches!(source, Some("persist" | "state" | "command"))
}

/// A thread of a workspace, the unit the host saves a draft for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Target {
    /// The workspace of the thread.
    pub workspace: String,
    /// The thread.
    pub session: String,
}

impl Target {
    /// The key of the thread: workspace and thread joined.
    #[must_use]
    pub fn key(&self) -> String {
        format!("{}:{}", self.workspace, self.session)
    }
}

/// One save of the draft to the host.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Write {
    /// The id the shell uses to report the save done.
    pub id: u32,
    /// The text saved.
    pub draft: String,
    /// The edit count the text had.
    pub generation: u64,
    /// The key of the thread saved for.
    pub key: String,
    /// The thread saved for.
    pub target: Target,
}

/// What the shell must do after a call.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DraftEffect {
    /// Start the debounce timer, replacing any timer running.
    ArmTimer {
        /// The delay in milliseconds.
        ms: u32,
    },
    /// Stop the debounce timer.
    CancelTimer,
    /// Send the write to the host as a debounced save.
    Save(Write),
}

/// The result of a call: text to show, and the effects to run.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct DraftOutcome {
    /// The text the composer shows now, when it changed.
    pub show: Option<String>,
    /// What the shell must do.
    pub effects: Vec<DraftEffect>,
}

/// What an explicit flush asks the shell after a step.
#[derive(Debug, PartialEq, Eq)]
pub enum FlushStep {
    /// The thread is not the one the composer shows.
    Stale,
    /// Wait for these writes, then ask again.
    Wait(Vec<u32>, Vec<DraftEffect>),
    /// Send this write and wait for it.
    Write(Write, Vec<DraftEffect>),
    /// The latest text is saved.
    Done(Vec<DraftEffect>),
    /// An edit came in meanwhile; write again.
    Again,
}

/// The debounce delay of a draft save.
pub const SAVE_DELAY_MS: u32 = 350;

/// The window's draft: the text, its edit count, and the saves to the host.
#[derive(Debug, Default)]
pub struct DraftSync {
    selected: Option<Target>,
    hydrated: String,
    handled_nonce: u64,
    edits: u64,
    acknowledged: u64,
    text: String,
    persisted: String,
    pending: Option<Write>,
    in_flight: Vec<Write>,
    timer: Option<Write>,
    last_inputs: Option<(String, String, String)>,
    next_write: u32,
    recent: Option<ThreadCache<Recent>>,
    awaiting: Option<Awaiting>,
    queued: Vec<DraftEffect>,
}

/// A selection the host has not answered yet: what the composer held when it opened.
#[derive(Debug)]
struct Awaiting {
    edits: u64,
    shown: String,
    local: Local,
}

/// Whether a thread's text is newer than the host's draft.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Local {
    /// The host holds the text.
    Saved,
    /// The text was typed and its save is not confirmed.
    Unsaved,
    /// The text was typed while an open waited for the host's draft, which was empty-shown or not.
    TypedDuringOpen { shown_at_open: String },
}

/// The text last shown for a thread, and whether it is newer than the host's.
#[derive(Debug, Clone)]
struct Recent {
    text: String,
    local: Local,
}

impl DraftSync {
    /// The thread the composer shows now.
    pub fn set_selected(&mut self, target: Option<Target>) {
        self.selected = target;
    }

    /// The text of the composer.
    #[must_use]
    pub fn text(&self) -> &str {
        &self.text
    }

    /// Whether a selection waits for the host's answer: composer actions must not target a thread yet.
    #[must_use]
    pub fn awaits_host(&self) -> bool {
        self.awaiting.is_some()
    }

    /// How many times the composer text changed in this window.
    #[must_use]
    pub fn edit_count(&self) -> u64 {
        self.edits
    }

    /// Whether the composer text changed since the host last held it.
    #[must_use]
    pub fn edit_pending(&self) -> bool {
        self.edits > self.acknowledged
    }

    /// The key of the thread the composer shows; empty when it shows none.
    #[must_use]
    pub fn selected_key(&self) -> String {
        self.selected.as_ref().map(Target::key).unwrap_or_default()
    }

    fn has_write(&self, key: &str) -> bool {
        self.in_flight.iter().any(|w| w.key == key)
            || self.pending.as_ref().is_some_and(|w| w.key == key)
            || self.timer.as_ref().is_some_and(|w| w.key == key)
    }

    /// Keeps the composer text of a thread for a later selection, with whether it is newer than the host's.
    fn remember_for(&mut self, key: &str) {
        if key.is_empty() {
            return;
        }
        let local = if let Some(awaiting) = &self.awaiting {
            match &awaiting.local {
                Local::TypedDuringOpen { .. } => awaiting.local.clone(),
                _ if self.edits > awaiting.edits => Local::TypedDuringOpen {
                    shown_at_open: awaiting.shown.clone(),
                },
                other => other.clone(),
            }
        } else if self.edits > self.acknowledged || self.has_write(key) {
            Local::Unsaved
        } else {
            Local::Saved
        };
        let text = self.text.clone();
        self.recent
            .get_or_insert_with(|| ThreadCache::new(RECENT_THREADS + 1))
            .put(key, Recent { text, local });
    }

    fn remember(&mut self) {
        let key = self.selected_key();
        self.remember_for(&key);
    }

    fn with_queued(&mut self, effects: Vec<DraftEffect>) -> Vec<DraftEffect> {
        let mut all = std::mem::take(&mut self.queued);
        all.extend(effects);
        all
    }

    /// The composer shows another thread: take the host's draft for it, or for the source
    /// "pending-selection" (the host's draft is not known yet) the text last shown for it.
    /// None when it is the thread shown already.
    pub fn select(
        &mut self,
        host_draft: &str,
        nonce: u64,
        source: Option<&str>,
    ) -> Option<DraftOutcome> {
        let key = self.selected_key();
        let pending_selection = source == Some("pending-selection");
        if self.hydrated == key {
            if !pending_selection {
                host_draft.clone_into(&mut self.persisted);
            }
            return None;
        }
        let left = std::mem::replace(&mut self.hydrated, key.clone());
        self.handled_nonce = nonce;
        self.acknowledged = self.edits;
        let mut effects = self.flush_writes();
        self.remember_for(&left);
        let shown = if pending_selection {
            let entry = self
                .recent
                .as_ref()
                .and_then(|r| r.get(&key))
                .cloned()
                .unwrap_or(Recent {
                    text: String::new(),
                    local: Local::Saved,
                });
            self.awaiting = Some(Awaiting {
                edits: self.edits,
                shown: entry.text.clone(),
                local: entry.local,
            });
            entry.text.clone_into(&mut self.persisted);
            entry.text
        } else {
            self.awaiting = None;
            host_draft.clone_into(&mut self.persisted);
            let entry = self
                .recent
                .as_ref()
                .and_then(|r| r.get(&key))
                .filter(|entry| entry.local != Local::Saved)
                .cloned();
            if let Some(entry) = entry {
                // A rollback (a failed selection) must not replace newer local text with main's draft.
                entry.text.clone_into(&mut self.text);
                let awaiting = Awaiting {
                    edits: self.edits,
                    shown: entry.text,
                    local: entry.local,
                };
                self.resolve(&awaiting, host_draft);
                self.text.clone()
            } else {
                host_draft.to_owned()
            }
        };
        self.text.clone_from(&shown);
        effects.extend(self.reconcile());
        self.remember();
        let effects = self.with_queued(effects);
        Some(DraftOutcome {
            show: Some(shown),
            effects,
        })
    }

    /// Puts the host's non-empty draft in front of typed text when the composer showed nothing at the open.
    fn merged(shown_at_open: &str, host_draft: &str, text: &str) -> Option<String> {
        (shown_at_open.is_empty() && !host_draft.is_empty() && host_draft != text)
            .then(|| format!("{host_draft}\n{text}"))
    }

    /// Applies the host's draft to a selection that waited for it, keeping newer local text.
    /// Returns the text to show when it changed.
    fn resolve(&mut self, awaiting: &Awaiting, host_draft: &str) -> Option<String> {
        let key = self.selected_key();
        let left_typed = matches!(awaiting.local, Local::TypedDuringOpen { .. });
        if self.edits > awaiting.edits || left_typed {
            let shown = match &awaiting.local {
                Local::TypedDuringOpen { shown_at_open } => shown_at_open,
                _ => &awaiting.shown,
            };
            if let Some(merged) = Self::merged(shown, host_draft, &self.text) {
                self.text = merged;
            }
            self.edits += 1;
            Some(self.text.clone())
        } else if awaiting.local == Local::Unsaved {
            if !self.has_write(&key) {
                self.edits += 1;
            }
            None
        } else {
            self.acknowledged = self.edits;
            self.pending = None;
            host_draft.clone_into(&mut self.text);
            Some(host_draft.to_owned())
        }
    }

    /// The host's draft changed or was pushed again.
    pub fn host_snapshot(
        &mut self,
        host_draft: &str,
        nonce: u64,
        source: Option<&str>,
    ) -> DraftOutcome {
        host_draft.clone_into(&mut self.persisted);
        let mut outcome = DraftOutcome::default();
        if nonce != self.handled_nonce {
            self.handled_nonce = nonce;
            let local_edit_pending = self.edits > self.acknowledged;
            if let Some(awaiting) = self.awaiting.take() {
                outcome.show = self.resolve(&awaiting, host_draft);
            } else if should_adopt_composer_snapshot(source, local_edit_pending) {
                self.acknowledged = self.edits;
                self.pending = None;
                host_draft.clone_into(&mut self.text);
                outcome.show = Some(host_draft.to_owned());
            }
        }
        let effects = self.reconcile();
        outcome.effects = self.with_queued(effects);
        self.remember();
        outcome
    }

    /// The host answered the open of `target`. When the window left that open with text typed
    /// during it, merges the host's draft in, and queues the save for the next call.
    pub fn open_answered(&mut self, target: &Target, answered: Option<&Target>, host_draft: &str) {
        if answered != Some(target) || self.selected.as_ref() == Some(target) {
            return;
        }
        let key = target.key();
        let Some(entry) = self.recent.as_ref().and_then(|r| r.get(&key)).cloned() else {
            return;
        };
        let Local::TypedDuringOpen { shown_at_open } = &entry.local else {
            return;
        };
        let text = Self::merged(shown_at_open, host_draft, &entry.text).unwrap_or(entry.text);
        self.next_write += 1;
        let write = Write {
            id: self.next_write,
            draft: text.clone(),
            generation: self.edits,
            key: key.clone(),
            target: target.clone(),
        };
        self.in_flight.push(write.clone());
        self.queued.push(DraftEffect::Save(write));
        if let Some(recent) = self.recent.as_mut() {
            recent.put(
                &key,
                Recent {
                    text,
                    local: Local::Unsaved,
                },
            );
        }
    }

    /// The user (or the window) changed the composer text.
    pub fn edit(&mut self, text: &str) -> DraftOutcome {
        if text == self.text {
            return DraftOutcome {
                show: None,
                effects: self.with_queued(Vec::new()),
            };
        }
        text.clone_into(&mut self.text);
        self.edits += 1;
        let effects = self.reconcile();
        self.remember();
        let effects = self.with_queued(effects);
        DraftOutcome {
            show: Some(text.to_owned()),
            effects,
        }
    }

    fn write(&mut self, target: &Target) -> Write {
        self.next_write += 1;
        Write {
            id: self.next_write,
            draft: self.text.clone(),
            generation: self.edits,
            key: target.key(),
            target: target.clone(),
        }
    }

    /// Decides whether the text needs a save, and arms the timer for it.
    fn reconcile(&mut self) -> Vec<DraftEffect> {
        if self
            .awaiting
            .as_ref()
            .is_some_and(|awaiting| self.edits > awaiting.edits)
        {
            // Saving text typed before the host's draft arrived would overwrite that draft.
            return if self.timer.take().is_some() {
                vec![DraftEffect::CancelTimer]
            } else {
                Vec::new()
            };
        }
        let key = self.selected_key();
        let inputs = (self.text.clone(), self.persisted.clone(), key.clone());
        if self.last_inputs.as_ref() == Some(&inputs) {
            return Vec::new();
        }
        self.last_inputs = Some(inputs);
        let mut effects = Vec::new();
        if self.timer.take().is_some() {
            effects.push(DraftEffect::CancelTimer);
        }
        let generation = self.edits;
        if generation <= self.acknowledged {
            self.pending = None;
            return effects;
        }
        let Some(target) = self.selected.clone() else {
            return effects;
        };
        let held = self.in_flight.iter().filter(|w| w.key == key).count();
        if self.text == self.persisted && held == 0 {
            self.acknowledged = generation;
            self.pending = None;
            return effects;
        }
        if self
            .in_flight
            .iter()
            .any(|w| w.key == key && w.generation == generation && w.draft == self.text)
        {
            self.pending = None;
            return effects;
        }
        let write = self.write(&target);
        self.pending = Some(write.clone());
        self.timer = Some(write);
        effects.push(DraftEffect::ArmTimer { ms: SAVE_DELAY_MS });
        effects
    }

    fn save(&mut self, write: Write) -> DraftEffect {
        self.in_flight.push(write.clone());
        DraftEffect::Save(write)
    }

    /// The debounce timer fired.
    pub fn timer_fired(&mut self) -> Vec<DraftEffect> {
        let Some(write) = self.timer.take() else {
            return self.with_queued(Vec::new());
        };
        if self.pending.as_ref() == Some(&write) {
            self.pending = None;
        }
        let save = self.save(write);
        self.with_queued(vec![save])
    }

    /// A save ended. `host_draft` is the draft the host answered with, None when the save failed.
    /// `host_key` is the thread whose draft the host's answer holds; main writes the draft of the
    /// write's own thread, so a successful answer for another thread confirms the write.
    pub fn save_done(&mut self, write: u32, host_draft: Option<&str>, host_key: Option<&str>) {
        let Some(at) = self.in_flight.iter().position(|w| w.id == write) else {
            return;
        };
        let done = self.in_flight.remove(at);
        let host_draft = match host_draft {
            Some(_) if host_key != Some(done.key.as_str()) => Some(done.draft.as_str()),
            other => other,
        };
        let other = self.in_flight.iter().any(|w| w.key == done.key);
        let saved = host_draft == Some(done.draft.as_str()) && !self.has_write(&done.key);
        let entry = self
            .recent
            .as_mut()
            .and_then(|recent| recent.get_mut(&done.key))
            .filter(|entry| saved && entry.text == done.draft && entry.local == Local::Unsaved);
        if let Some(entry) = entry {
            entry.local = Local::Saved;
        }
        // An open of this thread in progress copied the entry before the save ended: confirm it too,
        // so an older host draft that arrives with the selection answer is taken as current.
        let selected = done.key == self.selected_key();
        if let Some(awaiting) = self
            .awaiting
            .as_mut()
            .filter(|a| saved && selected && a.local == Local::Unsaved && a.shown == done.draft)
        {
            awaiting.local = Local::Saved;
        }
        if host_draft == Some(done.draft.as_str())
            && done.key == self.selected_key()
            && done.generation == self.edits
            && !other
        {
            self.acknowledged = done.generation;
        }
    }

    /// Sends a debounced write now.
    pub fn flush(&mut self) -> Vec<DraftEffect> {
        let effects = self.flush_writes();
        self.with_queued(effects)
    }

    fn flush_writes(&mut self) -> Vec<DraftEffect> {
        let mut effects = Vec::new();
        if self.timer.take().is_some() {
            effects.push(DraftEffect::CancelTimer);
        }
        if let Some(pending) = self.pending.take() {
            effects.push(self.save(pending));
        }
        effects
    }

    /// Empties the composer for a send without saving the empty draft.
    pub fn clear_for_submit(&mut self) -> DraftOutcome {
        let mut effects = Vec::new();
        if self.timer.take().is_some() {
            effects.push(DraftEffect::CancelTimer);
        }
        self.pending = None;
        self.text.clear();
        self.edits += 1;
        self.acknowledged = self.edits;
        effects.extend(self.reconcile());
        self.remember();
        let effects = self.with_queued(effects);
        DraftOutcome {
            show: Some(String::new()),
            effects,
        }
    }

    fn cancel_pending(&mut self, effects: &mut Vec<DraftEffect>) {
        if self.timer.take().is_some() {
            effects.push(DraftEffect::CancelTimer);
        }
        self.pending = None;
    }

    fn is_current(&self, target: &Target) -> bool {
        let key = target.key();
        self.selected_key() == key && self.hydrated == key
    }

    /// The first step of an explicit flush: the ids of the earlier writes of the thread to wait for.
    pub fn explicit_flush_start(&mut self, target: &Target) -> FlushStep {
        if !self.is_current(target) {
            return FlushStep::Stale;
        }
        let mut effects = Vec::new();
        self.cancel_pending(&mut effects);
        let pending = self.write(target);
        self.pending = Some(pending);
        let earlier = self
            .in_flight
            .iter()
            .filter(|w| w.key == target.key())
            .map(|w| w.id)
            .collect();
        FlushStep::Wait(earlier, effects)
    }

    /// The second step: after the earlier writes ended, the write to send.
    pub fn explicit_flush_write(&mut self, target: &Target) -> FlushStep {
        if !self.is_current(target) {
            return FlushStep::Stale;
        }
        let mut effects = Vec::new();
        self.cancel_pending(&mut effects);
        let write = self.write(target);
        self.pending = Some(self.write(target));
        self.in_flight.push(write.clone());
        FlushStep::Write(write, effects)
    }

    /// The third step: the explicit write `write` ended (`failed` when the host refused it).
    pub fn explicit_flush_done(&mut self, write: u32, failed: bool) -> FlushStep {
        let Some(at) = self.in_flight.iter().position(|w| w.id == write) else {
            return FlushStep::Stale;
        };
        let write = self.in_flight.remove(at);
        if failed || !self.is_current(&write.target) {
            return FlushStep::Stale;
        }
        let other = self.in_flight.iter().any(|w| w.key == write.key);
        if write.generation == self.edits && write.draft == self.text && !other {
            let mut effects = Vec::new();
            self.cancel_pending(&mut effects);
            self.acknowledged = write.generation;
            return FlushStep::Done(effects);
        }
        FlushStep::Again
    }
}
