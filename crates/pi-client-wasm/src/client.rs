//! The window's client: the shared core's parts joined.

use pi_client_core::composer::Composer;
use pi_client_core::drafts::{
    DraftEffect, DraftOutcome, DraftSync, FlushStep, Overtaken, Target, Write,
};
use pi_client_core::message_id::message_id;
use pi_client_core::outgoing::{Failed, Outgoing, SendFailure};
use pi_client_core::pending_values::PendingValues;
use pi_client_core::stops::Stops;
use pi_client_core::thread_cache::{RECENT_THREADS, ThreadCache};
use pi_client_core::transcript::{Splice, Transcript};
use pi_client_core::viewport::{JumpButton, Viewport};
use serde::{Deserialize, Serialize};

/// The queued message edit of the host's state. Field names are the host's.
#[derive(Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct QueuedEditSnapshot {
    /// The thread the state shows.
    pub thread: Option<EditThread>,
    /// The queued message being edited.
    pub editing: Option<String>,
    /// The last edit a delivery overtook.
    pub overtaken: Option<OvertakenEdit>,
}

/// The thread of a queued message edit.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditThread {
    /// The workspace.
    pub workspace_id: String,
    /// The thread.
    pub session_id: String,
}

/// An edit a delivery overtook.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OvertakenEdit {
    /// The queued message.
    pub message_id: String,
    /// Its text when the edit started.
    pub queued_text: String,
    /// The draft before the edit.
    pub earlier_draft: String,
}

impl From<OvertakenEdit> for Overtaken {
    fn from(edit: OvertakenEdit) -> Self {
        Self {
            message_id: edit.message_id,
            queued_text: edit.queued_text,
            earlier_draft: edit.earlier_draft,
        }
    }
}

/// What the window's shell must do after a call.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum DesktopEffect {
    /// Start the draft save timer.
    ArmDraftTimer {
        /// The delay in milliseconds.
        ms: u32,
    },
    /// Stop the draft save timer.
    CancelDraftTimer,
    /// Save the draft to the host.
    SaveDraft {
        /// The id of the write.
        write: u32,
        /// The text to save.
        draft: String,
        /// The workspace of the thread.
        workspace_id: String,
        /// The thread.
        session_id: String,
        /// The queued message the text is an edit of.
        #[serde(skip_serializing_if = "Option::is_none")]
        edited_message_id: Option<String>,
    },
    /// Send the message to the host.
    Submit {
        /// The id of the send.
        send: u32,
        /// The text.
        text: String,
        /// How a send to a running thread is delivered.
        #[serde(skip_serializing_if = "Option::is_none")]
        deliver_as: Option<String>,
        /// The id of the message, the same in the queue and the transcript.
        message_id: String,
        /// The queued message the sender was editing.
        #[serde(skip_serializing_if = "Option::is_none")]
        edited_message_id: Option<String>,
    },
    /// End the pending state of a send: its thread shows running.
    ReleaseSend {
        /// The id of the send.
        send: u32,
    },
    /// Hide these attachments while the send is in flight.
    HideAttachments {
        /// The attachment ids.
        ids: Vec<String>,
    },
    /// Show the hidden attachments again.
    ShowAttachments,
    /// Give back the annotations the send took.
    UndoAnnotations,
    /// Bring the transcript view to the bottom.
    JumpToLatest,
    /// Call `stopExpired` after the delay.
    ArmStopTimer {
        /// The id of the stop.
        stop: u32,
        /// The delay in milliseconds.
        ms: u32,
    },
}

/// The answer to a call: the composer text to show, when it changed, and the effects to run.
#[derive(Debug, Default, PartialEq, Eq, Serialize)]
pub struct Out {
    /// The composer text now.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub show: Option<String>,
    /// What the shell must do.
    pub effects: Vec<DesktopEffect>,
}

fn write_effect(write: Write) -> DesktopEffect {
    DesktopEffect::SaveDraft {
        write: write.id,
        draft: write.draft,
        workspace_id: write.target.workspace,
        session_id: write.target.session,
        edited_message_id: write.edited_message_id,
    }
}

