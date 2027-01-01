//! The composer's attachments and the paced upload that sends them.

use crate::app::{Cmd, Model};
use crate::connection::NOT_SENT;
use crate::effects::{AttachKind, Event, ImageOperation, TimerOperation};
use crate::view::{ComposerAttachmentView, UploadView};
use crux_core::Command;
use pi_client_core::outgoing::Waiting;
use pi_remote_protocol::{
    MAX_UPLOAD_BYTES, MESSAGE_ID_SINCE_VERSION, Message, ThreadAction, UPLOAD_CHUNK_BYTES,
    UPLOADS_SINCE_VERSION, UploadKind,
};
use std::sync::Arc;

const UPLOAD_TICK_MS: u32 = 50;
const UPLOAD_WINDOW_BYTES: u32 = 32 * UPLOAD_CHUNK_BYTES;

/// An attachment the user added and the desktop has not taken.
#[derive(Clone)]
pub(crate) struct Draft {
    id: u32,
    kind: AttachKind,
    name: String,
    bytes: Arc<Vec<u8>>,
}

impl Draft {
    pub(crate) fn name(&self) -> &str {
        &self.name
    }
}

/// What a running upload sends once the last attachment is there.
pub(crate) enum Target {
    Thread {
        thread: String,
        action: ThreadAction,
    },
    /// The `start_thread` message, without the upload ids.
    Start { message: Box<Message> },
    /// A waiting message; its upload does not block the composer.
    Waiting { message: Box<Waiting> },
}

/// A send that uploads its attachments before it sends the message.
pub(crate) struct Outgoing {
    target: Target,
    command: String,
    drafts: Vec<Draft>,
    index: usize,
    started: bool,
    sent: u32,
    acked: u32,
    done_bytes: u64,
    total_bytes: u64,
    tick_pending: bool,
}

impl Outgoing {
    fn upload_id(&self) -> String {
        format!("{}-{}", self.command, self.index)
    }

    fn size(&self) -> u32 {
        size_of(&self.drafts[self.index])
    }
}

#[derive(Default)]
pub(crate) struct Uploads {
    pub(crate) drafts: Vec<Draft>,
    new_thread_drafts: Vec<Draft>,
    next_id: u32,
    outgoing: Option<Outgoing>,
    generation: u32,
}

impl Uploads {
    pub fn view(&self) -> Vec<ComposerAttachmentView> {
        draft_views(&self.drafts)
    }

    pub fn new_thread_view(&self) -> Vec<ComposerAttachmentView> {
        draft_views(&self.new_thread_drafts)
    }

    pub fn has_new_thread_drafts(&self) -> bool {
        !self.new_thread_drafts.is_empty()
    }

    /// The upload of a running thread start, when there is one.
    pub fn start_upload_view(&self) -> Option<UploadView> {
        match self.outgoing.as_ref()?.target {
            Target::Start { .. } => self.upload_view(),
            Target::Thread { .. } | Target::Waiting { .. } => None,
        }
    }

    pub fn clear_drafts(&mut self) {
        self.drafts.clear();
    }

    pub fn sending_from(&self, thread: Option<&str>) -> bool {
        self.outgoing.as_ref().is_some_and(|out| match &out.target {
            Target::Thread { thread: from, .. } => thread == Some(from.as_str()),
            Target::Start { .. } | Target::Waiting { .. } => false,
        })
    }

    /// Whether the files of a message of `thread` upload now.
    pub fn sends_for(&self, thread: &str) -> bool {
        self.outgoing.as_ref().is_some_and(|out| match &out.target {
            Target::Thread { thread: from, .. } => from == thread,
            Target::Waiting { message } => message.thread == thread,
            Target::Start { .. } => false,
        })
    }

    /// Whether another send is running and this composer has attachments.
    pub fn blocks_other_thread(&self) -> bool {
        self.outgoing.is_some() && !self.drafts.is_empty()
    }

    /// The message of `thread` whose attachments upload: its id, text and attachment names.
    pub(crate) fn uploading_message(&self, thread: &str) -> Option<(&str, &str, Vec<String>)> {
        let out = self.outgoing.as_ref()?;
        let Target::Thread {
            thread: to,
            action:
                ThreadAction::Send { text, .. }
                | ThreadAction::Steer { text, .. }
                | ThreadAction::Queue { text, .. },
        } = &out.target
        else {
            return None;
        };
        let names = out.drafts.iter().map(|d| d.name().to_owned()).collect();
        (to == thread).then_some((out.command.as_str(), text.as_str(), names))
    }

