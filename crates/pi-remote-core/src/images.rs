//! Loading the images and diagrams the shell shows: page by page, one image at a time plus one
//! large image the user asked for.

use crate::app::{Cmd, Model};
use crate::diagram;
use crate::effects::ImageOperation;
use crate::view::{BlockView, ImageStateView, ImageStatusView};
use crux_core::Command;
use pi_remote_protocol::{
    IMAGES_SINCE_VERSION, ImagePage, ImageSource, LARGE_IMAGES_SINCE_VERSION, MAX_IMAGE_BYTES,
    Message,
};
use std::collections::{BTreeMap, VecDeque};

const ICON_PREFIX: &str = "icon:";

/// The most requests of one image that wait for their page at once.
const WINDOW: u32 = 6;

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) enum ImageState {
    Loading,
    /// The desktop told the size and waits to be asked for the pages.
    Held(u32),
    Ready,
    Failed(String),
}

/// The two places for an image in flight.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Slot {
    Normal,
    /// An image the user asked for after it was held; it lets the others pass.
    Large,
}

const SLOTS: [Slot; 2] = [Slot::Normal, Slot::Large];

/// An image being fetched now.
pub(crate) struct Transfer {
    key: String,
    /// The open thread for attachment and file keys, empty for icon keys.
    thread: String,
    source: ImageSource,
    attempt: u32,
    total: Option<u32>,
    /// The bytes the shell has.
    received: u32,
    /// The length of this attempt's pages, known from its first page.
    page: Option<u32>,
    /// The offset of the next request.
    asked: u32,
    unanswered: u32,
}

#[derive(Default)]
pub(crate) struct Images {
    states: BTreeMap<String, ImageState>,
    queue: VecDeque<String>,
    large_queue: VecDeque<String>,
    current: Option<Transfer>,
    large: Option<Transfer>,
    attempts: u32,
}

impl Images {
    pub fn view(&self) -> Vec<ImageStatusView> {
        self.status(|key| !key.starts_with(ICON_PREFIX))
    }

    pub fn failed(&self, key: &str) -> bool {
        matches!(self.states.get(key), Some(ImageState::Failed(_)))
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
                    ImageState::Held(bytes) => ImageStateView::Held { bytes: *bytes },
                    ImageState::Ready => ImageStateView::Ready,
                    ImageState::Failed(message) => ImageStateView::Failed {
                        message: message.clone(),
                    },
                },
            })
            .collect()
    }

    fn slot(&mut self, slot: Slot) -> &mut Option<Transfer> {
        match slot {
            Slot::Normal => &mut self.current,
            Slot::Large => &mut self.large,
        }
    }

    /// The place of the image in flight that an answer of the desktop belongs to.
    fn slot_of(&self, thread: &str, image: &ImageSource, attempt: u32) -> Option<Slot> {
        SLOTS.into_iter().find(|slot| {
            let transfer = match slot {
                Slot::Normal => &self.current,
                Slot::Large => &self.large,
            };
            transfer.as_ref().is_some_and(|transfer| {
                transfer.thread == thread
                    && transfer.source == *image
                    && transfer.attempt == attempt
            })
        })
    }
}

impl Model {
    pub(crate) fn session_version(&self) -> Option<u16> {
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
        (self.mirror.open() == Some(thread)).then_some(ImageSource::Attachment { entry, index })
    }

    fn next_attempt(&mut self) -> u32 {
        self.images.attempts = self.images.attempts.wrapping_add(1);
        self.images.attempts
    }

    fn images_unsupported(&self) -> bool {
        self.session_version()
            .is_some_and(|version| version < IMAGES_SINCE_VERSION)
    }

    /// Whether the desktop holds large images and takes several requests of one image.
    fn pages_in_windows(&self) -> bool {
        self.session_version()
            .is_some_and(|version| version >= LARGE_IMAGES_SINCE_VERSION)
    }

    fn fail_all_images(&mut self) {
        let images = &mut self.images;
        let keys: Vec<String> = [images.current.take(), images.large.take()]
            .into_iter()
            .flatten()
            .map(|transfer| transfer.key)
            .chain(images.queue.drain(..))
            .chain(images.large_queue.drain(..))
            .collect();
        for key in keys {
            self.fail_image(key);
        }
    }

    fn fail_image(&mut self, key: String) {
        self.images
            .states
            .insert(key, ImageState::Failed(String::new()));
    }

