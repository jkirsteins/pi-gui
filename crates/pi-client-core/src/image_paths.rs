//! Which paths in a message's text name an image, the same in the desktop window and on the phone.

use std::collections::HashSet;

const EXTENSIONS: [&str; 5] = ["png", "jpg", "jpeg", "gif", "webp"];
const OPENERS: [char; 9] = ['"', '\'', '(', '[', '{', '<', '“', '‘', '«'];
const CLOSERS: [char; 14] = [
    '.', ',', ';', ':', '!', '?', '"', '\'', ')', ']', '}', '>', '”', '’',
];

/// Where in a markdown text a string stands.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PathText {
    /// Plain text.
    Text,
    /// Inline code, which may as a whole be a path with spaces.
    Code,
    /// The target of a link.
    Link,
}

/// Whether a markdown image source names a local file, as the desktop decides it.
#[must_use]
pub fn local_image(src: &str) -> bool {
    let bytes = src.as_bytes();
    let drive = bytes.len() >= 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && matches!(bytes[2], b'/' | b'\\');
    let rooted = bytes.first() == Some(&b'/') && !matches!(bytes.get(1), Some(b'/' | b'\\'));
    let file_url = src
        .get(..7)
        .is_some_and(|p| p.eq_ignore_ascii_case("file://"));
    rooted || drive || file_url
}

/// The source as the user reads it: percent-encoding undone, or the source when that fails.
#[must_use]
pub fn display_source(src: &str) -> String {
    let bytes = src.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while at < bytes.len() {
        if bytes[at] == b'%' {
            let hex = src
                .get(at + 1..at + 3)
                .and_then(|h| u8::from_str_radix(h, 16).ok());
            let Some(byte) = hex else {
                return src.to_owned();
            };
            out.push(byte);
            at += 3;
        } else {
            out.push(bytes[at]);
            at += 1;
        }
    }
    String::from_utf8(out).unwrap_or_else(|_| src.to_owned())
}

/// The decoded path a local source names; two sources with the same one are the same image.
#[must_use]
pub fn decoded_path(src: &str) -> String {
    let rest = file_url_rest(src);
    let url = rest.is_some();
    let path = rest.map_or(src, |rest| rest.strip_prefix("localhost").unwrap_or(rest));
    drive_form(display_source(path), url)
}

/// A Windows drive path in one form, with `/` between its parts. Only a `file://` URL puts a `/`
/// before the drive: a path written that way is a POSIX path.
fn drive_form(path: String, url: bool) -> String {
    let bare = match path.strip_prefix('/') {
        Some(rest) if url => rest,
        _ => &path,
    };
    match bare.as_bytes() {
        [letter, b':', b'/' | b'\\', ..] if letter.is_ascii_alphabetic() => bare.replace('\\', "/"),
        _ => path,
    }
}

fn file_url_rest(src: &str) -> Option<&str> {
    src.get(..7)
        .is_some_and(|p| p.eq_ignore_ascii_case("file://"))
        .then(|| &src[7..])
}

fn names_image(path: &str) -> bool {
    let other_host = file_url_rest(path)
        .is_some_and(|rest| !rest.starts_with('/') && !rest.starts_with("localhost/"));
    local_image(path)
        && !other_host
        && path.rsplit_once('.').is_some_and(|(_, extension)| {
            EXTENSIONS
                .iter()
                .any(|known| extension.eq_ignore_ascii_case(known))
        })
}

/// The paths of the words of `text`: each starts a word or follows a quote or an opening bracket.
fn in_words(text: &str) -> Vec<&str> {
    text.split_whitespace()
        .filter_map(|word| {
            let word = word.trim_end_matches(|c| c == '»' || CLOSERS.contains(&c));
            std::iter::once(0)
                .chain(
                    word.match_indices(OPENERS)
                        .map(|(at, opener)| at + opener.len()),
                )
                .map(|start| &word[start..])
                .find(|candidate| names_image(candidate))
        })
        .collect()
}

/// The image paths that `text` names, in order.
#[must_use]
pub fn image_paths(text: &str, kind: PathText) -> Vec<&str> {
    match kind {
        PathText::Text => in_words(text),
        PathText::Link => names_image(text).then_some(text).into_iter().collect(),
        PathText::Code => {
            let words = in_words(text);
            if words.len() < 2 && names_image(text) {
                vec![text]
            } else {
                words
            }
        }
    }
}

/// The images a text has for the paths it names: each path once, and none for an embedded image.
#[derive(Debug, Default)]
pub struct NamedImages {
    shown: HashSet<String>,
}

impl NamedImages {
    /// The text embeds this image, so naming its path adds nothing.
    pub fn embedded(&mut self, src: &str) {
        self.shown.insert(decoded_path(src));
    }

    /// The new images of one block, from its strings: those of its text first, then its link targets.
    pub fn block<'a>(&mut self, strings: &[(PathText, &'a str)]) -> Vec<&'a str> {
        let links = |link: bool| {
            strings
                .iter()
                .filter(move |(kind, _)| (*kind == PathText::Link) == link)
        };
        links(false)
            .chain(links(true))
            .flat_map(|(kind, text)| image_paths(text, *kind))
            .filter(|source| self.shown.insert(decoded_path(source)))
            .collect()
    }
}

/// What a markdown image draws.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ImageShow {
    /// The image.
    Image,
    /// Its alt text and source.
    Missing,
    /// Nothing: the text already names the path.
    Nothing,
}

/// What an image draws, from its source, whether it failed, and whether the text names it by path.
#[must_use]
pub fn image_show(src: &str, failed: bool, named: bool) -> ImageShow {
    match (local_image(src) && !failed, named) {
        (true, _) => ImageShow::Image,
        (false, true) => ImageShow::Nothing,
        (false, false) => ImageShow::Missing,
    }
}
