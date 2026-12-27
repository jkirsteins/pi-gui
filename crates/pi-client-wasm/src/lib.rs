//! The window's binding of the shared client core, built as WebAssembly with wasm-bindgen.
//!
//! Calls that change state return JSON text: `{ show?: string, effects: [...] }`. The window's
//! TypeScript runs the effects and shows the text; it decides nothing.

mod client;

pub use client::{DesktopClient, DesktopEffect, Flush, Out, PayloadDecision, Shown, patch_tokens};

use serde::Serialize;
use wasm_bindgen::{JsValue, prelude::wasm_bindgen};

fn json<T: Serialize>(value: &T) -> String {
    serde_json::to_string(value).unwrap_or_default()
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

/// The client core of one window.
#[wasm_bindgen]
pub struct ClientCore {
    client: DesktopClient<u32, JsValue>,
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
        }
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
    ) -> String {
        let (send, out) = self.client.send_begin(
            workspace_id,
            session_id,
            previous_draft,
            text,
            attachment_ids,
            started_running,
            deliver_as,
        );
        json(&SendOut { send, out })
    }

    /// The host answered a send; `state_draft` is undefined when it returned no state.
    #[wasm_bindgen(js_name = sendSettled)]
    pub fn send_settled(
        &mut self,
        send: u32,
        state_draft: Option<String>,
        text: &str,
        annotated: bool,
    ) -> String {
        json(
            &self
                .client
                .send_settled(send, state_draft.as_deref(), text, annotated),
        )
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

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Watched {
    workspace_id: String,
    session_id: String,
}