    pub(crate) fn load_image(&mut self, key: &str) -> Cmd {
        if key.starts_with("mermaid:") {
            return self.load_diagram(key);
        }
        if matches!(
            self.images.states.get(key),
            Some(ImageState::Loading | ImageState::Held(_) | ImageState::Failed(_))
        ) {
            return Command::done();
        }
        if self.images_unsupported() {
            self.fail_image(key.to_owned());
            return Command::done();
        }
        self.images
            .states
            .insert(key.to_owned(), ImageState::Loading);
        self.images.queue.push_back(key.to_owned());
        self.pump_images()
    }

    /// Asks for these images, in this order, before the ones already waiting; held and failed ones stay.
    pub(crate) fn load_images_first(&mut self, keys: &[String]) -> Cmd {
        for key in keys.iter().rev() {
            match self.images.states.get(key) {
                None => {
                    self.images.states.insert(key.clone(), ImageState::Loading);
                }
                Some(ImageState::Loading) => {
                    let Some(at) = self.images.queue.iter().position(|k| k == key) else {
                        continue;
                    };
                    self.images.queue.remove(at);
                }
                _ => continue,
            }
            self.images.queue.push_front(key.clone());
        }
        self.pump_images()
    }

    pub(crate) fn load_large_image(&mut self, key: &str) -> Cmd {
        if !matches!(self.images.states.get(key), Some(ImageState::Held(_))) {
            return Command::done();
        }
        self.images
            .states
            .insert(key.to_owned(), ImageState::Loading);
        self.images.large_queue.push_back(key.to_owned());
        self.pump_images()
    }

    /// The shell cannot show the bytes it got.
    pub(crate) fn image_broken(&mut self, key: &str) {
        self.fail_image(key.to_owned());
    }

    fn start_transfer(&mut self, slot: Slot) {
        if self.images.slot(slot).is_some() {
            return;
        }
        loop {
            let queue = match slot {
                Slot::Normal => &mut self.images.queue,
                Slot::Large => &mut self.images.large_queue,
            };
            let Some(key) = queue.pop_front() else {
                return;
            };
            let Some(source) = self.image_source(&key) else {
                self.fail_image(key);
                continue;
            };
            let attempt = self.next_attempt();
            let thread = if key.starts_with(ICON_PREFIX) {
                String::new()
            } else {
                self.mirror.open().map(str::to_owned).unwrap_or_default()
            };
            *self.images.slot(slot) = Some(Transfer {
                key,
                thread,
                source,
                attempt,
                total: None,
                received: 0,
                page: None,
                asked: 0,
                unanswered: 0,
            });
            return;
        }
    }

    /// Starts the next queued images and sends the requests that may go out now.
    pub(crate) fn pump_images(&mut self) -> Cmd {
        if self.images_unsupported() {
            self.fail_all_images();
            return Command::done();
        }
        if self.stale() {
            return Command::done();
        }
        let requests: Vec<Cmd> = SLOTS
            .into_iter()
            .map(|slot| {
                self.start_transfer(slot);
                self.request_pages(slot)
            })
            .collect();
        Command::all(requests)
    }

    /// The first request of an attempt goes alone, since its page tells the length of the others.
    fn request_pages(&mut self, slot: Slot) -> Cmd {
        if self.uploads.running()
            || (slot == Slot::Large
                && (self.images.current.is_some() || !self.images.queue.is_empty()))
        {
            return Command::done();
        }
        let window = if self.pages_in_windows() { WINDOW } else { 1 };
        let mut offsets = Vec::new();
        let Some(transfer) = self.images.slot(slot).as_mut() else {
            return Command::done();
        };
        match (transfer.page, transfer.total) {
            (Some(page), Some(total)) => {
                while transfer.unanswered < window && transfer.asked < total {
                    offsets.push(transfer.asked);
                    transfer.asked = transfer.asked.saturating_add(page).min(total);
                    transfer.unanswered += 1;
                }
            }
            _ if transfer.unanswered == 0 => {
                offsets.push(transfer.received);
                transfer.unanswered = 1;
            }
            _ => {}
        }
        let (thread, image, attempt) = (
            transfer.thread.clone(),
            transfer.source.clone(),
            transfer.attempt,
        );
        let sent: Vec<Cmd> = offsets
            .into_iter()
            .map(|offset| {
                self.transmit(&Message::ImageRequest {
                    thread: thread.clone(),
                    image: image.clone(),
                    offset,
                    attempt,
                    large: slot == Slot::Large,
                })
                .unwrap_or_else(|_| Command::done())
            })
            .collect();
        Command::all(sent)
    }

