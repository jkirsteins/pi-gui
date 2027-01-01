//! The window's binding of the shared client core, built as WebAssembly with wasm-bindgen.
//!
//! Calls that change state return JSON text: `{ show?: string, effects: [...] }`. The window's
//! TypeScript runs the effects and shows the text; it decides nothing.

mod client;
mod events;
mod merge_queue;
mod picker;
mod thread_actions;
mod thread_list;

pub use thread_actions::{archive_asks, can_stop, change_of, edit, name_changes, question};
pub use thread_list::{build_thread_list, folder_activity, mark_facts, thread_mark};

pub use client::{
    DesktopClient, DesktopEffect, EditThread, Flush, Out, PayloadDecision, QueuedEditSnapshot,
    Shown, patch_tokens,
};

use pi_client_core::card_answers::CardAnswer;
use pi_client_core::image_paths::{ImageShow, NamedImages, PathText};
use pi_client_core::merge_queue::MergeQueueRow;
use pi_client_core::outgoing::{Failed, Row, RowState};
use pi_client_core::queue_changes::Queued;
use pi_client_core::viewport::JumpButton;
use serde::{Deserialize, Serialize};
use wasm_bindgen::{JsError, JsValue, prelude::wasm_bindgen};

fn json<T: Serialize>(value: &T) -> String {
    serde_json::to_string(value).unwrap_or_default()
}

/// A failed message as the host keeps it.
/// What the host shows of a thread's messages, as the window reads it from the state.
#[derive(Default, Deserialize)]
#[serde(default)]
struct HostMessages {
    /// The message ids in the host's transcript.
    shown: Vec<String>,
    queued: Vec<HostQueued>,
    /// The messages pi took from the queue that the transcript does not show yet.
    started: Vec<HostQueued>,
    failed: Vec<HostFailed>,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct HostQueued {
    id: String,
    mode: String,
    text: String,
    attachment_ids: Vec<String>,
    can_steer: bool,
    can_edit: bool,
}

impl HostQueued {
    fn queued(&self) -> Queued {
        Queued {
            id: self.id.clone(),
            text: self.text.clone(),
            attachments: self.attachment_ids.clone(),
            steering: self.mode == "steer",
            can_steer: self.can_steer,
            can_edit: self.can_edit,
            can_delete: true,
            ..Queued::default()
        }
    }
}

#[derive(Deserialize)]
struct HostFailed {
    id: String,
    #[serde(default)]
    text: String,
    #[serde(default)]
    reason: String,
    #[serde(default, rename = "attachmentIds")]
    attachment_ids: Vec<String>,
    #[serde(default)]
    lost: bool,
}

impl HostMessages {
    fn parse(host: &str) -> Self {
        serde_json::from_str(host).unwrap_or_default()
    }

    fn queue(&self) -> Vec<Queued> {
        self.queued.iter().map(HostQueued::queued).collect()
    }

    fn started(&self) -> Vec<Queued> {
        self.started.iter().map(HostQueued::queued).collect()
    }

    fn failed(&self, workspace: &str, session: &str) -> Vec<Failed> {
        self.failed
            .iter()
            .map(|f| Failed {
                id: f.id.clone(),
                thread: format!("{workspace}:{session}"),
                text: f.text.clone(),
                reason: f.reason.clone(),
                attachments: f.attachment_ids.clone(),
                retryable: !f.lost,
            })
            .collect()
    }
}

/// A row after the transcript, for the window.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MessageRow {
    id: String,
    text: String,
    attachment_ids: Vec<String>,
    /// The picked option of a card answer.
    option: Option<String>,
    /// The line under the message. A list, so the window draws it without a branch; a message pi
    /// took from the queue has none.
    status: Vec<SendStatus>,
}

#[derive(Serialize)]
struct SendStatus {
    /// "sending", "queued", "steering" or "failed".
    state: &'static str,
    label: &'static str,
    reasons: Vec<String>,
    actions: Vec<SendAction>,
}

#[derive(Serialize)]
struct SendAction {
    /// "retry", "edit", "edit-queued", "steer" or "delete".
    kind: &'static str,
    label: &'static str,
}