fn draft_effects(effects: Vec<DraftEffect>) -> Vec<DesktopEffect> {
    effects
        .into_iter()
        .map(|effect| match effect {
            DraftEffect::ArmTimer { ms } => DesktopEffect::ArmDraftTimer { ms },
            DraftEffect::CancelTimer => DesktopEffect::CancelDraftTimer,
            DraftEffect::Save(write) => write_effect(write),
        })
        .collect()
}

impl From<DraftOutcome> for Out {
    fn from(outcome: DraftOutcome) -> Self {
        Self {
            show: outcome.show,
            effects: draft_effects(outcome.effects),
        }
    }
}

/// What to do with a transcript the host pushed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum PayloadDecision {
    /// Take the pushed record, or apply the patch.
    Apply,
    /// Ask the host for the whole transcript.
    Resend,
    /// Do nothing: a whole transcript was asked for already.
    Ignore,
}

/// How an explicit draft flush goes on.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "state", rename_all = "kebab-case")]
pub enum Flush {
    /// The task changed before its draft could be saved.
    Stale,
    /// Wait for these writes.
    Wait {
        /// The ids of the earlier writes.
        earlier: Vec<u32>,
        /// What the shell must do.
        effects: Vec<DesktopEffect>,
    },
    /// Send this write and wait for it.
    Write {
        /// The id of the write.
        write: u32,
        /// The text.
        draft: String,
        /// What the shell must do.
        effects: Vec<DesktopEffect>,
    },
    /// The latest text is saved.
    Done {
        /// What the shell must do.
        effects: Vec<DesktopEffect>,
    },
    /// An edit came in meanwhile.
    Again,
}

impl From<FlushStep> for Flush {
    fn from(step: FlushStep) -> Self {
        match step {
            FlushStep::Stale => Self::Stale,
            FlushStep::Wait(earlier, effects) => Self::Wait {
                earlier,
                effects: draft_effects(effects),
            },
            FlushStep::Write(write, effects) => Self::Write {
                write: write.id,
                draft: write.draft,
                effects: draft_effects(effects),
            },
            FlushStep::Done(effects) => Self::Done {
                effects: draft_effects(effects),
            },
            FlushStep::Again => Self::Again,
        }
    }
}

fn key(workspace: &str, session: &str) -> String {
    format!("{workspace}:{session}")
}

fn target(workspace: &str, session: &str) -> Target {
    Target {
        workspace: workspace.to_owned(),
        session: session.to_owned(),
    }
}

/// What the window shows for the selected thread's transcript.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Shown<C> {
    /// The record to show, when there is one.
    pub record: Option<C>,
    /// Whether the window shows "Loading history...": a thread is selected and no record is held for it.
    pub loading: bool,
}

/// The window's client state. `C` is an opaque handle of a transcript record, `V` of a picked value.
pub struct DesktopClient<C, V> {
    records: ThreadCache<C>,
    drafts: DraftSync,
    outgoing: Outgoing,
    composer: Composer,
    viewport: Viewport,
    next_send: u32,
    resend_requested: bool,
    values: PendingValues<String, u32, V>,
    read_backs: u32,
    stops: Stops<(String, String), u32>,
    next_stop: u32,
}

impl<C: Clone, V: Clone> Default for DesktopClient<C, V> {
    fn default() -> Self {
        Self::new()
    }
}

impl<C: Clone, V: Clone> DesktopClient<C, V> {
    /// A client with nothing open.
    #[must_use]
    pub fn new() -> Self {
        Self {
            records: ThreadCache::new(RECENT_THREADS + 1),
            drafts: DraftSync::default(),
            outgoing: Outgoing::new(SendFailure::RestoreText),
            composer: Composer::default(),
            viewport: Viewport::new(),
            next_send: 0,
            resend_requested: false,
            values: PendingValues::default(),
            read_backs: 0,
            stops: Stops::default(),
            next_stop: 0,
        }
    }

