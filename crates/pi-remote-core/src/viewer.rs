//! The full-screen image viewer: the thread's images, the place in them, and what to load next.

use crate::app::{Cmd, Model};
use crate::view::{BlockView, ViewerImageView, ViewerView};
use crux_core::Command;
use pi_client_core::image_paths::decoded_path;
use pi_remote_protocol::{EntryKind, TranscriptEntry};
use std::collections::HashSet;

pub(crate) struct Viewer {
    /// The id of the image that shows.
    current: String,
    /// The direction of the last swipe.
    forward: bool,
    /// The question sections asked for, each once while the viewer is open.
    asked: HashSet<(String, u32)>,
}

struct Image {
    entry: u32,
    key: String,
    name: String,
}

impl Image {
    fn id(&self) -> String {
        format!("{}:{}", self.entry, self.key)
    }
}

/// The last part of the path a key or a name stands for.
fn file_name(source: &str) -> String {
    let path = decoded_path(source);
    let drive = path.as_bytes().get(1) == Some(&b':');
    path.rsplit(|c| c == '/' || (drive && c == '\\'))
        .next()
        .unwrap_or_default()
        .to_owned()
}

impl Model {
    fn block_images(entry: u32, blocks: &[BlockView], into: &mut Vec<Image>) {
        for block in blocks {
            let BlockView::Image { key, .. } = block else {
                continue;
            };
            into.push(Image {
                entry,
                key: key.clone(),
                name: file_name(key.strip_prefix("file:").unwrap_or(key)),
            });
        }
    }

    fn entry_images(&self, entry: &TranscriptEntry) -> Vec<Image> {
        let mut images = Vec::new();
        match entry.kind {
            EntryKind::User | EntryKind::Assistant => {
                if entry.kind == EntryKind::User {
                    let thread = self.mirror.open().unwrap_or_default();
                    images.extend(entry.images.iter().enumerate().map(|(n, name)| Image {
                        entry: entry.index,
                        key: format!("att:{thread}:{}:{n}", entry.index),
                        name: name.clone(),
                    }));
                }
                if let Some(reply) = self.mirror.replies.get(&entry.index) {
                    Self::block_images(entry.index, &reply.blocks, &mut images);
                }
            }
            EntryKind::Question => {
                let Some(question) = &entry.question else {
                    return images;
                };
                for section in 0..question.sections.len() {
                    let section = u32::try_from(section).unwrap_or(u32::MAX);
                    let blocks = self
                        .mirror
                        .sections
                        .get(&(question.id.clone(), section))
                        .and_then(|s| s.blocks.as_deref());
                    Self::block_images(entry.index, blocks.unwrap_or_default(), &mut images);
                }
            }
            _ => {}
        }
        let mut seen = HashSet::new();
        images.retain(|image| seen.insert(image.key.clone()));
        images
    }

    /// Every image of the loaded transcript in order, failed ones included.
    fn all_images(&self) -> Vec<Image> {
        self.mirror
            .entries()
            .flat_map(|entry| self.entry_images(entry))
            .collect()
    }

    /// The images the viewer lists.
    fn viewer_images(&self) -> Vec<Image> {
        let mut images = self.all_images();
        images.retain(|image| !self.images.failed(&image.key));
        images
    }

    pub(crate) fn open_image(&mut self, entry: u32, key: &str) {
        let id = format!("{entry}:{key}");
        if self.viewer_images().iter().any(|image| image.id() == id) {
            self.viewer = Some(Viewer {
                current: id,
                forward: true,
                asked: HashSet::new(),
            });
        }
    }

    pub(crate) fn show_image(&mut self, id: String) {
        let images = self.viewer_images();
        let Some(viewer) = self.viewer.as_mut() else {
            return;
        };
        let place = |id: &str| images.iter().position(|image| image.id() == id);
        if let Some(new) = place(&id) {
            viewer.forward = place(&viewer.current).is_none_or(|old| new > old);
            viewer.current = id;
        }
    }

    /// The image to show: the current one, or when it is gone or failed, the nearest that is not.
    fn resolve_place(&self, current: &str, forward: bool) -> Option<String> {
        let all = self.all_images();
        let shows = |image: &&Image| !self.images.failed(&image.key);
        let Some(at) = all.iter().position(|image| image.id() == current) else {
            let entry: u32 = current.split(':').next()?.parse().ok()?;
            return all
                .iter()
                .filter(shows)
                .find(|image| image.entry >= entry)
                .or_else(|| all.iter().rev().find(shows))
                .map(Image::id);
        };
        let after = all[at..].iter().find(shows);
        let before = all[..=at].iter().rev().find(shows);
        if forward {
            after.or(before)
        } else {
            before.or(after)
        }
        .map(Image::id)
    }

    fn missing_section(&self, place: u32, asked: &HashSet<(String, u32)>) -> Option<(String, u32)> {
        if self.mirror.sections.values().any(|s| s.in_flight) {
            return None;
        }
        self.mirror
            .entries()
            .filter_map(|entry| Some((entry.index, entry.question.as_ref()?)))
            .flat_map(|(index, question)| {
                (0..question.sections.len()).map(move |section| {
                    let section = u32::try_from(section).unwrap_or(u32::MAX);
                    (index, (question.id.clone(), section))
                })
            })
            .filter(|(_, key)| !self.mirror.sections.contains_key(key) && !asked.contains(key))
            .min_by_key(|(index, _)| index.abs_diff(place))
            .map(|(_, key)| key)
    }

    /// Keeps the viewer's place and asks for what it needs next.
    pub(crate) fn refresh_viewer(&mut self) -> Cmd {
        let Some(viewer) = self.viewer.as_ref() else {
            return Command::done();
        };
        let Some(current) = self.resolve_place(&viewer.current, viewer.forward) else {
            self.viewer = None;
            return Command::done();
        };
        let images = self.viewer_images();
        let Some(at) = images.iter().position(|image| image.id() == current) else {
            return Command::done();
        };
        let near: Vec<String> = [Some(at), at.checked_add(1), at.checked_sub(1)]
            .into_iter()
            .filter_map(|n| images.get(n?).map(|image| image.key.clone()))
            .collect();
        let entry = images[at].entry;
        let section = self.missing_section(entry, &viewer.asked);
        if let Some(viewer) = self.viewer.as_mut() {
            viewer.current = current;
        }
        let pictures = self.load_images_first(&near);
        let older = if at < 2 {
            self.load_older()
        } else {
            Command::done()
        };
        let text = match section {
            Some((question, section)) if !self.stale() => {
                if let Some(viewer) = self.viewer.as_mut() {
                    viewer.asked.insert((question.clone(), section));
                }
                self.load_section(&question, section)
            }
            _ => Command::done(),
        };
        Command::all([pictures, older, text])
    }

    pub(crate) fn viewer_view(&self) -> Option<ViewerView> {
        let viewer = self.viewer.as_ref()?;
        let images = self.viewer_images();
        let at = images
            .iter()
            .position(|image| image.id() == viewer.current)?;
        Some(ViewerView {
            current: viewer.current.clone(),
            loading_older: at < 2 && self.mirror.transcript.start() > 0,
            images: images
                .into_iter()
                .map(|image| ViewerImageView {
                    id: image.id(),
                    key: image.key,
                    name: image.name,
                })
                .collect(),
        })
    }
}
