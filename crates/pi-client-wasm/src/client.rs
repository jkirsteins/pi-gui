//! The window's client: the shared core's parts joined.

use pi_client_core::card_answers::{CardAnswer, CardAnswers, CardFailure};
use pi_client_core::composer::Composer;
use pi_client_core::drafts::{
    DraftEffect, DraftOutcome, DraftSync, FlushStep, Overtaken, Target, Write, returned,
};
use pi_client_core::message_id::message_id;
use pi_client_core::outgoing::{Failed, Listing, Outgoing, Row, above};
use pi_client_core::pending_values::PendingValues;
use pi_client_core::queue_changes::{QueueChange, QueueChanges, Queued};
use pi_client_core::stops::Stops;
use pi_client_core::thread_cache::{RECENT_THREADS, ThreadCache};
use pi_client_core::transcript::{Splice, Transcript};
use pi_client_core::viewport::{JumpButton, Viewport};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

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
        /// A failed message sent again: the host takes its text and attachments from its own list.
        #[serde(skip_serializing_if = "std::ops::Not::not")]
        retry: bool,
    },
    /// The failed message went into the composer: the host saves that draft, moves its attachments
    /// there and drops it, in one change.
    EditFailed {
        /// The id of the message.
        message_id: String,
        /// The composer's text with the message's above it.
        draft: String,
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
    /// Tick the option of a card that shows again.
    TickCard {
        /// The card.
        card: String,
        /// The place of the option on it.
        option: u32,
    },
    /// Put this draft back above what the composer of a thread not shown holds.
    ReturnDraft {
        /// The workspace of the thread.
        workspace_id: String,
        /// The thread.
        session_id: String,
        /// The text.
        draft: String,
    },
    /// The message's row shows why it was not sent, so the composer shows no error for it.
    ErrorOnRow,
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

/// The owner of the hidden attachment `id` while its removal is on its way.
fn removal(id: &str) -> String {
    format!("remove:{id}")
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
    /// The sends in flight that are not messages, with what the composer held: a failed one
    /// goes back there.
    commands: HashMap<u32, String>,
    /// The sends in flight that Retry started: they leave the composer alone.
    retries: Vec<u32>,
    queue_changes: QueueChanges,
    /// The host's queue of the thread the rows were last drawn for.
    queue: (String, Vec<Queued>),
    /// The queued message an edit of this window holds, as it was at the click, and its thread.
    edit_row: Option<(String, Queued)>,
    /// The host has not answered the Edit of `edit_row` yet.
    edit_opening: bool,
    next_change: u32,
    card_answers: CardAnswers,
    /// The files dropped or pasted into a composer that the host does not have yet: the thread
    /// and the ids of each add.
    adding: Vec<(String, Vec<String>)>,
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
            outgoing: Outgoing::default(),
            queue_changes: QueueChanges::default(),
            queue: (String::new(), Vec::new()),
            edit_row: None,
            edit_opening: false,
            next_change: 0,
            card_answers: CardAnswers::default(),
            adding: Vec::new(),
            commands: HashMap::new(),
            retries: Vec::new(),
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

    /// A send starts: the text sent is `payload`, and `previous` is what the composer held. A
    /// `command` is a slash or shell command, which is no message.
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
        command: bool,
        random: [u8; 16],
    ) -> (u32, Out) {
        let thread = key(workspace, session);
        let edited_message_id = self.drafts.take_sending_edit(&thread);
        let message_id = message_id(random);
        let (send, mut effects) = self.start_send(
            workspace,
            session,
            &message_id,
            payload.trim(),
            started_running,
        );
        let id = send.to_string();
        self.outgoing.attach(&id, attachments.clone());
        if command || edited_message_id.is_some() {
            self.outgoing.without_row(&id);
            self.commands.insert(send, previous.to_owned());
        }
        let mut show = None;
        if let Some(edited) = edited_message_id.as_deref() {
            // The row shows the new text and the composer the earlier draft, before the host answers.
            if let Some((_, row)) = self
                .edit_row
                .take_if(|(t, row)| *t == thread && row.id == edited)
            {
                let change = QueueChange::Edit {
                    text: payload.trim().to_owned(),
                    attachments: Some(attachments.clone()),
                };
                self.queue_changes.start(&id, &thread, &row, change);
            }
            show = self.drafts.show_earlier(edited);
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
            edited_message_id,
            retry: false,
        });
        (send, Out { show, effects })
    }

    fn start_send(
        &mut self,
        workspace: &str,
        session: &str,
        message_id: &str,
        text: &str,
        started_running: bool,
    ) -> (u32, Vec<DesktopEffect>) {
        self.next_send += 1;
        let send = self.next_send;
        let id = send.to_string();
        self.outgoing
            .begin(&key(workspace, session), &id, message_id, text);
        self.viewport.follow();
        if !started_running {
            self.outgoing.await_running(&id, workspace, session);
        }
        (send, vec![DesktopEffect::JumpToLatest])
    }

    /// The messages of a thread that show after its transcript. `shown` are the message ids in the
    /// host's transcript, `queue` the host's queue, `started` the messages pi took from it that
    /// the transcript does not show yet, and `host` the failed messages the host keeps.
    #[must_use]
    pub fn rows(
        &mut self,
        workspace: &str,
        session: &str,
        shown: &[String],
        queue: Vec<Queued>,
        started: &[Queued],
        host: &[Failed],
    ) -> Vec<Row> {
        let thread = key(workspace, session);
        self.queue_changes.follow(&thread, &queue);
        self.queue = (thread.clone(), queue);
        self.outgoing.rows(
            &thread,
            Listing {
                shown: &|id| shown.iter().any(|s| s == id),
                queue: &self.queue_changes.apply(self.queue.1.clone()),
                started,
                failed: host,
                answers: self.card_answers.rows(&thread),
                editing: self.drafts.editing(),
            },
        )
    }

    /// The host's queue of `thread`, as the rows were last drawn with it.
    fn queue_of(&self, thread: &str) -> &[Queued] {
        if self.queue.0 == thread {
            &self.queue.1
        } else {
            &[]
        }
    }

    fn queued(&self, thread: &str, message_id: &str) -> Option<&Queued> {
        self.queue_of(thread).iter().find(|q| q.id == message_id)
    }

    /// The user pressed Steer or Delete on a queued message: the id of the change to settle with
    /// the host's answer. None while the message has a change, and for a message not queued.
    pub fn queue_change_begin(
        &mut self,
        workspace: &str,
        session: &str,
        message_id: &str,
        delete: bool,
    ) -> Option<String> {
        let thread = key(workspace, session);
        let message = self.queued(&thread, message_id)?.clone();
        let change = if delete {
            QueueChange::Delete
        } else {
            QueueChange::Steer
        };
        self.next_change += 1;
        let request = format!("q{}", self.next_change);
        self.queue_changes
            .start(&request, &thread, &message, change)
            .then_some(request)
    }

    /// The host answered a queue change. False when it refused and the row is gone, so the shell
    /// shows `error` under the composer.
    pub fn queue_change_settled(&mut self, request: &str, error: Option<&str>) -> bool {
        let queue = &self.queue.1;
        match error {
            None => {
                self.queue_changes.accept(request, queue);
                true
            }
            Some(error) => self.queue_changes.refuse(request, error, queue) != Some(false),
        }
    }

    /// The user pressed Edit on a queued message of the thread the composer shows: the composer
    /// takes its text at once. Empty when the message cannot be edited now.
    pub fn queued_edit_begin(&mut self, workspace: &str, session: &str, message_id: &str) -> Out {
        let thread = key(workspace, session);
        if self.drafts.selected_key() != thread
            || self.drafts.editing()
            || self.queue_changes.is_open(message_id)
        {
            return Out::default();
        }
        let Some(message) = self.queued(&thread, message_id).cloned() else {
            return Out::default();
        };
        self.queue_changes.clear_error(message_id);
        let out = self.drafts.edit_queued(message_id, &message.text).into();
        self.edit_row = Some((thread, message));
        self.edit_opening = true;
        out
    }

    /// The queued message the composer's edit bar is for: the one the host holds open, and until
    /// it answers an Edit the one pressed.
    #[must_use]
    pub fn editing_message(
        &self,
        workspace: &str,
        session: &str,
        host: Option<&str>,
    ) -> Option<String> {
        let thread = key(workspace, session);
        let opening = self
            .edit_row
            .as_ref()
            .filter(|(t, _)| self.edit_opening && *t == thread);
        host.map(str::to_owned)
            .or_else(|| opening.map(|(_, message)| message.id.clone()))
    }

    /// The host answered an Edit; `error` is why it refused. The draft from before it then comes
    /// back, with the error on the row, or under the composer when the row is gone.
    pub fn queued_edit_settled(
        &mut self,
        workspace: &str,
        session: &str,
        message_id: &str,
        error: Option<&str>,
    ) -> Out {
        self.edit_opening = false;
        let Some(error) = error else {
            return Out::default();
        };
        let thread = key(workspace, session);
        self.edit_row = None;
        if self.queued(&thread, message_id).is_some() {
            self.queue_changes.set_error(&thread, message_id, error);
        } else if !error.is_empty() {
            self.composer.set_error(&thread, error);
        }
        if self.drafts.selected_key() != thread {
            return Out::default();
        }
        self.drafts.edit_refused(message_id).into()
    }

    /// Whether the card has an answer on its way, so it does not show.
    #[must_use]
    pub fn card_answered(&self, workspace: &str, session: &str, card: &str) -> bool {
        self.card_answers.hides(&key(workspace, session), card)
    }

    /// Whether an answer from the composer of this thread is on its way.
    #[must_use]
    pub fn card_answer_pending(&self, workspace: &str, session: &str) -> bool {
        let thread = key(workspace, session);
        self.card_answers.all().iter().any(|a| a.thread == thread)
    }

    /// Why the last answer of a card that shows again failed.
    #[must_use]
    pub fn card_error(&self, workspace: &str, session: &str, card: &str) -> Option<&str> {
        self.card_answers.error(&key(workspace, session), card)
    }

    /// The composer sends an answer of a card: the card closes, the composer empties and its
    /// attachments hide. None while the card has an answer. The id is that of the answer's text.
    pub fn card_answer_begin(
        &mut self,
        answer: CardAnswer,
        random: [u8; 16],
    ) -> Option<(String, Out)> {
        let id = message_id(random);
        let attachments = answer.attachments.clone();
        let sent = CardAnswer {
            id: id.clone(),
            sending: true,
            left: true,
            ..answer
        };
        if !self.card_answers.send(sent) {
            return None;
        }
        let mut out: Out = self.drafts.answer_sent().into();
        self.viewport.follow();
        out.effects.push(DesktopEffect::JumpToLatest);
        if !attachments.is_empty() {
            self.outgoing.hide(&id, attachments.clone());
            out.effects
                .push(DesktopEffect::HideAttachments { ids: attachments });
        }
        Some((id, out))
    }

    /// The host answered a card answer. `error` is why it failed, `card_open` whether its card is
    /// still open, and `host_failed` are the ids of the failed messages the host's state keeps.
    pub fn card_answer_settled(
        &mut self,
        id: &str,
        error: Option<&str>,
        card_open: bool,
        host_failed: &[String],
    ) -> Out {
        let Some(answer) = self.card_answers.get(id).cloned() else {
            return Out::default();
        };
        let shown = self.drafts.selected_key() == answer.thread;
        let mut out = Out::default();
        // A card still open did not take the answer, also without an error.
        match error.or_else(|| card_open.then_some("")) {
            None => {
                self.card_answers.confirm(id);
                self.drafts.answer_ended(&answer.thread, &answer.draft);
            }
            Some(reason) => {
                let failure = self.card_answers.fail(id, reason, card_open && shown);
                self.drafts.answer_ended(&answer.thread, &answer.draft);
                match failure {
                    Some(CardFailure::CardBack(answer)) => {
                        out = self.give_back(&answer);
                        out.effects.push(DesktopEffect::UndoAnnotations);
                        if let Some((option, _)) = answer.option {
                            out.effects.push(DesktopEffect::TickCard {
                                card: answer.card,
                                option,
                            });
                        }
                    }
                    // No card and no row shows why, so the line under the composer does.
                    Some(CardFailure::DraftBack(answer)) => {
                        self.composer.set_error(&answer.thread, reason);
                        out = self.give_back(&answer);
                        out.effects.push(DesktopEffect::UndoAnnotations);
                    }
                    // The host keeps it with its files; where it did not, the window does.
                    Some(CardFailure::Keep(answer)) if !host_failed.contains(&answer.id) => {
                        self.outgoing.keep_failed(Failed {
                            id: answer.id,
                            thread: answer.thread,
                            text: answer.text,
                            reason: reason.to_owned(),
                            attachments: answer.attachments,
                            retryable: true,
                        });
                    }
                    Some(CardFailure::Nothing(answer)) => {
                        self.composer.set_error(&answer.thread, reason);
                    }
                    Some(CardFailure::Keep(_)) | None => {}
                }
            }
        }
        if self.outgoing.unhide(id) {
            out.effects.push(DesktopEffect::ShowAttachments);
        }
        out
    }

    /// Puts the draft of a failed answer back above what the composer it came from holds.
    fn give_back(&mut self, answer: &CardAnswer) -> Out {
        if answer.draft.is_empty() {
            return Out::default();
        }
        if self.drafts.selected_key() != answer.thread {
            let Some((workspace_id, session_id)) = answer.thread.split_once(':') else {
                return Out::default();
            };
            return Out {
                show: None,
                effects: vec![DesktopEffect::ReturnDraft {
                    workspace_id: workspace_id.to_owned(),
                    session_id: session_id.to_owned(),
                    draft: answer.draft.clone(),
                }],
            };
        }
        let text = returned(&answer.draft, self.drafts.text());
        let mut out: Out = self.drafts.edit(&text).into();
        out.show = Some(text);
        out
    }

    /// The user pressed Retry on a failed message. None when it cannot be sent now.
    #[allow(
        clippy::too_many_arguments,
        reason = "one call carries everything the start of a send knows"
    )]
    pub fn retry_failed(
        &mut self,
        workspace: &str,
        session: &str,
        message_id: &str,
        host: &[Failed],
        started_running: bool,
        deliver_as: Option<String>,
    ) -> Option<(u32, Out)> {
        let failed = self
            .outgoing
            .take_for_retry(message_id, &key(workspace, session), host)?;
        let (send, mut effects) = self.start_send(
            workspace,
            session,
            message_id,
            &failed.text,
            started_running,
        );
        self.outgoing
            .attach(&send.to_string(), failed.attachments.clone());
        self.retries.push(send);
        effects.push(DesktopEffect::Submit {
            send,
            text: failed.text,
            deliver_as: started_running.then(|| deliver_as.unwrap_or_else(|| "followUp".into())),
            message_id: message_id.to_owned(),
            edited_message_id: None,
            retry: true,
        });
        Some((
            send,
            Out {
                show: None,
                effects,
            },
        ))
    }

    /// The user pressed Edit on a failed message of the thread the composer shows.
    pub fn edit_failed(
        &mut self,
        workspace: &str,
        session: &str,
        message_id: &str,
        host: &[Failed],
    ) -> Out {
        if self.drafts.selected_key() != key(workspace, session) || self.drafts.editing() {
            return Out::default();
        }
        let thread = key(workspace, session);
        let Some(failed) = self.outgoing.take_for_edit(message_id, &thread, host) else {
            return Out::default();
        };
        let text = above(&failed.text, self.drafts.text());
        let mut out: Out = self.drafts.edit(&text).into();
        out.show = Some(text.clone());
        if host.iter().any(|f| f.id == message_id) {
            out.effects.push(DesktopEffect::EditFailed {
                message_id: message_id.to_owned(),
                draft: text,
            });
        }
        out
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

    /// The host answered a send. `state_draft` is the draft the host's state holds, None when the
    /// send got no state back; `send_error` is why the host did not take the message; `host_failed`
    /// are the ids of the failed messages the host's state keeps.
    pub fn send_settled(
        &mut self,
        send: u32,
        state_draft: Option<&str>,
        send_error: Option<&str>,
        payload: &str,
        annotated: bool,
        host_failed: &[String],
    ) -> Out {
        let id = send.to_string();
        let command = self.commands.remove(&send);
        let retry = self.retries.contains(&send);
        self.retries.retain(|other| *other != send);
        let ok = state_draft.is_some() && send_error.is_none();
        let Some(settled) = self.outgoing.settle(&id, ok, send_error) else {
            return Out::default();
        };
        let mut out = Out::default();
        let edit = self.queue_changes.message_of(&id).is_some();
        if edit {
            if ok {
                self.queue_changes.accept(&id, &self.queue.1);
            } else {
                let reason = send_error.unwrap_or_default();
                self.queue_changes.refuse(&id, reason, &self.queue.1);
            }
        }
        // A refused edit puts its text back above what the composer holds now.
        let previous = command.as_ref().filter(|_| edit && !ok);
        if let Some(previous) = previous
            && self.drafts.selected_key() == settled.thread
        {
            if annotated {
                out.effects.push(DesktopEffect::UndoAnnotations);
            }
            let text = returned(previous, self.drafts.text());
            let restored: Out = self.drafts.edit(&text).into();
            out.show = Some(text);
            out.effects.extend(restored.effects);
        }
        let back = match (
            state_draft.filter(|_| !retry && previous.is_none()),
            &command,
        ) {
            // A failed command goes back into the composer; a failed message stays in the core.
            // A retry never held the composer's text.
            (None, Some(text)) => previous.is_none().then_some((text.as_str(), annotated)),
            (None, None) => None,
            // The host handed the sent payload back, so its annotations come back too.
            (Some(draft), _) => Some((draft, annotated && draft == payload)),
        };
        if let Some((text, undo)) = back {
            if undo {
                out.effects.push(DesktopEffect::UndoAnnotations);
            }
            let restored = self.restore(&settled.thread, send, text);
            out.show = restored.show;
            out.effects.extend(restored.effects);
        }
        // A command is no message; a message the host keeps, or put back, needs no copy here.
        let put_back = !ok
            && self.drafts.selected_key() == settled.thread
            && state_draft.is_some_and(|draft| draft == settled.text);
        if command.is_some() || put_back || host_failed.contains(&settled.message_id) {
            self.outgoing.drop_failed(&settled.message_id);
        }
        if !ok && command.is_none() && !put_back {
            out.effects.push(DesktopEffect::ErrorOnRow);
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

    /// Files were dropped or pasted into a thread's composer: they show before the host has them.
    pub fn attachment_add_begin(&mut self, workspace: &str, session: &str, ids: Vec<String>) {
        self.adding.push((key(workspace, session), ids));
    }

    /// The host took the add of `ids`, or refused it.
    pub fn attachment_add_settled(&mut self, ids: &[String]) {
        self.adding
            .retain(|(_, pending)| !pending.iter().any(|id| ids.contains(id)));
    }

    /// The ids of a thread's files on their way that are not among the host's `listed` ones. Send
    /// waits while there is one.
    #[must_use]
    pub fn attachments_adding(
        &self,
        workspace: &str,
        session: &str,
        listed: &[String],
    ) -> Vec<String> {
        let thread = key(workspace, session);
        self.adding
            .iter()
            .filter(|(t, _)| *t == thread)
            .flat_map(|(_, ids)| ids)
            .filter(|id| !listed.contains(id))
            .cloned()
            .collect()
    }

    /// The user removed an attachment: it leaves the composer at once.
    pub fn attachment_remove_begin(&mut self, id: &str) {
        self.outgoing.hide(&removal(id), vec![id.to_owned()]);
    }

    /// The host answered the removal. Where it failed, the attachment shows again at its place.
    pub fn attachment_remove_settled(&mut self, id: &str) {
        self.outgoing.unhide(&removal(id));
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