    pub fn is_for(&self, id: &str) -> bool {
        self.outgoing.as_ref().is_some_and(|out| out.command == id)
    }

    pub fn running(&self) -> bool {
        self.outgoing.is_some()
    }

    pub fn upload_view(&self) -> Option<UploadView> {
        let out = self.outgoing.as_ref()?;
        let percent = (out.done_bytes + u64::from(out.acked))
            .saturating_mul(100)
            .checked_div(out.total_bytes)
            .unwrap_or(0);
        Some(UploadView {
            current: u32::try_from(out.index + 1).unwrap_or(u32::MAX),
            count: u32::try_from(out.drafts.len()).unwrap_or(u32::MAX),
            percent: u32::try_from(percent.min(100)).unwrap_or(100),
        })
    }
}

fn draft_views(drafts: &[Draft]) -> Vec<ComposerAttachmentView> {
    drafts
        .iter()
        .map(|draft| ComposerAttachmentView {
            id: draft.id,
            kind: draft.kind,
            name: draft.name.clone(),
            size: size_of(draft),
            key: (draft.kind == AttachKind::Image).then(|| draft_key(draft.id)),
        })
        .collect()
}

fn size_of(draft: &Draft) -> u32 {
    u32::try_from(draft.bytes.len()).unwrap_or(u32::MAX)
}

fn draft_key(id: u32) -> String {
    format!("draft:{id}")
}

fn with_attachments(action: ThreadAction, ids: Vec<String>) -> ThreadAction {
    match action {
        ThreadAction::Send { text, .. } => ThreadAction::Send {
            text,
            attachments: ids,
        },
        ThreadAction::Steer { text, .. } => ThreadAction::Steer {
            text,
            attachments: ids,
        },
        ThreadAction::Queue { text, .. } => ThreadAction::Queue {
            text,
            attachments: ids,
        },
        other => other,
    }
}

impl Model {
    pub(crate) fn can_attach(&self) -> bool {
        self.mirror.open_summary().is_some()
            && !self.stale()
            && self
                .session_version()
                .is_some_and(|version| version >= UPLOADS_SINCE_VERSION)
    }

    pub(crate) fn attach(
        &mut self,
        thread: &str,
        kind: AttachKind,
        name: String,
        bytes: Vec<u8>,
    ) -> Cmd {
        if self.mirror.open() != Some(thread) || !self.can_attach() {
            return Command::done();
        }
        if bytes.len() > MAX_UPLOAD_BYTES as usize {
            self.composer
                .set_error(thread, &format!("{name} is larger than 25 MB."));
            return Command::done();
        }
        self.uploads.next_id += 1;
        let id = self.uploads.next_id;
        self.composer.clear();
        let image = (kind == AttachKind::Image).then(|| bytes.clone());
        self.uploads.drafts.push(Draft {
            id,
            kind,
            name,
            bytes: Arc::new(bytes),
        });
        match image {
            Some(bytes) => {
                Command::notify_shell(ImageOperation::whole(draft_key(id), bytes)).into()
            }
            None => Command::done(),
        }
    }

    pub(crate) fn remove_attachment(&mut self, id: u32) -> Cmd {
        self.uploads.drafts.retain(|draft| draft.id != id);
        Command::done()
    }

    pub(crate) fn attach_to_new_thread(
        &mut self,
        kind: AttachKind,
        name: String,
        bytes: Vec<u8>,
    ) -> Cmd {
        if !self.can_attach_to_new_thread() {
            return Command::done();
        }
        if bytes.len() > MAX_UPLOAD_BYTES as usize {
            self.start_error = Some(format!("{name} is larger than 25 MB."));
            return Command::done();
        }
        self.uploads.next_id += 1;
        let id = self.uploads.next_id;
        self.start_error = None;
        let image = (kind == AttachKind::Image).then(|| bytes.clone());
        self.uploads.new_thread_drafts.push(Draft {
            id,
            kind,
            name,
            bytes: Arc::new(bytes),
        });
        match image {
            Some(bytes) => {
                Command::notify_shell(ImageOperation::whole(draft_key(id), bytes)).into()
            }
            None => Command::done(),
        }
    }

    pub(crate) fn remove_new_thread_attachment(&mut self, id: u32) -> Cmd {
        self.uploads
            .new_thread_drafts
            .retain(|draft| draft.id != id);
        Command::done()
    }