impl From<Row> for MessageRow {
    fn from(row: Row) -> Self {
        let line = match row.state {
            RowState::Failed(ref reason) => {
                Some(("failed", "Failed to send", Some(reason.clone())))
            }
            RowState::Sending | RowState::Waiting { .. } => Some(("sending", "Sending", None)),
            RowState::Queued => Some(("queued", "Queued", row.error.clone())),
            RowState::Steering => Some(("steering", "Steering", row.error.clone())),
            RowState::Started => None,
        };
        // Edit of a queued message and of a failed one go different ways.
        let edit = match row.state {
            RowState::Queued | RowState::Steering => "edit-queued",
            _ => "edit",
        };
        let actions: Vec<SendAction> = [
            (row.can_steer, "steer", "Steer"),
            (row.can_retry, "retry", "Retry"),
            (row.can_edit, edit, "Edit"),
            (row.can_delete, "delete", "Delete"),
        ]
        .into_iter()
        .filter(|(offered, ..)| *offered)
        .map(|(_, kind, label)| SendAction { kind, label })
        .collect();
        Self {
            id: row.id,
            text: row.text,
            attachment_ids: row.attachments,
            option: row.option,
            status: line
                .map(|(state, label, reason)| SendStatus {
                    state,
                    label,
                    reasons: reason.into_iter().filter(|r| !r.is_empty()).collect(),
                    actions,
                })
                .into_iter()
                .collect(),
        }
    }
}

fn thread<'a>(workspace: Option<&'a str>, session: Option<&'a str>) -> Option<(&'a str, &'a str)> {
    workspace.zip(session)
}

/// The tokens of a transcript record after a patch, or undefined when the patch does not fit it.
#[wasm_bindgen(js_name = transcriptPatchTokens)]
#[must_use]
#[allow(
    clippy::too_many_arguments,
    clippy::needless_pass_by_value,
    reason = "the patch and the record it are plain numbers, and wasm-bindgen passes an optional string by value"
)]
pub fn transcript_patch_tokens(
    record_thread: Option<String>,
    patch_thread: &str,
    record_length: u32,
    base_length: u32,
    start: u32,
    delete_count: u32,
    patch_length: u32,
) -> Option<Vec<u32>> {
    patch_tokens(
        record_thread.as_deref(),
        patch_thread,
        record_length,
        base_length,
        start,
        delete_count,
        patch_length,
    )
}

/// Whether a host draft replaces the composer text: it does not when a newer local edit waits.
#[wasm_bindgen(js_name = shouldAdoptComposerSnapshot)]
#[must_use]
#[allow(
    clippy::needless_pass_by_value,
    reason = "wasm-bindgen passes an optional string by value"
)]
pub fn should_adopt_composer_snapshot(source: Option<String>, local_edit_pending: bool) -> bool {
    pi_client_core::drafts::should_adopt_composer_snapshot(source.as_deref(), local_edit_pending)
}

/// The images each block of a text gets for the paths it names. `blocks` is JSON: per block a list
/// of `[kind, string]`, where the kind is `text`, `inlineCode` or `link`; `embedded` is a JSON list
/// of the embedded sources. Gives per block its new sources.
#[wasm_bindgen(js_name = namedImages)]
#[must_use]
pub fn named_images(blocks: &str, embedded: &str) -> String {
    let blocks: Vec<Vec<(String, String)>> = serde_json::from_str(blocks).unwrap_or_default();
    let mut named = NamedImages::default();
    let embedded: Vec<String> = serde_json::from_str(embedded).unwrap_or_default();
    for source in &embedded {
        named.embedded(source);
    }
    let images: Vec<Vec<&str>> = blocks
        .iter()
        .map(|strings| {
            let strings: Vec<(PathText, &str)> = strings
                .iter()
                .map(|(kind, text)| {
                    let kind = match kind.as_str() {
                        "inlineCode" => PathText::Code,
                        "link" => PathText::Link,
                        _ => PathText::Text,
                    };
                    (kind, text.as_str())
                })
                .collect();
            named.block(&strings)
        })
        .collect();
    serde_json::to_string(&images).unwrap_or_default()
}

/// What a markdown image draws: `image`, `missing` or `nothing`.
#[wasm_bindgen(js_name = imageShow)]
#[must_use]
pub fn image_show(src: &str, failed: bool, named: bool) -> String {
    match pi_client_core::image_paths::image_show(src, failed, named) {
        ImageShow::Image => "image",
        ImageShow::Missing => "missing",
        ImageShow::Nothing => "nothing",
    }
    .to_owned()
}

/// Whether a tool's calls are drawn as event boxes.
#[wasm_bindgen(js_name = isEventTool)]
#[must_use]
pub fn is_event_tool(tool_name: &str) -> bool {
    pi_client_core::events::event_tool(tool_name).is_some()
}

/// What the event box of a transcript item shows, as JSON; `null` for an item that is not one.
#[wasm_bindgen(js_name = eventView)]
#[must_use]
pub fn event_view(item: &str) -> String {
    events::view_json(item).unwrap_or_else(|| "null".to_owned())
}

/// The stage badge of a thread row, as JSON: its label and its queue mark.
#[wasm_bindgen(js_name = mergeQueueStageBadge)]
#[must_use]
pub fn merge_queue_stage_badge(input: &str) -> String {
    merge_queue::stage_badge_json(input)
}

/// What the model and effort pickers show, as JSON.
#[wasm_bindgen(js_name = pickerView)]
#[must_use]
pub fn picker_view(input: &str) -> String {
    picker::view_json(input)
}

