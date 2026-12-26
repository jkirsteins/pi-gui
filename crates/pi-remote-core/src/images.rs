//! Loading the images and diagrams the shell shows: one at a time, page by page.

use crate::app::{Cmd, Model};
use crate::diagram;
use crate::effects::ImageOperation;
use crate::view::{BlockView, ImageStateView, ImageStatusView};
use crux_core::Command;
use pi_remote_protocol::{IMAGES_SINCE_VERSION, ImagePage, ImageSource, MAX_IMAGE_BYTES, Message};
use std::collections::{BTreeMap, VecDeque};

const ICON_PREFIX: &str = "icon:";

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) enum ImageState {
    Loading,
    Ready,
    Failed(String),
}

/// The image being fetched now.
pub(crate) struct Transfer {
    key: String,
    /// The open thread for attachment and file keys, empty for icon keys.
    thread: String,
    source: ImageSource,
    attempt: u32,
    total: Option<u32>,
    bytes: Vec<u8>,
}

#[derive(Default)]
pub(crate) struct Images {
    states: BTreeMap<String, ImageState>,
    queue: VecDeque<String>,
    current: Option<Transfer>,
    attempts: u32,
}

impl Images {
    pub fn view(&self) -> Vec<ImageStatusView> {
        self.status(|key| !key.starts_with(ICON_PREFIX))
    }

    pub fn icons(&self) -> Vec<ImageStatusView> {
        self.status(|key| key.starts_with(ICON_PREFIX))
    }

    fn status(&self, keep: impl Fn(&str) -> bool) -> Vec<ImageStatusView> {
        self.states
            .iter()
            .filter(|(key, _)| keep(key))
            .map(|(key, state)| ImageStatusView {
                key: key.clone(),
                state: match state {
                    ImageState::Loading => ImageStateView::Loading,
                    ImageState::Ready => ImageStateView::Ready,
                    ImageState::Failed(message) => ImageStateView::Failed {
                        message: message.clone(),
                    },
                },
            })
            .collect()
    }
}

impl Model {
    pub(crate) fn session_version(&self) -> Option<u16> {
        if self.demo.is_some() {
            return Some(2);
        }
        self.session
            .as_ref()
            .map(pi_remote_protocol::Session::version)
    }

    /// The source a key names in the open thread, or a project's icon.
    fn image_source(&self, key: &str) -> Option<ImageSource> {
        if let Some(rest) = key.strip_prefix(ICON_PREFIX) {
            let (project, icon) = rest.rsplit_once(':')?;
            let current = self.mirror.projects.iter().find(|p| p.id == project)?;
            return (self.icon_key(current).as_deref() == Some(key)).then(|| {
                ImageSource::ProjectIcon {
                    project: project.to_owned(),
                    icon: icon.to_owned(),
                }
            });
        }
        if let Some(path) = key.strip_prefix("file:") {
            return Some(ImageSource::File {
                path: path.to_owned(),
            });
        }
        let rest = key.strip_prefix("att:")?;
        let mut parts = rest.rsplitn(3, ':');
        let index = parts.next()?.parse().ok()?;
        let entry = parts.next()?.parse().ok()?;
        let thread = parts.next()?;
        (self.mirror.open.as_deref() == Some(thread))
            .then_some(ImageSource::Attachment { entry, index })
    }

    fn next_attempt(&mut self) -> u32 {
        self.images.attempts = self.images.attempts.wrapping_add(1);
        self.images.attempts
    }

    fn images_unsupported(&self) -> bool {
        self.session_version()
            .is_some_and(|version| version < IMAGES_SINCE_VERSION)
    }

    fn fail_all_images(&mut self) {
        let keys: Vec<String> = self
            .images
            .current
            .take()
            .map(|current| current.key)
            .into_iter()
            .chain(self.images.queue.drain(..))
            .collect();
        for key in keys {
            self.images
                .states
                .insert(key, ImageState::Failed(String::new()));
        }
    }

