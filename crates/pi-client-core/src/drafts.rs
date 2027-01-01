//! Drafts: the text of each thread's composer, and the window's sync of its draft with the host.

use crate::outgoing::above;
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
    /// The queued message the text is an edit of, set when the save is sent.
    pub edited_message_id: Option<String>,
}

/// A queued message edit that its delivery overtook, as the host holds it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Overtaken {
    /// The queued message that was edited.
    pub message_id: String,
    /// The text the message had when the edit started.
    pub queued_text: String,
    /// The draft the composer held before the edit.
    pub earlier_draft: String,
}

impl Overtaken {
    /// The composer text after the delivery: what was typed, above the draft from before the edit.
    /// The delivered text itself is not kept when nothing was typed into it.
    fn joined(&self, text: &str) -> String {
        let typed = if text.trim() == self.queued_text.trim() {
            ""
        } else {
            text
        };
        above(typed, &self.earlier_draft)
    }
}

/// The composer text after a refused send gave `returned` back: it goes above `current`, so nothing
/// is lost, and it is not put there twice.
#[must_use]
pub fn returned(returned: &str, current: &str) -> String {
    let holds_it = current
        .strip_prefix(returned)
        .is_some_and(|rest| rest.is_empty() || rest.starts_with("\n\n"));
    if holds_it {
        current.to_owned()
    } else {
        above(returned, current)
    }
}

/// An edit this window started, until the host answers it.
#[derive(Debug)]
struct Started {
    thread: String,
    message_id: String,
    /// The text of the queued message.
    queued: String,
    /// The draft the composer held before the edit.
    earlier: String,
    /// Whether the host's echo of the queued text is still to come.
    echo: bool,
}

/// A queued message and the thread it is queued in.
#[derive(Debug)]
struct QueuedEdit {
    thread: String,
    message_id: String,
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
    /// The queued message the composer text is an edit of.
    edited: Option<QueuedEdit>,
    /// Whether the host's last state has a queued message open for edit.
    host_edits: bool,
    /// The edit a send that is starting takes with it.
    sending: Option<QueuedEdit>,
    /// An overtaken edit that the next host snapshot joins into unsaved text.
    overtaken: Option<Overtaken>,
    /// The thread key and text of the last send, until the composer text changes: a host draft update
    /// from before the send must not bring that text back.
    sent: Option<(String, String)>,
    /// What the composer holds after the last send: empty, or the draft from before a sent edit.
    sent_leaves: String,
    /// The edit started here that the composer holds or has just sent.
    started: Option<Started>,
    /// The thread key and draft of the card answers on their way: the host keeps that draft until
    /// the answer is taken, and it does not show again.
    answered: Vec<(String, String)>,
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

    /// What the host says about queued message edits of the thread shown, before its draft is applied.
    pub fn follow_queued_edit(
        &mut self,
        thread: &str,
        editing: Option<&str>,
        overtaken: Option<Overtaken>,
    ) {
        self.host_edits = editing.is_some();
        if let Some(id) = editing {
            self.edited = Some(QueuedEdit {
                thread: thread.to_owned(),
                message_id: id.to_owned(),
            });
        }
        if let Some(overtaken) = overtaken
            && self
                .edited
                .as_ref()
                .is_some_and(|e| e.message_id == overtaken.message_id)
        {
            self.edited = None;
            self.overtaken = Some(overtaken);
        }
    }

    /// Whether the composer is in use for a queued message of the shown thread.
    #[must_use]
    pub fn editing(&self) -> bool {
        let shown = self.selected_key();
        self.edited.as_ref().is_some_and(|e| e.thread == shown)
    }