/// The thread's cost text, which follows its billing type.
#[wasm_bindgen(js_name = usageCostText)]
#[must_use]
#[allow(
    clippy::needless_pass_by_value,
    reason = "wasm-bindgen passes an optional string by value"
)]
pub fn usage_cost_text(billing: Option<String>, subscription: bool, dollars: &str) -> String {
    pi_client_core::usage::cost_text(billing.as_deref(), subscription, dollars)
}

#[derive(Serialize)]
struct CostRowJson<'a> {
    label: &'a str,
    value: String,
}

/// The usage card rows after the token rows, as JSON text.
#[wasm_bindgen(js_name = threadCostRows)]
#[must_use]
#[allow(
    clippy::needless_pass_by_value,
    reason = "wasm-bindgen passes an optional string by value"
)]
pub fn thread_cost_rows(billing: Option<String>, subscription: bool, dollars: &str) -> String {
    let rows = pi_client_core::usage::thread_cost_rows(billing.as_deref(), subscription, dollars);
    let rows: Vec<CostRowJson<'_>> = rows
        .iter()
        .map(|row| CostRowJson {
            label: row.label,
            value: row.value.clone(),
        })
        .collect();
    json(&rows)
}

/// What a running thread's status line says: that it stops, or `live`.
#[wasm_bindgen(js_name = runningText)]
#[must_use]
pub fn running_text(stopping: bool, live: &str) -> String {
    pi_client_core::stops::running_text(stopping, live)
}

/// The client core of one window.
#[wasm_bindgen]
pub struct ClientCore {
    client: DesktopClient<JsValue, JsValue>,
    merge_queue: MergeQueueRow,
}

#[wasm_bindgen]
#[allow(
    clippy::missing_panics_doc,
    clippy::needless_pass_by_value,
    reason = "wasm-bindgen passes optional strings and arrays by value"
)]
impl ClientCore {
    /// Makes the core of a window.
    #[wasm_bindgen(constructor)]
    #[must_use]
    pub fn new() -> ClientCore {
        ClientCore {
            client: DesktopClient::new(),
            merge_queue: MergeQueueRow::default(),
        }
    }

    /// Opens or closes the Merge queue row.
    #[wasm_bindgen(js_name = mergeQueueToggle)]
    pub fn merge_queue_toggle(&mut self) {
        self.merge_queue.toggle();
    }