    /// The user pressed Stop. The id of the stop to send, or None when it must not be sent.
    pub fn stop_begin(
        &mut self,
        workspace: &str,
        session: &str,
        running: bool,
        led: bool,
    ) -> Option<u32> {
        let id = self.next_stop + 1;
        let thread = (workspace.to_owned(), session.to_owned());
        if !self.stops.begin(thread, id, running, led) {
            return None;
        }
        self.next_stop = id;
        Some(id)
    }

    /// The host answered the stop `id`.
    pub fn stop_settled(&mut self, id: u32, ok: bool) -> Out {
        Out {
            show: None,
            effects: self
                .stops
                .settled(&id, ok)
                .map(|ms| DesktopEffect::ArmStopTimer { stop: id, ms })
                .into_iter()
                .collect(),
        }
    }

    /// The timer of an answered stop fired.
    pub fn stop_expired(&mut self, id: u32) {
        self.stops.expired(&id);
    }

    /// Whether the thread runs and the user pressed Stop.
    #[must_use]
    pub fn stopping(&self, workspace: &str, session: &str, running: bool) -> bool {
        let thread = (workspace.to_owned(), session.to_owned());
        self.stops.is_stopping(&thread, running)
    }

    /// The user picked `value` for the setting `key`, in the request `id`.
    pub fn value_start(&mut self, key: String, id: u32, value: V) {
        self.values.start(key, id, value);
    }

    /// The request `id` ended. With `read_back` the value stays until `value_confirm_all`, whatever the outcome.
    pub fn value_settle(&mut self, key: &str, id: u32, ok: bool, read_back: bool) {
        if read_back {
            self.values.accept(&id);
            self.read_backs = self.read_backs.wrapping_add(1);
        } else if ok {
            self.values.accept(&id);
            self.values.confirm(&key.to_owned());
        } else {
            self.values.fail(&id);
        }
    }

    /// How many changes so far asked for their values to be read again.
    #[must_use]
    pub fn value_read_backs(&self) -> u32 {
        self.read_backs
    }

    /// The window read the desktop's values again.
    pub fn value_confirm_all(&mut self) {
        self.values.confirm_all();
    }

    /// The value to show for `key`: the picked one while one is held, else `live`.
    #[must_use]
    pub fn value_shown(&self, key: &str, live: V) -> V {
        self.values.shown(&key.to_owned()).cloned().unwrap_or(live)
    }

    /// Keeps the record main pushed for a thread; nothing when either id is missing.
    pub fn remember_transcript(
        &mut self,
        workspace: Option<&str>,
        session: Option<&str>,
        record: C,
    ) {
        if let (Some(workspace), Some(session)) = (workspace, session) {
            self.records.put(&key(workspace, session), record);
        }
    }

    /// The record to show for the selected thread: `held`, the record the window holds, when it is
    /// for that thread, else the record kept for it.
    #[must_use]
    pub fn shown_transcript(
        &self,
        workspace: Option<&str>,
        session: Option<&str>,
        held_workspace: Option<&str>,
        held_session: Option<&str>,
        held: Option<C>,
    ) -> Shown<C> {
        let (Some(workspace), Some(session)) = (workspace, session) else {
            return Shown {
                record: None,
                loading: false,
            };
        };
        let held =
            held.filter(|_| held_workspace == Some(workspace) && held_session == Some(session));
        let record = held.or_else(|| self.records.get(&key(workspace, session)).cloned());
        Shown {
            loading: record.is_none(),
            record,
        }
    }

    /// What to do with a pushed transcript. `fits` says whether a patch fits the record held.
    pub fn transcript_payload(
        &mut self,
        is_patch: bool,
        received_pushed: bool,
        fits: bool,
    ) -> PayloadDecision {
        if !is_patch {
            self.resend_requested = false;
            return PayloadDecision::Apply;
        }
        if received_pushed && fits {
            return PayloadDecision::Apply;
        }
        if self.resend_requested {
            return PayloadDecision::Ignore;
        }
        self.resend_requested = true;
        PayloadDecision::Resend
    }