    /// The queued message a send to `thread` is an edit of, once: the send ends the edit.
    pub fn take_sending_edit(&mut self, thread: &str) -> Option<String> {
        self.sending
            .take()
            .filter(|e| e.thread == thread)
            .map(|e| e.message_id)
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
        let host_draft = self.unanswered(&key, host_draft);
        let pending_selection = source == Some("pending-selection");
        if self.hydrated == key {
            if !pending_selection {
                host_draft.clone_into(&mut self.persisted);
            }
            return None;
        }
        let left = std::mem::replace(&mut self.hydrated, key.clone());
        self.overtaken = None;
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
        // Text the host has not saved yet: read it before the host's draft replaces it.
        let unsaved = self
            .overtaken
            .take()
            .filter(|_| self.edit_pending())
            .map(|overtaken| overtaken.joined(&self.text));
        let key = self.selected_key();
        let host_draft = self.unanswered(&key, host_draft);
        host_draft.clone_into(&mut self.persisted);
        let mut outcome = DraftOutcome::default();
        let echo = source == Some("queued-message-edit")
            && self
                .started
                .as_mut()
                .filter(|s| s.thread == key && s.queued == host_draft)
                .is_some_and(|s| std::mem::take(&mut s.echo));
        if echo && nonce != self.handled_nonce {
            // The host's copy of the text the composer was filled with: what was typed since stays.
            self.handled_nonce = nonce;
        }
        if nonce != self.handled_nonce {
            self.handled_nonce = nonce;
            if source == Some("queued-message-edit") && !self.host_edits {
                // The user cancelled the edit.
                self.edited = None;
            }
            let local_edit_pending = self.edits > self.acknowledged;
            let sent_before = matches!(source, Some("persist" | "state" | "command"))
                && self
                    .sent
                    .as_ref()
                    .is_some_and(|(key, text)| *key == self.selected_key() && text == host_draft);
            // Text saved before the send counts as the draft the send left.
            let left = self.sent_leaves.clone();
            let host_draft = if sent_before {
                left.as_str()
            } else {
                host_draft
            };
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
        if let Some(joined) = unsaved {
            let joined = self.edit(&joined);
            outcome.show = joined.show.or(outcome.show);
            outcome.effects.extend(joined.effects);
        }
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
            edited_message_id: None,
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
        self.sent = None;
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
            edited_message_id: self
                .edited
                .as_ref()
                .filter(|e| e.thread == target.key())
                .map(|e| e.message_id.clone()),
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
        self.sending = self.edited.take();
        self.sent = Some((self.selected_key(), std::mem::take(&mut self.text)));
        self.sent_leaves = String::new();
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

    /// The user pressed Edit on a queued message: the composer takes its text at once.
    pub fn edit_queued(&mut self, message_id: &str, queued: &str) -> DraftOutcome {
        let thread = self.selected_key();
        self.started = Some(Started {
            thread: thread.clone(),
            message_id: message_id.to_owned(),
            queued: queued.to_owned(),
            earlier: self.text.clone(),
            echo: true,
        });
        self.edited = Some(QueuedEdit {
            thread,
            message_id: message_id.to_owned(),
        });
        self.edit(queued)
    }

    /// The host refused to open the edit: the draft from before it comes back, below what was typed.
    pub fn edit_refused(&mut self, message_id: &str) -> DraftOutcome {
        let key = self.selected_key();
        let Some(started) = self
            .started
            .take_if(|s| s.thread == key && s.message_id == message_id)
        else {
            return DraftOutcome::default();
        };
        self.edited = None;
        let typed = if self.text == started.queued {
            ""
        } else {
            &self.text
        };
        let text = above(typed, &started.earlier);
        self.edit(&text)
    }

    /// A send of the edit of `message_id` starts: the draft from before the edit shows again. The
    /// host holds it, so it is not saved. None when the edit was not started here.
    pub fn show_earlier(&mut self, message_id: &str) -> Option<String> {
        let key = self.selected_key();
        let started = self
            .started
            .take_if(|s| s.thread == key && s.message_id == message_id)?;
        started.earlier.clone_into(&mut self.text);
        started.earlier.clone_into(&mut self.sent_leaves);
        self.edits += 1;
        self.acknowledged = self.edits;
        self.remember();
        Some(started.earlier)
    }

    /// A card answer took the composer text. The host keeps its draft until the answer is taken.
    pub fn answer_sent(&mut self) -> DraftOutcome {
        let mut effects = Vec::new();
        self.cancel_pending(&mut effects);
        let key = self.selected_key();
        let text = std::mem::take(&mut self.text);
        if !text.is_empty() {
            self.answered.push((key.clone(), text.clone()));
            self.sent = Some((key, text));
            self.sent_leaves = String::new();
        }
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

    /// The card answer with `draft` from thread `key` ended.
    pub fn answer_ended(&mut self, key: &str, draft: &str) {
        if let Some(at) = self
            .answered
            .iter()
            .position(|(k, text)| k == key && text == draft)
        {
            self.answered.remove(at);
        }
        if self
            .sent
            .as_ref()
            .is_some_and(|(k, t)| k == key && t == draft)
        {
            self.sent = None;
        }
    }

    /// The host's draft, or empty when a card answer on its way has it.
    fn unanswered<'a>(&self, key: &str, host_draft: &'a str) -> &'a str {
        if self
            .answered
            .iter()
            .any(|(k, text)| k == key && text == host_draft)
        {
            ""
        } else {
            host_draft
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

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: &str = "ws:a";

    fn thread(session: &str) -> Target {
        Target {
            workspace: "ws".into(),
            session: session.into(),
        }
    }

    /// A composer that shows the queued text of message "one" for edit.
    fn editing() -> DraftSync {
        let mut sync = DraftSync::default();
        sync.set_selected(Some(thread("a")));
        sync.follow_queued_edit(KEY, Some("one"), None);
        sync.select("queued", 1, None);
        sync
    }

    fn overtaken(id: &str) -> Overtaken {
        Overtaken {
            message_id: id.into(),
            queued_text: "queued".into(),
            earlier_draft: "earlier".into(),
        }
    }

    /// The host delivers the message and pushes the earlier draft.
    fn deliver(sync: &mut DraftSync, id: &str) -> DraftOutcome {
        sync.follow_queued_edit(KEY, None, Some(overtaken(id)));
        sync.host_snapshot("earlier", 2, Some("queued-message-edit"))
    }

    fn saved_edit(effects: Vec<DraftEffect>) -> Option<String> {
        effects
            .into_iter()
            .find_map(|effect| match effect {
                DraftEffect::Save(write) => Some(write.edited_message_id),
                _ => None,
            })
            .flatten()
    }

    #[test]
    fn a_save_and_a_send_name_the_edited_message() {
        let mut sync = editing();
        sync.edit("queued more");
        assert_eq!(saved_edit(sync.timer_fired()), Some("one".into()));
        sync.clear_for_submit();
        assert_eq!(sync.take_sending_edit(KEY), Some("one".into()));
        assert_eq!(sync.take_sending_edit(KEY), None);
    }

    #[test]
    fn changed_text_that_is_not_saved_yet_stays_above_the_earlier_draft() {
        let mut sync = editing();
        sync.edit("queued more");
        let outcome = deliver(&mut sync, "one");
        assert_eq!(sync.text(), "queued more\n\nearlier");
        assert_eq!(outcome.show.as_deref(), Some("queued more\n\nearlier"));
        // The edit has ended, so the save of the joined text names no message.
        assert_eq!(saved_edit(sync.timer_fired()), None);
    }

    #[test]
    fn unchanged_text_gives_back_the_earlier_draft_alone() {
        let mut sync = editing();
        sync.edit("  queued\n");
        assert!(sync.edit_pending());
        deliver(&mut sync, "one");
        assert_eq!(sync.text(), "earlier");
    }

    #[test]
    fn with_nothing_unsaved_the_host_draft_is_taken() {
        let mut sync = editing();
        sync.follow_queued_edit(KEY, None, Some(overtaken("one")));
        // Another window changed the draft: it stands, because nothing here is unsaved.
        sync.host_snapshot("from another window", 2, Some("queued-message-edit"));
        assert_eq!(sync.text(), "from another window");
    }

    #[test]
    fn a_thread_switch_saves_the_edit_and_the_next_thread_has_none() {
        let mut sync = editing();
        sync.edit("queued more");
        sync.follow_queued_edit("ws:b", None, None);
        sync.set_selected(Some(thread("b")));
        let change = sync.select("", 2, None).unwrap();
        assert_eq!(saved_edit(change.effects), Some("one".into()));
        sync.edit("other");
        assert_eq!(saved_edit(sync.timer_fired()), None);
        sync.clear_for_submit();
        assert_eq!(sync.take_sending_edit("ws:b"), None);
    }

    #[test]
    fn a_cancelled_edit_is_not_on_the_next_send() {
        let mut sync = editing();
        sync.follow_queued_edit(KEY, None, None);
        sync.host_snapshot("earlier", 2, Some("queued-message-edit"));
        sync.clear_for_submit();
        assert_eq!(sync.take_sending_edit(KEY), None);
    }

    #[test]
    fn an_overtaken_edit_of_another_message_does_nothing() {
        let mut sync = editing();
        sync.edit("queued more");
        sync.follow_queued_edit(KEY, None, Some(overtaken("two")));
        sync.host_snapshot("queued", 1, None);
        assert_eq!(sync.text(), "queued more");
        assert_eq!(saved_edit(sync.timer_fired()), Some("one".into()));
    }
}