    /// Sets the clock of the Merge queue row, in milliseconds since the epoch.
    #[wasm_bindgen(js_name = mergeQueueTick)]
    #[allow(
        clippy::cast_possible_truncation,
        reason = "a millisecond clock fits an i64 and JavaScript numbers are whole there"
    )]
    pub fn merge_queue_tick(&mut self, now_ms: f64) {
        self.merge_queue.tick(now_ms as i64);
    }

    /// A number that changes whenever what the Merge queue row shows may have changed.
    #[wasm_bindgen(js_name = mergeQueueRevision)]
    #[must_use]
    pub fn merge_queue_revision(&self) -> u32 {
        self.merge_queue.revision()
    }

    /// What the Merge queue row shows for the lanes and merges in `input`, as JSON.
    #[wasm_bindgen(js_name = mergeQueueView)]
    #[must_use]
    pub fn merge_queue_view(&self, input: &str) -> String {
        merge_queue::view_json(&self.merge_queue, input)
    }

    /// What to do with a transcript main pushed.
    #[wasm_bindgen(js_name = transcriptPayload)]
    pub fn transcript_payload(
        &mut self,
        is_patch: bool,
        received_pushed: bool,
        fits: bool,
    ) -> String {
        json(
            &self
                .client
                .transcript_payload(is_patch, received_pushed, fits),
        )
    }

    /// The composer shows a thread, or none: takes the host's draft when it is another thread.
    #[wasm_bindgen(js_name = draftSelect)]
    pub fn draft_select(
        &mut self,
        workspace_id: Option<String>,
        session_id: Option<String>,
        host_draft: &str,
        host_nonce: u32,
        source: Option<String>,
    ) -> String {
        let selected = thread(workspace_id.as_deref(), session_id.as_deref());
        match self
            .client
            .draft_select(selected, host_draft, host_nonce, source.as_deref())
        {
            Some(out) => json(&HydratedOut {
                hydrated: true,
                out,
            }),
            None => json(&HydratedOut {
                hydrated: false,
                out: Out::default(),
            }),
        }
    }

    /// The host answered the open of a thread: resolves text typed during an open the window left.
    #[wasm_bindgen(js_name = draftOpenAnswered)]
    pub fn draft_open_answered(
        &mut self,
        workspace_id: &str,
        session_id: &str,
        answered_workspace_id: Option<String>,
        answered_session_id: Option<String>,
        host_draft: &str,
    ) {
        self.client.draft_open_answered(
            workspace_id,
            session_id,
            answered_workspace_id.as_deref(),
            answered_session_id.as_deref(),
            host_draft,
        );
    }

    /// Keeps the transcript record main pushed for a thread.
    #[wasm_bindgen(js_name = rememberTranscript)]
    pub fn remember_transcript(
        &mut self,
        workspace_id: Option<String>,
        session_id: Option<String>,
        record: JsValue,
    ) {
        self.client
            .remember_transcript(workspace_id.as_deref(), session_id.as_deref(), record);
    }

    /// The record to show for the selected thread, and whether the window shows the loading state.
    #[wasm_bindgen(js_name = shownTranscript)]
    #[must_use]
    pub fn shown_transcript(
        &self,
        workspace_id: Option<String>,
        session_id: Option<String>,
        held_workspace_id: Option<String>,
        held_session_id: Option<String>,
        held: JsValue,
    ) -> ShownTranscript {
        let held = (!held.is_null() && !held.is_undefined()).then_some(held);
        let shown = self.client.shown_transcript(
            workspace_id.as_deref(),
            session_id.as_deref(),
            held_workspace_id.as_deref(),
            held_session_id.as_deref(),
            held,
        );
        ShownTranscript {
            record: shown.record.unwrap_or(JsValue::NULL),
            loading: shown.loading,
        }
    }

    /// The queued message edit of the host's state, as JSON, told before the draft of that state.
    #[wasm_bindgen(js_name = draftQueuedEdit)]
    pub fn draft_queued_edit(&mut self, edit: &str) {
        self.client
            .draft_queued_edit(serde_json::from_str(edit).unwrap_or_default());
    }

    /// The host's draft changed or was pushed again.
    #[wasm_bindgen(js_name = draftHostSnapshot)]
    pub fn draft_host_snapshot(
        &mut self,
        host_draft: &str,
        nonce: u32,
        source: Option<String>,
    ) -> String {
        json(
            &self
                .client
                .draft_host_snapshot(host_draft, nonce, source.as_deref()),
        )
    }

    /// The composer text changed.
    #[wasm_bindgen(js_name = draftEdit)]
    pub fn draft_edit(&mut self, text: &str) -> String {
        json(&self.client.draft_edit(text))
    }

    /// The draft save timer fired.
    #[wasm_bindgen(js_name = draftTimerFired)]
    pub fn draft_timer_fired(&mut self) -> String {
        json(&self.client.draft_timer_fired())
    }

    /// A draft save ended; `host_draft` is undefined when it failed. The host ids name the thread whose draft the answer holds.
    #[wasm_bindgen(js_name = draftSaveDone)]
    pub fn draft_save_done(
        &mut self,
        write: u32,
        host_draft: Option<String>,
        host_workspace_id: Option<String>,
        host_session_id: Option<String>,
    ) {
        self.client.draft_save_done(
            write,
            host_draft.as_deref(),
            thread(host_workspace_id.as_deref(), host_session_id.as_deref()),
        );
    }

    /// Saves a pending draft now.
    #[wasm_bindgen(js_name = draftFlush)]
    pub fn draft_flush(&mut self) -> String {
        json(&self.client.draft_flush())
    }

    /// Empties the composer for a send.
    #[wasm_bindgen(js_name = draftClearForSubmit)]
    pub fn draft_clear_for_submit(&mut self) -> String {
        json(&self.client.draft_clear_for_submit())
    }

    /// The first step of an explicit flush of the draft of a thread.
    #[wasm_bindgen(js_name = draftExplicitFlushStart)]
    pub fn draft_explicit_flush_start(&mut self, workspace_id: &str, session_id: &str) -> String {
        json(
            &self
                .client
                .draft_explicit_flush_start(workspace_id, session_id),
        )
    }

    /// The second step: the write to send once the earlier writes ended.
    #[wasm_bindgen(js_name = draftExplicitFlushWrite)]
    pub fn draft_explicit_flush_write(&mut self, workspace_id: &str, session_id: &str) -> String {
        json(
            &self
                .client
                .draft_explicit_flush_write(workspace_id, session_id),
        )
    }

    /// The third step: the explicit write ended.
    #[wasm_bindgen(js_name = draftExplicitFlushDone)]
    pub fn draft_explicit_flush_done(&mut self, write: u32, failed: bool) -> String {
        json(&self.client.draft_explicit_flush_done(write, failed))
    }

    /// The thread a composer action may target, as JSON `{ workspaceId, sessionId }`, or `null` while a selection waits for main.
    #[wasm_bindgen(js_name = actionTarget)]
    #[must_use]
    pub fn action_target(
        &self,
        workspace_id: Option<String>,
        session_id: Option<String>,
    ) -> String {
        json(
            &self
                .client
                .action_target(workspace_id.as_deref(), session_id.as_deref())
                .map(|(workspace_id, session_id)| Watched {
                    workspace_id,
                    session_id,
                }),
        )
    }

    /// How many times the composer text changed.
    #[wasm_bindgen(js_name = draftEditCount)]
    #[must_use]
    pub fn draft_edit_count(&self) -> u32 {
        self.client.draft_edit_count()
    }

    /// Whether the composer text changed since the host last held it.
    #[wasm_bindgen(js_name = draftEditPending)]
    #[must_use]
    pub fn draft_edit_pending(&self) -> bool {
        self.client.draft_edit_pending()
    }

    /// The composer text.
    #[wasm_bindgen(js_name = draftText)]
    #[must_use]
    pub fn draft_text(&self) -> String {
        self.client.draft_text().to_owned()
    }

    /// A send starts; returns its id and the effects to run.
    ///
    /// # Errors
    ///
    /// Fails when `random` is not 16 bytes.
    #[wasm_bindgen(js_name = sendBegin)]
    #[allow(
        clippy::too_many_arguments,
        reason = "one call carries everything the start of a send knows"
    )]
    pub fn send_begin(
        &mut self,
        workspace_id: &str,
        session_id: &str,
        previous_draft: &str,
        text: &str,
        attachment_ids: Vec<String>,
        started_running: bool,
        deliver_as: Option<String>,
        command: bool,
        random: &[u8],
    ) -> Result<String, JsError> {
        let random: [u8; 16] = random
            .try_into()
            .map_err(|_| JsError::new("a send needs 16 random bytes"))?;
        let (send, out) = self.client.send_begin(
            workspace_id,
            session_id,
            previous_draft,
            text,
            attachment_ids,
            started_running,
            deliver_as,
            command,
            random,
        );
        Ok(json(&SendOut { send, out }))
    }

    /// The messages of a thread that show after its transcript, as JSON. `host` is the JSON of
    /// what the host shows of the thread's messages.
    #[wasm_bindgen(js_name = messageRows)]
    #[must_use]
    #[allow(
        clippy::needless_pass_by_value,
        reason = "wasm-bindgen passes an optional string by value"
    )]
    pub fn message_rows(
        &mut self,
        workspace_id: Option<String>,
        session_id: Option<String>,
        host: &str,
    ) -> String {
        let host = HostMessages::parse(host);
        let rows: Vec<MessageRow> = thread(workspace_id.as_deref(), session_id.as_deref())
            .map(|(workspace, session)| {
                self.client.rows(
                    workspace,
                    session,
                    &host.shown,
                    host.queue(),
                    &host.started(),
                    &host.failed(workspace, session),
                )
            })
            .unwrap_or_default()
            .into_iter()
            .map(MessageRow::from)
            .collect();
        json(&rows)
    }

    /// The user pressed Retry on a failed message; returns the send and its effects.
    ///
    /// # Errors
    ///
    /// Fails when the message cannot be sent now.
    #[wasm_bindgen(js_name = retryFailed)]
    pub fn retry_failed(
        &mut self,
        workspace_id: &str,
        session_id: &str,
        message_id: &str,
        host: &str,
        started_running: bool,
    ) -> Result<String, JsError> {
        let failed = HostMessages::parse(host).failed(workspace_id, session_id);
        let (send, out) = self
            .client
            .retry_failed(
                workspace_id,
                session_id,
                message_id,
                &failed,
                started_running,
                None,
            )
            .ok_or_else(|| JsError::new("This message cannot be sent now."))?;
        Ok(json(&SendOut { send, out }))
    }

    /// The user pressed Edit on a failed message; returns the composer text and the effects.
    #[wasm_bindgen(js_name = editFailed)]
    pub fn edit_failed(
        &mut self,
        workspace_id: &str,
        session_id: &str,
        message_id: &str,
        host: &str,
    ) -> String {
        let failed = HostMessages::parse(host).failed(workspace_id, session_id);
        json(
            &self
                .client
                .edit_failed(workspace_id, session_id, message_id, &failed),
        )
    }

    /// The user pressed Steer or Delete on a queued message; the id of the change to settle, or
    /// undefined when it must not be sent.
    #[wasm_bindgen(js_name = queueChangeBegin)]
    pub fn queue_change_begin(
        &mut self,
        workspace_id: &str,
        session_id: &str,
        message_id: &str,
        delete: bool,
    ) -> Option<String> {
        self.client
            .queue_change_begin(workspace_id, session_id, message_id, delete)
    }

    /// The host answered a queue change; false when `error` is for the line under the composer.
    #[wasm_bindgen(js_name = queueChangeSettled)]
    #[allow(
        clippy::needless_pass_by_value,
        reason = "wasm-bindgen passes an optional string by value"
    )]
    pub fn queue_change_settled(&mut self, request: &str, error: Option<String>) -> bool {
        self.client.queue_change_settled(request, error.as_deref())
    }

    /// The user pressed Edit on a queued message; returns the composer text and the effects.
    #[wasm_bindgen(js_name = queuedEditBegin)]
    pub fn queued_edit_begin(
        &mut self,
        workspace_id: &str,
        session_id: &str,
        message_id: &str,
    ) -> String {
        json(
            &self
                .client
                .queued_edit_begin(workspace_id, session_id, message_id),
        )
    }

    /// The host answered an Edit; `error` is undefined when it opened it.
    #[wasm_bindgen(js_name = queuedEditSettled)]
    #[allow(
        clippy::needless_pass_by_value,
        reason = "wasm-bindgen passes an optional value by value"
    )]
    pub fn queued_edit_settled(
        &mut self,
        workspace_id: &str,
        session_id: &str,
        message_id: &str,
        error: Option<String>,
    ) -> String {
        json(&self.client.queued_edit_settled(
            workspace_id,
            session_id,
            message_id,
            error.as_deref(),
        ))
    }

    /// The queued message the edit bar is for; `host` is the one the host holds open.
    #[wasm_bindgen(js_name = editingMessage)]
    #[must_use]
    #[allow(
        clippy::needless_pass_by_value,
        reason = "wasm-bindgen passes an optional value by value"
    )]
    pub fn editing_message(
        &self,
        workspace_id: &str,
        session_id: &str,
        host: Option<String>,
    ) -> Option<String> {
        self.client
            .editing_message(workspace_id, session_id, host.as_deref())
    }

    /// Whether the card has an answer on its way, so it does not show.
    #[wasm_bindgen(js_name = cardAnswered)]
    #[must_use]
    pub fn card_answered(&self, workspace_id: &str, session_id: &str, card: &str) -> bool {
        self.client.card_answered(workspace_id, session_id, card)
    }

    /// Whether an answer from the composer of this thread is on its way.
    #[wasm_bindgen(js_name = cardAnswerPending)]
    #[must_use]
    pub fn card_answer_pending(&self, workspace_id: &str, session_id: &str) -> bool {
        self.client.card_answer_pending(workspace_id, session_id)
    }

    /// Why the last answer of a card failed, or undefined.
    #[wasm_bindgen(js_name = cardError)]
    #[must_use]
    pub fn card_error(&self, workspace_id: &str, session_id: &str, card: &str) -> Option<String> {
        self.client
            .card_error(workspace_id, session_id, card)
            .map(str::to_owned)
    }

    /// The composer sends a card answer. `answer` is its JSON; returns the answer id and the
    /// effects, or undefined while the card has an answer.
    ///
    /// # Errors
    ///
    /// Fails when `random` is not 16 bytes, or `answer` does not have its form.
    #[wasm_bindgen(js_name = cardAnswerBegin)]
    pub fn card_answer_begin(&mut self, answer: &str, random: &[u8]) -> Result<String, JsError> {
        let random: [u8; 16] = random
            .try_into()
            .map_err(|_| JsError::new("an answer needs 16 random bytes"))?;
        let answer: AnswerInput =
            serde_json::from_str(answer).map_err(|error| JsError::new(&error.to_string()))?;
        // `null` while the card has an answer.
        Ok(json(
            &self
                .client
                .card_answer_begin(answer.into(), random)
                .map(|(id, out)| AnswerOut { id, out }),
        ))
    }

    /// The host answered a card answer; `error` is undefined when it took it.
    #[wasm_bindgen(js_name = cardAnswerSettled)]
    #[allow(
        clippy::needless_pass_by_value,
        reason = "wasm-bindgen passes an optional value by value"
    )]
    pub fn card_answer_settled(
        &mut self,
        id: &str,
        error: Option<String>,
        card_open: bool,
        failed_ids: Option<Vec<String>>,
    ) -> String {
        json(&self.client.card_answer_settled(
            id,
            error.as_deref(),
            card_open,
            &failed_ids.unwrap_or_default(),
        ))
    }

    /// The jump button for the view: "hidden", "latest" or "new-activity".
    #[wasm_bindgen(js_name = viewportButton)]
    pub fn viewport_button(
        &mut self,
        thread: &str,
        following: bool,
        remaining: f64,
        content: &str,
    ) -> String {
        match self
            .client
            .viewport_button(thread, following, remaining, content)
        {
            JumpButton::Hidden => "hidden",
            JumpButton::Latest => "latest",
            JumpButton::NewActivity => "new-activity",
        }
        .to_owned()
    }

    /// The host answered a send; `state_draft` is undefined when it returned no state, and
    /// `rejected` is the error of a call that failed.
    #[wasm_bindgen(js_name = sendSettled)]
    #[allow(
        clippy::too_many_arguments,
        reason = "the window hands over what the host answered, one value each"
    )]
    pub fn send_settled(
        &mut self,
        send: u32,
        state_draft: Option<String>,
        send_error: Option<String>,
        text: &str,
        annotated: bool,
        failed_ids: Option<Vec<String>>,
        rejected: Option<String>,
    ) -> String {
        json(&self.client.send_settled(
            send,
            state_draft.as_deref(),
            send_error.or(rejected).as_deref(),
            text,
            annotated,
            &failed_ids.unwrap_or_default(),
        ))
    }

    /// The threads whose sends wait for the thread to run, as JSON.
    #[wasm_bindgen(js_name = releaseWatch)]
    #[must_use]
    pub fn release_watch(&self) -> String {
        json(
            &self
                .client
                .release_watch()
                .into_iter()
                .map(|(workspace_id, session_id)| Watched {
                    workspace_id,
                    session_id,
                })
                .collect::<Vec<_>>(),
        )
    }

    /// The status of a thread is known; sends to a thread that runs now end early.
    #[wasm_bindgen(js_name = threadStatus)]
    pub fn thread_status(
        &mut self,
        workspace_id: &str,
        session_id: &str,
        status: Option<String>,
    ) -> String {
        json(
            &self
                .client
                .thread_status(workspace_id, session_id, status.as_deref()),
        )
    }

    /// The ids of the attachments hidden while their send is in flight.
    #[wasm_bindgen(js_name = hiddenAttachmentIds)]
    #[must_use]
    pub fn hidden_attachment_ids(&self) -> Vec<String> {
        self.client.hidden_attachment_ids().to_vec()
    }

    /// Files were dropped or pasted into a thread's composer: they show before main has them.
    #[wasm_bindgen(js_name = attachmentAddBegin)]
    pub fn attachment_add_begin(&mut self, workspace_id: &str, session_id: &str, ids: Vec<String>) {
        self.client
            .attachment_add_begin(workspace_id, session_id, ids);
    }

    /// Main took the add of these ids, or refused it.
    #[wasm_bindgen(js_name = attachmentAddSettled)]
    #[allow(
        clippy::needless_pass_by_value,
        reason = "wasm-bindgen passes arrays by value"
    )]
    pub fn attachment_add_settled(&mut self, ids: Vec<String>) {
        self.client.attachment_add_settled(&ids);
    }

    /// The ids of a thread's files on their way that main's `listed` ones do not have.
    #[wasm_bindgen(js_name = attachmentsAdding)]
    #[must_use]
    #[allow(
        clippy::needless_pass_by_value,
        reason = "wasm-bindgen passes arrays by value"
    )]
    pub fn attachments_adding(
        &self,
        workspace_id: &str,
        session_id: &str,
        listed: Vec<String>,
    ) -> Vec<String> {
        self.client
            .attachments_adding(workspace_id, session_id, &listed)
    }

    /// What a click on a row or chip acts on: `id`, or nothing for a later click of a double
    /// click. A row or chip leaves at once, so that click would act on the one that slid under.
    #[wasm_bindgen(js_name = clicked)]
    #[must_use]
    #[allow(
        clippy::unused_self,
        reason = "the window calls the core through this object"
    )]
    pub fn clicked(&self, id: &str, clicks: u32) -> Vec<String> {
        (clicks <= 1).then(|| id.to_owned()).into_iter().collect()
    }

    /// The user removed an attachment: it leaves the composer at once.
    #[wasm_bindgen(js_name = attachmentRemoveBegin)]
    pub fn attachment_remove_begin(&mut self, attachment_id: &str) {
        self.client.attachment_remove_begin(attachment_id);
    }

    /// Main answered the removal; where it failed, the attachment shows again.
    #[wasm_bindgen(js_name = attachmentRemoveSettled)]
    pub fn attachment_remove_settled(&mut self, attachment_id: &str) {
        self.client.attachment_remove_settled(attachment_id);
    }

    /// The user pressed Stop; the id of the stop to send, or undefined when it must not be sent.
    #[wasm_bindgen(js_name = stopBegin)]
    pub fn stop_begin(
        &mut self,
        workspace_id: &str,
        session_id: &str,
        running: bool,
        led: bool,
    ) -> Option<u32> {
        self.client
            .stop_begin(workspace_id, session_id, running, led)
    }

    /// The host answered a stop; returns the effects to run.
    #[wasm_bindgen(js_name = stopSettled)]
    pub fn stop_settled(&mut self, stop: u32, ok: bool) -> String {
        json(&self.client.stop_settled(stop, ok))
    }

    /// The timer of an answered stop fired.
    #[wasm_bindgen(js_name = stopExpired)]
    pub fn stop_expired(&mut self, stop: u32) {
        self.client.stop_expired(stop);
    }

    /// Whether the thread runs and the user pressed Stop.
    #[wasm_bindgen]
    #[must_use]
    pub fn stopping(
        &self,
        workspace_id: Option<String>,
        session_id: Option<String>,
        running: bool,
    ) -> bool {
        workspace_id
            .zip(session_id)
            .is_some_and(|(workspace, session)| self.client.stopping(&workspace, &session, running))
    }

    /// The user picked `value` for the setting `key`, in the request `id`. Ignores an undefined value.
    #[wasm_bindgen(js_name = valueStart)]
    pub fn value_start(&mut self, key: String, id: u32, value: JsValue) {
        if !value.is_undefined() {
            self.client.value_start(key, id, value);
        }
    }

    /// The request `id` ended. With `read_back` the value stays until `valueConfirmAll`.
    #[wasm_bindgen(js_name = valueSettle)]
    pub fn value_settle(&mut self, key: &str, id: u32, ok: bool, read_back: bool) {
        self.client.value_settle(key, id, ok, read_back);
    }

    /// How many changes so far asked for their values to be read again.
    #[wasm_bindgen(js_name = valueReadBacks)]
    #[must_use]
    pub fn value_read_backs(&self) -> u32 {
        self.client.value_read_backs()
    }

    /// The window read the desktop's values again.
    #[wasm_bindgen(js_name = valueConfirmAll)]
    pub fn value_confirm_all(&mut self) {
        self.client.value_confirm_all();
    }

    /// The picked value while one is held for `key`, else `live`.
    #[wasm_bindgen(js_name = valueShown)]
    #[must_use]
    pub fn value_shown(&self, key: &str, live: JsValue) -> JsValue {
        self.client.value_shown(key, live)
    }

    /// The composer shows another thread: an error of the window itself goes away. True when there was one.
    #[wasm_bindgen(js_name = composerSelect)]
    pub fn composer_select(&mut self) -> bool {
        self.client.composer_select()
    }

    /// The error under the composer of a thread.
    #[wasm_bindgen(js_name = composerError)]
    #[must_use]
    pub fn composer_error(&self, workspace_id: &str, session_id: &str) -> Option<String> {
        self.client
            .composer_error(workspace_id, session_id)
            .map(str::to_owned)
    }

    /// Shows an error under the composer of a thread.
    #[wasm_bindgen(js_name = showComposerError)]
    pub fn show_composer_error(&mut self, workspace_id: &str, session_id: &str, message: &str) {
        self.client
            .show_composer_error(workspace_id, session_id, message);
    }

    /// Clears the error of a thread. True when there was one.
    #[wasm_bindgen(js_name = clearComposerError)]
    pub fn clear_composer_error(&mut self, workspace_id: &str, session_id: &str) -> bool {
        self.client.clear_composer_error(workspace_id, session_id)
    }
}