    pub(crate) fn load_image(&mut self, key: &str) -> Cmd {
        if key.starts_with("mermaid:") {
            return self.load_diagram(key);
        }
        if matches!(
            self.images.states.get(key),
            Some(ImageState::Loading | ImageState::Failed(_))
        ) {
            return Command::done();
        }
        if self
            .session_version()
            .is_some_and(|version| version < IMAGES_SINCE_VERSION)
        {
            self.images
                .states
                .insert(key.to_owned(), ImageState::Failed(String::new()));
            return Command::done();
        }
        self.images
            .states
            .insert(key.to_owned(), ImageState::Loading);
        self.images.queue.push_back(key.to_owned());
        self.pump_images()
    }

    /// Starts the next queued image when none is in flight.
    pub(crate) fn pump_images(&mut self) -> Cmd {
        if self.images_unsupported() {
            self.fail_all_images();
            return Command::done();
        }
        if self.images.current.is_some() || self.stale() {
            return Command::done();
        }
        while let Some(key) = self.images.queue.pop_front() {
            let Some(source) = self.image_source(&key) else {
                self.images
                    .states
                    .insert(key, ImageState::Failed(String::new()));
                continue;
            };
            let attempt = self.next_attempt();
            let thread = if key.starts_with(ICON_PREFIX) {
                String::new()
            } else {
                self.mirror.open.clone().unwrap_or_default()
            };
            self.images.current = Some(Transfer {
                key,
                thread,
                source,
                attempt,
                total: None,
                bytes: Vec::new(),
            });
            return self.request_image(0);
        }
        Command::done()
    }

    /// After a send with attachments: asks for the image that waited, or starts the next one.
    pub(crate) fn resume_images(&mut self) -> Cmd {
        match self
            .images
            .current
            .as_ref()
            .map(|current| current.bytes.len())
        {
            Some(held) => self.request_image(u32::try_from(held).unwrap_or(0)),
            None => self.pump_images(),
        }
    }

    fn request_image(&mut self, offset: u32) -> Cmd {
        let Some(current) = self.images.current.as_ref() else {
            return Command::done();
        };
        if self.uploads.running() {
            return Command::done();
        }
        let thread = current.thread.clone();
        let image = current.source.clone();
        let attempt = current.attempt;
        self.transmit(Message::ImageRequest {
            thread,
            image,
            offset,
            attempt,
        })
        .unwrap_or_else(|_| Command::done())
    }

    fn end_transfer(&mut self, state: ImageState, bytes: Option<Vec<u8>>) -> Cmd {
        let Some(current) = self.images.current.take() else {
            return Command::done();
        };
        self.images.states.insert(current.key.clone(), state);
        let next = self.pump_images();
        match bytes {
            Some(bytes) => Command::notify_shell(ImageOperation {
                key: current.key,
                bytes,
            })
            .into(),
            None => Command::done(),
        }
        .and(next)
    }

