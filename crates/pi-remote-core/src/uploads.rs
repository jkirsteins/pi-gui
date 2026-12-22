//! The composer's attachments and the paced upload that sends them.

use crate::app::{Cmd, Model};
use crate::connection::NOT_SENT;
use crate::effects::{AttachKind, Event, ImageOperation, TimerOperation};
use crate::view::{ComposerAttachmentView, UploadView};
use crux_core::Command;
use pi_remote_protocol::{
    MAX_UPLOAD_BYTES, Message, ThreadAction, UPLOAD_CHUNK_BYTES, UPLOADS_SINCE_VERSION, UploadKind,
};

const UPLOAD_TICK_MS: u32 = 50;
const UPLOAD_WINDOW_BYTES: u32 = 32 * UPLOAD_CHUNK_BYTES;

/// An attachment the user added and has not sent.
pub(crate) struct Draft {
    id: u32,
    kind: AttachKind,
    name: String,
    bytes: Vec<u8>,
}

/// A send that uploads its attachments before it sends the message.
pub(crate) struct Outgoing {
    thread: String,
    command: String,
    action: ThreadAction,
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
    drafts: Vec<Draft>,
    next_id: u32,
    outgoing: Option<Outgoing>,
    generation: u32,
}

impl Uploads {
    pub fn view(&self) -> Vec<ComposerAttachmentView> {
        self.drafts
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

    pub fn clear_drafts(&mut self) {
        self.drafts.clear();
    }

    pub fn sending_from(&self, thread: Option<&str>) -> bool {
        self.outgoing
            .as_ref()
            .is_some_and(|out| thread == Some(out.thread.as_str()))
    }

    /// Whether another send is running and this composer has attachments.
    pub fn blocks_other_thread(&self) -> bool {
        self.outgoing.is_some() && !self.drafts.is_empty()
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
        if self.mirror.open.as_deref() != Some(thread) || !self.can_attach() {
            return Command::done();
        }
        if bytes.len() > MAX_UPLOAD_BYTES as usize {
            self.composer_error = Some(format!("{name} is larger than 25 MB."));
            return Command::done();
        }
        self.uploads.next_id += 1;
        let id = self.uploads.next_id;
        self.composer_error = None;
        let image = (kind == AttachKind::Image).then(|| bytes.clone());
        self.uploads.drafts.push(Draft {
            id,
            kind,
            name,
            bytes,
        });
        match image {
            Some(bytes) => Command::notify_shell(ImageOperation {
                key: draft_key(id),
                bytes,
            })
            .into(),
            None => Command::done(),
        }
    }

    pub(crate) fn remove_attachment(&mut self, id: u32) -> Cmd {
        self.uploads.drafts.retain(|draft| draft.id != id);
        Command::done()
    }

    /// Starts uploading the drafts; the message follows the last upload.
    pub(crate) fn start_upload(&mut self, thread: String, action: ThreadAction) -> Cmd {
        let drafts = std::mem::take(&mut self.uploads.drafts);
        let total_bytes = drafts.iter().map(|draft| u64::from(size_of(draft))).sum();
        self.command_counter += 1;
        self.composer_error = None;
        self.uploads.outgoing = Some(Outgoing {
            thread,
            command: format!("c{}", self.command_counter),
            action,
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
                thread: Some(out.thread.clone()),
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
        match self.transmit(message) {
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
        let ids = (0..out.drafts.len())
            .map(|index| format!("{}-{index}", out.command))
            .collect();
        let outcome = self.dispatch_command(
            &out.command,
            out.thread.clone(),
            out.thread.clone(),
            None,
            with_attachments(out.action.clone(), ids),
        );
        match outcome {
            Ok(send) => send.and(self.resume_images()),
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
        if self.mirror.open.as_deref() == Some(out.thread.as_str()) {
            self.composer_error = Some(message.to_owned());
            let mut drafts = out.drafts;
            drafts.append(&mut self.uploads.drafts);
            self.uploads.drafts = drafts;
        }
    }

    fn fail_upload(&mut self, message: &str) -> Cmd {
        self.abort_upload(message);
        self.resume_images()
    }
}