    /// The composer shows this thread.
    pub fn draft_select(
        &mut self,
        thread: Option<(&str, &str)>,
        host_draft: &str,
        nonce: u32,
        source: Option<&str>,
    ) -> Option<Out> {
        if let Some((workspace, session)) = thread {
            self.records.touch(&key(workspace, session));
        }
        self.drafts
            .set_selected(thread.map(|(workspace, session)| target(workspace, session)));
        self.drafts
            .select(host_draft, u64::from(nonce), source)
            .map(Out::from)
    }

    /// The host answered the open of a thread. When the window left that open with text typed during it, the core merges the host's draft in and returns the save with its next call.
    pub fn draft_open_answered(
        &mut self,
        workspace: &str,
        session: &str,
        answered_workspace: Option<&str>,
        answered_session: Option<&str>,
        host_draft: &str,
    ) {
        let answered = answered_workspace
            .zip(answered_session)
            .map(|(workspace, session)| target(workspace, session));
        self.drafts
            .open_answered(&target(workspace, session), answered.as_ref(), host_draft);
    }

    /// What the host says about queued message edits, told before the draft of the same state.
    pub fn draft_queued_edit(&mut self, edit: QueuedEditSnapshot) {
        let Some(thread) = edit.thread else {
            return;
        };
        self.drafts.follow_queued_edit(
            &key(&thread.workspace_id, &thread.session_id),
            edit.editing.as_deref(),
            edit.overtaken.map(Overtaken::from),
        );
    }

    /// The host's draft changed or was pushed again.
    pub fn draft_host_snapshot(
        &mut self,
        host_draft: &str,
        nonce: u32,
        source: Option<&str>,
    ) -> Out {
        self.drafts
            .host_snapshot(host_draft, u64::from(nonce), source)
            .into()
    }

    /// The composer text changed.
    pub fn draft_edit(&mut self, text: &str) -> Out {
        self.drafts.edit(text).into()
    }

    /// The draft save timer fired.
    pub fn draft_timer_fired(&mut self) -> Out {
        Out {
            show: None,
            effects: draft_effects(self.drafts.timer_fired()),
        }
    }

    /// A draft save ended. `host_thread` is the thread whose draft the host's answer holds.
    pub fn draft_save_done(
        &mut self,
        write: u32,
        host_draft: Option<&str>,
        host_thread: Option<(&str, &str)>,
    ) {
        let host_key = host_thread.map(|(workspace, session)| key(workspace, session));
        self.drafts
            .save_done(write, host_draft, host_key.as_deref());
    }

    /// Saves a pending draft now.
    pub fn draft_flush(&mut self) -> Out {
        Out {
            show: None,
            effects: draft_effects(self.drafts.flush()),
        }
    }

    /// Empties the composer for a send.
    pub fn draft_clear_for_submit(&mut self) -> Out {
        self.drafts.clear_for_submit().into()
    }

    /// The first step of an explicit flush.
    pub fn draft_explicit_flush_start(&mut self, workspace: &str, session: &str) -> Flush {
        self.drafts
            .explicit_flush_start(&target(workspace, session))
            .into()
    }

    /// The second step of an explicit flush.
    pub fn draft_explicit_flush_write(&mut self, workspace: &str, session: &str) -> Flush {
        self.drafts
            .explicit_flush_write(&target(workspace, session))
            .into()
    }

    /// The third step of an explicit flush.
    pub fn draft_explicit_flush_done(&mut self, write: u32, failed: bool) -> Flush {
        self.drafts.explicit_flush_done(write, failed).into()
    }

    /// The thread a composer action may target: none while a selection waits for main, or when an id is missing.
    #[must_use]
    pub fn action_target(
        &self,
        workspace: Option<&str>,
        session: Option<&str>,
    ) -> Option<(String, String)> {
        if self.drafts.awaits_host() {
            return None;
        }
        Some((workspace?.to_owned(), session?.to_owned()))
    }