    fn end_transfer(&mut self, slot: Slot, state: ImageState) -> Cmd {
        let Some(transfer) = self.images.slot(slot).take() else {
            return Command::done();
        };
        self.images.states.insert(transfer.key, state);
        self.pump_images()
    }

    /// Starts an attempt that asks from the bytes the shell has, or from the start.
    fn retry_transfer(&mut self, slot: Slot, from_start: bool) {
        let attempt = self.next_attempt();
        let Some(transfer) = self.images.slot(slot).as_mut() else {
            return;
        };
        if from_start {
            transfer.total = None;
            transfer.received = 0;
        }
        transfer.attempt = attempt;
        transfer.page = None;
        transfer.asked = 0;
        transfer.unanswered = 0;
    }

    pub(crate) fn on_image_page(&mut self, page: &ImagePage) -> Cmd {
        let Some(slot) = self.images.slot_of(&page.thread, &page.image, page.attempt) else {
            return Command::done();
        };
        let windows = self.pages_in_windows();
        let Some(transfer) = self.images.slot(slot).as_mut() else {
            return Command::done();
        };
        if page.offset != transfer.received {
            return Command::done();
        }
        let total = page.total;
        if transfer.page.is_none() && transfer.total.is_some_and(|first| first != total) {
            self.retry_transfer(slot, true);
            return self.request_pages(slot);
        }
        let Ok(data) = data_encoding::BASE64.decode(page.data.as_bytes()) else {
            return self.end_transfer(slot, ImageState::Failed(String::new()));
        };
        let large = total > MAX_IMAGE_BYTES;
        if windows && slot == Slot::Normal && large && data.is_empty() && transfer.received == 0 {
            return self.end_transfer(slot, ImageState::Held(total));
        }
        let length = u32::try_from(data.len()).unwrap_or(u32::MAX);
        let end = transfer.received.checked_add(length);
        let bad = (large && !windows)
            || transfer.total.is_some_and(|first| first != total)
            || end.is_none_or(|end| {
                end > total
                    || (end < total
                        && (length == 0
                            || (windows && transfer.page.is_some_and(|page| page != length))))
            });
        let Some(end) = end.filter(|_| !bad) else {
            return self.end_transfer(slot, ImageState::Failed(String::new()));
        };
        if transfer.page.is_none() {
            transfer.page = Some(length);
            transfer.asked = end;
        }
        transfer.total = Some(total);
        transfer.received = end;
        transfer.unanswered = transfer.unanswered.saturating_sub(1);
        let piece = Command::notify_shell(ImageOperation {
            key: transfer.key.clone(),
            offset: page.offset,
            total,
            bytes: data,
        })
        .into();
        let next = if end == total {
            self.end_transfer(slot, ImageState::Ready)
        } else {
            self.request_pages(slot)
        };
        Command::and(piece, next)
    }

    pub(crate) fn on_image_missing(
        &mut self,
        thread: &str,
        image: &ImageSource,
        offset: u32,
        attempt: u32,
    ) -> Cmd {
        let Some(slot) = self.images.slot_of(thread, image, attempt) else {
            return Command::done();
        };
        let Some(transfer) = self.images.slot(slot).as_ref() else {
            return Command::done();
        };
        if transfer.received != offset {
            return Command::done();
        }
        // The first request of a resumed attempt: the file may have become shorter.
        if transfer.page.is_none() && transfer.received > 0 {
            self.retry_transfer(slot, true);
            return self.request_pages(slot);
        }
        self.end_transfer(slot, ImageState::Failed(String::new()))
    }

    /// After a snapshot the images in flight are asked for again, from the bytes the shell has
    /// when the desktop can; otherwise the next ones start.
    pub(crate) fn restart_image(&mut self) -> Cmd {
        if self.images_unsupported() {
            self.fail_all_images();
            return Command::done();
        }
        let from_start = !self.pages_in_windows();
        for slot in SLOTS {
            let Some((key, source)) = self
                .images
                .slot(slot)
                .as_ref()
                .map(|transfer| (transfer.key.clone(), transfer.source.clone()))
            else {
                continue;
            };
            if self.image_source(&key).as_ref() == Some(&source) {
                self.retry_transfer(slot, from_start);
            } else {
                *self.images.slot(slot) = None;
                self.fail_image(key);
            }
        }
        self.pump_images()
    }

    /// Drops the thread's images; project icons and an icon in flight stay.
    pub(crate) fn forget_images(&mut self) {
        self.viewer = None;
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
            ..Images::default()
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
                Command::notify_shell(ImageOperation::whole(key.to_owned(), bytes)).into()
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