    /// Takes the New thread attachments and starts uploading them; the message follows the last upload.
    pub(crate) fn start_thread_upload(&mut self, message: Message) -> Cmd {
        let drafts = std::mem::take(&mut self.uploads.new_thread_drafts);
        self.start_upload(
            Target::Start {
                message: Box::new(message),
            },
            drafts,
            None,
        )
    }

    /// Starts uploading the composer's drafts; the message follows the last upload.
    pub(crate) fn start_send_upload(
        &mut self,
        thread: String,
        action: ThreadAction,
        drafts: Vec<Draft>,
        id: Option<String>,
    ) -> Cmd {
        if let Some(id) = &id
            && self.session_version() >= Some(MESSAGE_ID_SINCE_VERSION)
        {
            self.attached.insert(id.clone(), drafts.clone());
        }
        self.start_upload(Target::Thread { thread, action }, drafts, id)
    }

    pub(crate) fn start_waiting_upload(&mut self, waiting: Waiting, drafts: Vec<Draft>) -> Cmd {
        let id = waiting.id.clone();
        let message = Box::new(waiting);
        self.start_upload(Target::Waiting { message }, drafts, Some(id))
    }

    fn start_upload(&mut self, target: Target, drafts: Vec<Draft>, id: Option<String>) -> Cmd {
        let total_bytes = drafts.iter().map(|draft| u64::from(size_of(draft))).sum();
        let command = if let Target::Start { message } = &target
            && let Message::StartThread { id, .. } = &**message
        {
            id.clone()
        } else if let Some(id) = id {
            id
        } else {
            self.command_counter += 1;
            format!("c{}", self.command_counter)
        };
        if !matches!(target, Target::Waiting { .. }) {
            self.composer.clear();
        }
        self.uploads.outgoing = Some(Outgoing {
            target,
            command,
            drafts,
            index: 0,
            started: false,
            sent: 0,
            acked: 0,
            done_bytes: 0,
            total_bytes,
            tick_pending: false,
        });
        self.schedule_upload_tick()
    }

    fn schedule_upload_tick(&mut self) -> Cmd {
        let generation = self.uploads.generation;
        match self.uploads.outgoing.as_mut() {
            Some(out) if !out.tick_pending => {
                out.tick_pending = true;
                Command::request_from_shell(TimerOperation { ms: UPLOAD_TICK_MS })
                    .then_send(move |()| Event::UploadTick(generation))
            }
            _ => Command::done(),
        }
    }

    pub(crate) fn on_upload_tick(&mut self, generation: u32) -> Cmd {
        if generation != self.uploads.generation {
            return Command::done();
        }
        let Some(out) = self.uploads.outgoing.as_mut() else {
            return Command::done();
        };
        out.tick_pending = false;
        let upload = out.upload_id();
        let size = out.size();
        let starting = !out.started;
        let message = if starting {
            let draft = &out.drafts[out.index];
            out.started = true;
            Message::UploadStart {
                upload,
                command: out.command.clone(),
                thread: match &out.target {
                    Target::Thread { thread, .. } => Some(thread.clone()),
                    Target::Start { .. } => None,
                    Target::Waiting { message } => Some(message.thread.clone()),
                },
                kind: match draft.kind {
                    AttachKind::Image => UploadKind::Image,
                    AttachKind::File => UploadKind::File,
                },
                name: draft.name.clone(),
                size,
            }
        } else {
            let len = UPLOAD_CHUNK_BYTES.min(size.saturating_sub(out.sent));
            if len == 0 || out.sent - out.acked + len > UPLOAD_WINDOW_BYTES {
                return Command::done();
            }
            let from = out.sent as usize;
            let data = data_encoding::BASE64
                .encode(&out.drafts[out.index].bytes[from..from + len as usize]);
            let message = Message::UploadChunk {
                upload,
                offset: out.sent,
                data,
            };
            out.sent += len;
            message
        };
        let more = starting || out.sent < size;
        match self.transmit(&message) {
            Ok(send) if more => send.and(self.schedule_upload_tick()),
            Ok(send) => send,
            Err(_) => self.fail_upload(NOT_SENT),
        }
    }

    pub(crate) fn on_upload_ack(&mut self, upload: &str, received: u32) -> Cmd {
        let Some(out) = self.uploads.outgoing.as_mut() else {
            return Command::done();
        };
        if out.upload_id() != upload || received < out.acked || received > out.sent {
            return Command::done();
        }
        out.acked = received;
        if out.sent < out.size() {
            self.schedule_upload_tick()
        } else {
            Command::done()
        }
    }