    /// How many times the composer text changed.
    #[must_use]
    pub fn draft_edit_count(&self) -> u32 {
        u32::try_from(self.drafts.edit_count()).unwrap_or(u32::MAX)
    }

    /// Whether the composer text changed since the host last held it.
    #[must_use]
    pub fn draft_edit_pending(&self) -> bool {
        self.drafts.edit_pending()
    }

    /// The composer text.
    #[must_use]
    pub fn draft_text(&self) -> &str {
        self.drafts.text()
    }

    /// A send starts: the text sent is `payload`, and `previous` is what the composer held.
    #[allow(
        clippy::too_many_arguments,
        reason = "one call carries everything the start of a send knows"
    )]
    pub fn send_begin(
        &mut self,
        workspace: &str,
        session: &str,
        previous: &str,
        payload: &str,
        attachments: Vec<String>,
        started_running: bool,
        deliver_as: Option<String>,
        random: [u8; 16],
    ) -> (u32, Out) {
        self.next_send += 1;
        let send = self.next_send;
        let id = send.to_string();
        let message_id = message_id(random);
        self.outgoing
            .begin(&key(workspace, session), &id, &message_id, previous);
        self.viewport.follow();
        let mut effects = vec![DesktopEffect::JumpToLatest];
        if !started_running {
            self.outgoing.await_running(&id, workspace, session);
        }
        if !attachments.is_empty() {
            self.outgoing.hide(&id, attachments.clone());
            effects.push(DesktopEffect::HideAttachments { ids: attachments });
        }
        effects.push(DesktopEffect::Submit {
            send,
            text: payload.to_owned(),
            deliver_as: started_running.then(|| deliver_as.unwrap_or_else(|| "followUp".into())),
            message_id,
            edited_message_id: self.drafts.take_sending_edit(&key(workspace, session)),
        });
        (
            send,
            Out {
                show: None,
                effects,
            },
        )
    }

    /// A card answer from the composer starts: the view goes to the bottom.
    pub fn card_answer_begin(&mut self) -> Out {
        self.viewport.follow();
        Out {
            show: None,
            effects: vec![DesktopEffect::JumpToLatest],
        }
    }

    /// Decides the jump button for the view of `thread`.
    pub fn viewport_button(
        &mut self,
        thread: &str,
        following: bool,
        remaining: f64,
        content: &str,
    ) -> JumpButton {
        self.viewport.button(thread, following, remaining, content)
    }

    /// The host answered a send. `state_draft` is the draft the host's state holds, None when the send got no state back; `send_error` is why the host did not take the message.
    pub fn send_settled(
        &mut self,
        send: u32,
        state_draft: Option<&str>,
        send_error: Option<&str>,
        payload: &str,
        annotated: bool,
    ) -> Out {
        let id = send.to_string();
        let ok = state_draft.is_some() && send_error.is_none();
        let reason = send_error.map(str::to_owned);
        let Some(settled) = self.outgoing.settle(&id, ok, reason) else {
            return Out::default();
        };
        let mut out = Out::default();
        let returned = annotated && state_draft == Some(payload);
        if let Some(previous) = settled.restore.as_deref().filter(|_| state_draft.is_none()) {
            if annotated {
                out.effects.push(DesktopEffect::UndoAnnotations);
            }
            let restored = self.restore(&settled.thread, send, previous);
            out.show = restored.show;
            out.effects.extend(restored.effects);
        } else if returned {
            out.effects.push(DesktopEffect::UndoAnnotations);
            let restored = self.restore(&settled.thread, send, &settled.text);
            out.show = restored.show;
            out.effects.extend(restored.effects);
        } else if let Some(text) = state_draft {
            let restored = self.restore(&settled.thread, send, text);
            out.show = restored.show;
            out.effects.extend(restored.effects);
        }
        // A failed message whose text is back in its thread's composer needs no copy.
        if !ok && self.drafts.selected_key() == settled.thread && self.drafts.text() == settled.text
        {
            self.outgoing.drop_failed(&settled.message_id);
        }
        if self.outgoing.unhide(&id) {
            out.effects.push(DesktopEffect::ShowAttachments);
        }
        out
    }

    /// The messages of a thread the host did not take, oldest first.
    #[must_use]
    pub fn failed(&self, workspace: &str, session: &str) -> Vec<&Failed> {
        self.outgoing.failed(&key(workspace, session))
    }

    fn restore(&mut self, thread: &str, seq: u32, text: &str) -> Out {
        // The composer shows another thread now: the text is not its draft. Main hands a failed
        // send's text back to its own thread's draft.
        if self.drafts.selected_key() != thread {
            return Out::default();
        }
        let current = self.drafts.text();
        let count = self.drafts.edit_count();
        if !self.outgoing.may_restore(thread, seq, text, current, count) {
            return Out::default();
        }
        let out: Out = self.drafts.edit(text).into();
        self.outgoing
            .record_restore(thread, seq, text, self.drafts.edit_count());
        out
    }

    /// Whether a send for the thread waits for the host.
    #[must_use]
    pub fn send_pending(&self, workspace: &str, session: &str) -> bool {
        self.outgoing.is_pending(&key(workspace, session))
    }

    /// The threads whose status the core waits for: sends wait for them to run, stops for them to end.
    #[must_use]
    pub fn release_watch(&self) -> Vec<(String, String)> {
        let mut threads = self.outgoing.watched();
        for thread in self.stops.threads() {
            if !threads.contains(thread) {
                threads.push(thread.clone());
            }
        }
        threads
    }

    /// The thread's status is known: sends to a thread that runs now end early.
    pub fn thread_status(&mut self, workspace: &str, session: &str, status: Option<&str>) -> Out {
        let running = status == Some("running");
        self.stops
            .thread_status(&(workspace.to_owned(), session.to_owned()), running);
        if !running {
            return Out::default();
        }
        let effects = self
            .outgoing
            .release_running(workspace, session)
            .into_iter()
            .filter_map(|id| id.parse().ok())
            .map(|send| DesktopEffect::ReleaseSend { send })
            .collect();
        Out {
            show: None,
            effects,
        }
    }

    /// The ids of the attachments hidden while their send is in flight.
    #[must_use]
    pub fn hidden_attachment_ids(&self) -> &[String] {
        self.outgoing.hidden()
    }

    /// The composer shows this thread: an error of the window itself goes away. True when there was one.
    pub fn composer_select(&mut self) -> bool {
        self.composer.clear()
    }

    /// The error under the composer of a thread.
    #[must_use]
    pub fn composer_error(&self, workspace: &str, session: &str) -> Option<&str> {
        self.composer.error(&key(workspace, session))
    }

    /// Shows an error under the composer of a thread.
    pub fn show_composer_error(&mut self, workspace: &str, session: &str, message: &str) {
        self.composer.set_error(&key(workspace, session), message);
    }

    /// Clears the error of a thread. True when there was one.
    pub fn clear_composer_error(&mut self, workspace: &str, session: &str) -> bool {
        self.composer.clear_for(&key(workspace, session))
    }
}

/// The tokens of a record after a patch: a token below `record_len` names a row of the record held, a token from `record_len` on names row `token - record_len` of the patch. None when the patch does not fit.
#[must_use]
pub fn patch_tokens(
    record_thread: Option<&str>,
    patch_thread: &str,
    record_len: u32,
    base_len: u32,
    start: u32,
    delete: u32,
    patch_len: u32,
) -> Option<Vec<u32>> {
    let held = record_thread?;
    let mut transcript = Transcript::<u32>::default();
    transcript.open(Some(held.to_owned()));
    transcript.replace_all(held, (0..record_len).collect());
    let fitted = transcript.splice(
        patch_thread,
        base_len as usize,
        start as usize,
        delete as usize,
        (record_len..record_len + patch_len).collect(),
    );
    (fitted == Splice::Fits).then(|| transcript.rows().to_vec())
}