    pub(crate) fn on_image_page(&mut self, page: &ImagePage) -> Cmd {
        let Some(current) = self.images.current.as_mut() else {
            return Command::done();
        };
        if current.thread != page.thread
            || current.source != page.image
            || page.attempt != current.attempt
            || page.offset as usize != current.bytes.len()
        {
            return Command::done();
        }
        let data = data_encoding::BASE64.decode(page.data.as_bytes());
        let total = page.total;
        let bad = total > MAX_IMAGE_BYTES
            || current.total.is_some_and(|first| first != total)
            || match &data {
                Err(_) => true,
                Ok(data) => {
                    current.bytes.len() + data.len() > total as usize
                        || (data.is_empty() && current.bytes.len() < total as usize)
                }
            };
        let data = match data {
            Ok(data) if !bad => data,
            _ => return self.end_transfer(ImageState::Failed(String::new()), None),
        };
        current.total = Some(total);
        current.bytes.extend_from_slice(&data);
        if current.bytes.len() == total as usize {
            let bytes = std::mem::take(&mut current.bytes);
            return self.end_transfer(ImageState::Ready, Some(bytes));
        }
        #[allow(
            clippy::cast_possible_truncation,
            reason = "the held bytes are below the 4 MiB limit"
        )]
        let next = current.bytes.len() as u32;
        self.request_image(next)
    }

    pub(crate) fn on_image_missing(
        &mut self,
        thread: &str,
        image: &ImageSource,
        offset: u32,
        attempt: u32,
    ) -> Cmd {
        let is_current = self.images.current.as_ref().is_some_and(|current| {
            current.thread == thread
                && current.source == *image
                && attempt == current.attempt
                && offset as usize == current.bytes.len()
        });
        if !is_current {
            return Command::done();
        }
        self.end_transfer(ImageState::Failed(String::new()), None)
    }

    /// After a snapshot the image in flight starts again; otherwise the next one starts.
    pub(crate) fn restart_image(&mut self) -> Cmd {
        if self.images_unsupported() {
            self.fail_all_images();
            return Command::done();
        }
        let unchanged = self
            .images
            .current
            .as_ref()
            .map(|current| self.image_source(&current.key).as_ref() == Some(&current.source));
        match self.images.current.as_mut() {
            Some(_) if unchanged != Some(true) => {
                self.end_transfer(ImageState::Failed(String::new()), None)
            }
            Some(_) => {
                let attempt = self.next_attempt();
                if let Some(current) = self.images.current.as_mut() {
                    current.total = None;
                    current.bytes.clear();
                    current.attempt = attempt;
                }
                self.request_image(0)
            }
            None => self.pump_images(),
        }
    }

    /// Drops the thread's images; project icons and an icon in flight stay.
    pub(crate) fn forget_images(&mut self) {
        let old = std::mem::take(&mut self.images);
        let current = old
            .current
            .filter(|transfer| transfer.key.starts_with(ICON_PREFIX));
        self.images = Images {
            attempts: old.attempts,
            states: old
                .states
                .into_iter()
                .filter(|(key, _)| key.starts_with(ICON_PREFIX))
                .collect(),
            queue: old
                .queue
                .into_iter()
                .filter(|key| key.starts_with(ICON_PREFIX))
                .collect(),
            current,
        };
    }

    fn diagram_source(&self, key: &str) -> Option<String> {
        let sections = self
            .mirror
            .sections
            .values()
            .filter_map(|s| s.blocks.as_ref());
        self.mirror
            .replies
            .values()
            .map(|r| &r.blocks)
            .chain(sections)
            .chain(self.mirror.intent_blocks.iter().map(|(_, blocks)| blocks))
            .chain(
                self.mirror
                    .approval_blocks
                    .iter()
                    .map(|(_, _, blocks)| blocks),
            )
            .flatten()
            .find_map(|block| match block {
                BlockView::Diagram { key: k, source } if k == key => Some(source.clone()),
                _ => None,
            })
    }

    fn draw_diagram(&mut self, key: &str, source: &str) -> Cmd {
        match diagram::render_png(source, self.dark) {
            Ok(bytes) => {
                self.images.states.insert(key.to_owned(), ImageState::Ready);
                Command::notify_shell(ImageOperation {
                    key: key.to_owned(),
                    bytes,
                })
                .into()
            }
            Err(message) => {
                self.images
                    .states
                    .insert(key.to_owned(), ImageState::Failed(message));
                Command::done()
            }
        }
    }

    fn load_diagram(&mut self, key: &str) -> Cmd {
        if matches!(self.images.states.get(key), Some(ImageState::Failed(_))) {
            return Command::done();
        }
        let Some(source) = self.diagram_source(key) else {
            return Command::done();
        };
        self.draw_diagram(key, &source)
    }

    pub(crate) fn set_appearance(&mut self, dark: bool) -> Cmd {
        if self.dark == dark {
            return Command::done();
        }
        self.dark = dark;
        let ready: Vec<String> = self
            .images
            .states
            .iter()
            .filter(|(key, state)| key.starts_with("mermaid:") && **state == ImageState::Ready)
            .map(|(key, _)| key.clone())
            .collect();
        let draws: Vec<Cmd> = ready
            .into_iter()
            .filter_map(|key| {
                let source = self.diagram_source(&key)?;
                Some(self.draw_diagram(&key, &source))
            })
            .collect();
        Command::all(draws)
    }
}