/// The answer of `shownTranscript`.
#[wasm_bindgen]
pub struct ShownTranscript {
    record: JsValue,
    loading: bool,
}

#[wasm_bindgen]
impl ShownTranscript {
    /// The record to show, or null.
    #[wasm_bindgen(getter)]
    #[must_use]
    pub fn record(&self) -> JsValue {
        self.record.clone()
    }

    /// Whether the window shows the loading state.
    #[wasm_bindgen(getter)]
    #[must_use]
    pub fn loading(&self) -> bool {
        self.loading
    }
}

impl Default for ClientCore {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Serialize)]
struct HydratedOut {
    hydrated: bool,
    #[serde(flatten)]
    out: Out,
}

#[derive(Serialize)]
struct SendOut {
    send: u32,
    #[serde(flatten)]
    out: Out,
}

/// A card answer as the window's composer sends it.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AnswerInput {
    card: String,
    /// The thread that raised the card.
    card_workspace_id: String,
    card_session_id: String,
    /// The thread whose composer the answer comes from.
    workspace_id: String,
    session_id: String,
    option: Option<u32>,
    #[serde(default)]
    option_label: String,
    #[serde(default)]
    text: String,
    #[serde(default)]
    draft: String,
    #[serde(default)]
    attachment_ids: Vec<String>,
}

impl From<AnswerInput> for CardAnswer {
    fn from(input: AnswerInput) -> Self {
        Self {
            card: input.card,
            card_thread: format!("{}:{}", input.card_workspace_id, input.card_session_id),
            thread: format!("{}:{}", input.workspace_id, input.session_id),
            option: input.option.map(|at| (at, input.option_label)),
            text: input.text,
            draft: input.draft,
            attachments: input.attachment_ids,
            ..Self::default()
        }
    }
}

#[derive(Serialize)]
struct AnswerOut {
    id: String,
    #[serde(flatten)]
    out: Out,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Watched {
    workspace_id: String,
    session_id: String,
}