    pub(crate) fn on_upload_result(
        &mut self,
        upload: &str,
        ok: bool,
        error: Option<String>,
    ) -> Cmd {
        let Some(out) = self.uploads.outgoing.as_mut() else {
            return Command::done();
        };
        if out.upload_id() != upload {
            return Command::done();
        }
        if !ok || !out.started || out.sent != out.size() {
            let message = error.unwrap_or_else(|| "The desktop refused the attachment.".into());
            return self.fail_upload(&message);
        }
        out.done_bytes += u64::from(out.size());
        out.index += 1;
        out.started = false;
        out.sent = 0;
        out.acked = 0;
        if out.index < out.drafts.len() {
            return self.schedule_upload_tick();
        }
        self.finish_upload()
    }

    fn finish_upload(&mut self) -> Cmd {
        let Some(out) = self.uploads.outgoing.take() else {
            return Command::done();
        };
        self.uploads.generation += 1;
        let ids: Vec<String> = (0..out.drafts.len())
            .map(|index| format!("{}-{index}", out.command))
            .collect();
        let outcome = match &out.target {
            Target::Thread { thread, action } => {
                // A failed message keeps them for Retry and Edit.
                self.attached
                    .entry(out.command.clone())
                    .or_insert_with(|| out.drafts.clone());
                self.dispatch_command(
                    &out.command,
                    thread.clone(),
                    thread.clone(),
                    None,
                    with_attachments(action.clone(), ids),
                    false,
                )
            }
            Target::Start { message } => {
                let mut message = (**message).clone();
                if let Message::StartThread { attachments, .. } = &mut message {
                    *attachments = ids;
                }
                if let Some(starting) = self.starting.as_mut() {
                    starting.message = message.clone();
                }
                self.transmit(&message)
            }
            Target::Waiting { message } => {
                let message = message.clone();
                let send = self.transmit_waiting(&message, ids);
                return send.and(self.pump_images());
            }
        };
        match outcome {
            Ok(send) => send.and(self.pump_images()),
            // The message is kept as failed, with its attachments.
            Err(pi_remote_protocol::FrameError::TooLarge)
                if matches!(out.target, Target::Thread { .. }) =>
            {
                self.pump_images()
            }
            Err(error) => {
                self.uploads.outgoing = Some(out);
                let message = if error == pi_remote_protocol::FrameError::TooLarge {
                    "Too long to send.".to_owned()
                } else {
                    NOT_SENT.to_owned()
                };
                self.fail_upload(&message)
            }
        }
    }

    /// Ends a running send without a message: the attachments return to the composer when its thread is open.
    pub(crate) fn abort_upload(&mut self, message: &str) {
        let Some(out) = self.uploads.outgoing.take() else {
            return;
        };
        self.uploads.generation += 1;
        match out.target {
            Target::Thread { thread, .. } => {
                if self.mirror.open() == Some(thread.as_str()) {
                    self.composer.set_error(&thread, message);
                    let mut drafts = out.drafts;
                    drafts.append(&mut self.uploads.drafts);
                    self.uploads.drafts = drafts;
                }
            }
            Target::Waiting { message: waiting } => {
                self.fail_waiting_message(&waiting.id, message);
            }
            Target::Start { .. } => {
                self.start_error = Some(message.to_owned());
                self.starting = None;
                let mut drafts = out.drafts;
                drafts.append(&mut self.uploads.new_thread_drafts);
                self.uploads.new_thread_drafts = drafts;
            }
        }
    }

    /// Ends the running upload with the session. A message the desktop can tell apart by its id
    /// waits and uploads again.
    pub(crate) fn end_upload_session(&mut self) {
        let Some(out) = self.uploads.outgoing.as_ref() else {
            return;
        };
        let again = match &out.target {
            Target::Waiting { .. } => true,
            Target::Thread { .. } => self.attached.contains_key(&out.command),
            Target::Start { .. } => false,
        };
        if !again {
            self.abort_upload(NOT_SENT);
            return;
        }
        let Some(out) = self.uploads.outgoing.take() else {
            return;
        };
        self.uploads.generation += 1;
        if let Target::Thread { thread, action } = out.target {
            self.add_waiting(&out.command, &thread, action, out.drafts);
        }
    }

    fn fail_upload(&mut self, message: &str) -> Cmd {
        self.abort_upload(message);
        self.pump_images()
    }
}
