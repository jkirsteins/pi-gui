use crate::view::{AlignView, BlockView, CellView, RunView, SpanView, TokenView};
use pi_client_core::image_paths::{
    PathText, decoded_path, display_source, image_paths, local_image,
};
use pulldown_cmark::{Alignment, CodeBlockKind, Event, HeadingLevel, Options, Parser, Tag, TagEnd};
use std::cell::Cell;
use std::collections::{HashMap, HashSet};
use std::str::FromStr;
use std::sync::LazyLock;
use syntect::easy::HighlightLines;
use syntect::highlighting::{
    Color, ScopeSelectors, StyleModifier, Theme, ThemeItem, ThemeSettings,
};
use syntect::parsing::SyntaxSet;
use syntect::util::LinesWithEndings;
use unicase::UniCase;

thread_local! {
    static RENDERS: Cell<u64> = const { Cell::new(0) };
}

/// How many times this thread has called [`render`].
#[must_use]
pub fn render_count() -> u64 {
    RENDERS.with(Cell::get)
}

/// Parses markdown text into blocks. A streaming text is not highlighted.
#[must_use]
pub fn render(text: &str, streaming: bool) -> Vec<BlockView> {
    render_with(text, streaming, true, false)
}

/// Like [`render`], for the text of an entry or a question: an image path in it adds an image block.
#[must_use]
pub fn render_entry(text: &str, streaming: bool) -> Vec<BlockView> {
    render_with(text, streaming, true, true)
}

/// Parses the text of a backlog task: an image becomes text, and a mermaid fence becomes a code block.
#[must_use]
pub fn render_text(text: &str) -> Vec<BlockView> {
    render_with(text, false, false, false)
}

fn render_with(text: &str, streaming: bool, media: bool, named: bool) -> Vec<BlockView> {
    RENDERS.with(|c| c.set(c.get() + 1));
    let options = Options::ENABLE_TABLES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS
        | Options::ENABLE_FOOTNOTES;
    let mut builder = Builder::new(text, streaming, media);
    builder.paths = named.then(Paths::default);
    for (event, range) in Parser::new_ext(text, options).into_offset_iter() {
        builder.event(event, range);
    }
    builder.finish()
}

/// The image paths of a text that names them.
#[derive(Default)]
struct Paths {
    /// The link targets of the block that is being built.
    links: Vec<String>,
    /// The decoded paths that have their named block.
    named: HashSet<String>,
    /// The decoded paths of the images the text embeds.
    embedded: HashSet<String>,
}

struct ItemHead {
    depth: u8,
    marker: String,
    checked: Option<bool>,
}

#[derive(Default)]
struct TableState {
    alignments: Vec<AlignView>,
    head: Vec<CellView>,
    rows: Vec<Vec<CellView>>,
    row: Vec<CellView>,
    cell: Vec<SpanView>,
}

enum FrameKind {
    Item(ItemHead),
    Footnote(String),
}

/// An open list item or footnote: its text and the blocks nested in it.
struct Frame {
    kind: FrameKind,
    quote: u32,
    spans: Vec<SpanView>,
    after: Vec<BlockView>,
}

struct Builder<'a> {
    source: &'a str,
    streaming: bool,
    media: bool,
    blocks: Vec<BlockView>,
    spans: Vec<SpanView>,
    bold: u32,
    italic: u32,
    strike: u32,
    link: Option<String>,
    lists: Vec<Option<u64>>,
    frames: Vec<Frame>,
    quote: u32,
    heading: bool,
    footnote_numbers: HashMap<UniCase<String>, usize>,
    code: Option<(String, String)>,
    table: Option<TableState>,
    skip: Option<Skip>,
    paths: Option<Paths>,
}

enum Skip {
    Image {
        depth: usize,
        alt: String,
        source: String,
    },
    Html,
}

impl<'a> Builder<'a> {
    fn new(source: &'a str, streaming: bool, media: bool) -> Self {
        Self {
            source,
            streaming,
            media,
            blocks: Vec::new(),
            spans: Vec::new(),
            bold: 0,
            italic: 0,
            strike: 0,
            link: None,
            lists: Vec::new(),
            frames: Vec::new(),
            quote: 0,
            heading: false,
            footnote_numbers: HashMap::new(),
            code: None,
            table: None,
            skip: None,
            paths: None,
        }
    }

    fn finish(mut self) -> Vec<BlockView> {
        self.flush_loose();
        if let Some(paths) = &self.paths {
            self.blocks.retain(|block| {
                !matches!(block, BlockView::Image { key, named: true, .. }
                    if key
                        .strip_prefix("file:")
                        .is_some_and(|source| paths.embedded.contains(&decoded_path(source))))
            });
        }
        self.blocks
    }

    fn spans_mut(&mut self) -> &mut Vec<SpanView> {
        let owns = self.frame_owns_text();
        match (self.table.as_mut(), self.frames.last_mut()) {
            (Some(table), _) => &mut table.cell,
            (None, Some(frame)) if owns => &mut frame.spans,
            _ => &mut self.spans,
        }
    }

    fn frame_owns_text(&self) -> bool {
        !self.heading && self.frames.last().is_some_and(|f| f.quote == self.quote)
    }

    /// Emits a block, followed by the images its text names.
    fn emit(&mut self, block: BlockView) {
        let named = self.named_images(&block);
        self.put(block);
        for image in named {
            self.put(image);
        }
    }

    fn put(&mut self, block: BlockView) {
        match self.frames.last_mut() {
            Some(frame) => frame.after.push(block),
            None => self.blocks.push(block),
        }
    }

    fn named_images(&mut self, block: &BlockView) -> Vec<BlockView> {
        let Some(paths) = self.paths.as_mut() else {
            return Vec::new();
        };
        let spans: Vec<&SpanView> = match block {
            BlockView::Paragraph { spans }
            | BlockView::Quote { spans }
            | BlockView::Heading { spans, .. }
            | BlockView::ListItem { spans, .. }
            | BlockView::Footnote { spans, .. } => spans.iter().collect(),
            BlockView::Table { head, rows, .. } => head
                .iter()
                .chain(rows.iter().flatten())
                .flat_map(|cell| &cell.spans)
                .collect(),
            _ => return Vec::new(),
        };
        let links = std::mem::take(&mut paths.links);
        spans
            .into_iter()
            .flat_map(|span| {
                let kind = if span.code {
                    PathText::Code
                } else {
                    PathText::Text
                };
                image_paths(&span.text, kind)
            })
            .chain(
                links
                    .iter()
                    .flat_map(|link| image_paths(link, PathText::Link)),
            )
            .filter(|source| paths.named.insert(decoded_path(source)))
            .map(|source| BlockView::Image {
                key: format!("file:{source}"),
                alt: String::new(),
                source: display_source(source),
                named: true,
            })
            .collect()
    }

    fn plain(text: &str) -> SpanView {
        SpanView {
            text: text.to_owned(),
            bold: false,
            italic: false,
            strike: false,
            code: false,
            link: None,
        }
    }

    fn push(&mut self, text: &str, code: bool, plain: bool) {
        if text.is_empty() {
            return;
        }
        let span = if plain {
            Self::plain(text)
        } else {
            SpanView {
                bold: self.bold > 0,
                italic: self.italic > 0,
                strike: self.strike > 0,
                code,
                link: self.link.clone(),
                ..Self::plain(text)
            }
        };
        if let Some(last) = self.spans_mut().last_mut()
            && !code
            && !last.code
            && last.bold == span.bold
            && last.italic == span.italic
            && last.strike == span.strike
            && last.link == span.link
        {
            last.text.push_str(&span.text);
            return;
        }
        self.spans_mut().push(span);
    }

    fn number(&mut self, label: &str) -> usize {
        let next = self.footnote_numbers.len() + 1;
        *self
            .footnote_numbers
            .entry(UniCase::new(label.to_owned()))
            .or_insert(next)
    }

    /// Closes the top frame and emits its block, then the blocks nested in it.
    fn close_frame(&mut self) {
        let Some(frame) = self.frames.pop() else {
            return;
        };
        let block = match frame.kind {
            FrameKind::Item(head) if frame.quote > 0 => {
                let marker = match head.checked {
                    Some(true) => format!("{} [x] ", head.marker),
                    Some(false) => format!("{} [ ] ", head.marker),
                    None => format!("{} ", head.marker),
                };
                let mut spans = frame.spans;
                spans.insert(0, Self::plain(&marker));
                BlockView::Quote { spans }
            }
            FrameKind::Item(head) => BlockView::ListItem {
                depth: head.depth,
                marker: head.marker,
                checked: head.checked,
                spans: frame.spans,
            },
            FrameKind::Footnote(label) => BlockView::Footnote {
                label,
                spans: frame.spans,
            },
        };
        self.emit(block);
        for block in frame.after {
            self.emit(block);
        }
    }

    /// Emits loose text outside a paragraph or item as a paragraph.
    fn flush_loose(&mut self) {
        if !self.spans.is_empty() {
            let spans = std::mem::take(&mut self.spans);
            let block = self.text_block(spans);
            self.emit(block);
        }
    }

    fn text_block(&self, spans: Vec<SpanView>) -> BlockView {
        if self.quote > 0 {
            BlockView::Quote { spans }
        } else {
            BlockView::Paragraph { spans }
        }
    }

    fn finish_image(&mut self) {
        let Some(Skip::Image { alt, source, .. }) = self.skip.take() else {
            return;
        };
        let local = local_image(&source);
        if local && self.media && self.table.is_none() && !self.heading {
            let block = BlockView::Image {
                key: format!("file:{source}"),
                alt,
                source: display_source(&source),
                named: false,
            };
            if let Some(paths) = self.paths.as_mut() {
                paths.embedded.insert(decoded_path(&source));
            }
            if self.frame_owns_text() {
                if let Some(frame) = self.frames.last_mut() {
                    frame.after.push(block);
                }
            } else {
                self.flush_loose();
                self.emit(block);
            }
            return;
        }
        if !alt.is_empty() {
            self.push(&alt, false, true);
            self.push(" ", false, true);
        }
        let shown = if local {
            display_source(&source)
        } else {
            source
        };
        self.push(&shown, true, false);
    }

    fn event(&mut self, event: Event<'_>, range: std::ops::Range<usize>) {
        match self.skip {
            Some(Skip::Image {
                ref mut depth,
                ref mut alt,
                ..
            }) => {
                match event {
                    Event::Start(Tag::Image { .. }) => *depth += 1,
                    Event::End(TagEnd::Image) => {
                        *depth -= 1;
                        if *depth == 0 {
                            self.finish_image();
                        }
                    }
                    Event::Text(text) | Event::Code(text) => alt.push_str(&text),
                    _ => {}
                }
                return;
            }
            Some(Skip::Html) => {
                if matches!(event, Event::End(TagEnd::HtmlBlock)) {
                    self.skip = None;
                }
                return;
            }
            None => {}
        }
        match event {
            Event::Start(tag) => self.start(tag, range),
            Event::End(tag) => self.end(tag),
            Event::Text(text) => {
                if let Some((_, code)) = self.code.as_mut() {
                    code.push_str(&text);
                } else {
                    self.push(&text, false, false);
                }
            }
            Event::Code(text) => self.push(&text, true, false),
            Event::InlineHtml(html) | Event::Html(html) => self.push(&html, false, true),
            Event::SoftBreak => self.push(" ", false, false),
            Event::HardBreak => self.push("\n", false, false),
            Event::Rule => {
                self.flush_loose();
                self.emit(BlockView::Rule);
            }
            Event::TaskListMarker(checked) => {
                if let Some(Frame {
                    kind: FrameKind::Item(head),
                    ..
                }) = self.frames.last_mut()
                {
                    head.checked = Some(checked);
                }
            }
            Event::FootnoteReference(label) => {
                let n = self.number(&label);
                self.push(&format!("[{n}]"), false, true);
            }
            _ => {}
        }
    }

    #[allow(
        clippy::cast_possible_truncation,
        reason = "a list is never nested 256 levels deep"
    )]
    fn start(&mut self, tag: Tag<'_>, range: std::ops::Range<usize>) {
        match tag {
            Tag::Heading { .. } => self.heading = true,
            Tag::Paragraph
                if self.table.is_none()
                    && self.frame_owns_text()
                    && self.frames.last().is_some_and(|f| !f.spans.is_empty()) =>
            {
                self.push("\n", false, true);
            }
            Tag::Strong => self.bold += 1,
            Tag::Emphasis => self.italic += 1,
            Tag::Strikethrough => self.strike += 1,
            Tag::Link { dest_url, .. } => {
                if let Some(paths) = self.paths.as_mut() {
                    paths.links.push(dest_url.to_string());
                }
                let lower = dest_url.to_ascii_lowercase();
                self.link = (lower.starts_with("http://") || lower.starts_with("https://"))
                    .then(|| dest_url.to_string());
            }
            Tag::Image { dest_url, .. } => {
                self.skip = Some(Skip::Image {
                    depth: 1,
                    alt: String::new(),
                    source: dest_url.to_string(),
                });
            }
            Tag::HtmlBlock => {
                self.flush_loose();
                let source = self.source[range].trim_end_matches(['\n', '\r']);
                self.put(BlockView::Paragraph {
                    spans: vec![Self::plain(source)],
                });
                self.skip = Some(Skip::Html);
            }
            Tag::List(start) => {
                self.lists.push(start);
            }
            Tag::Item => {
                let marker = match self.lists.last_mut() {
                    Some(Some(n)) => {
                        let marker = format!("{n}.");
                        *n += 1;
                        marker
                    }
                    _ => "-".to_owned(),
                };
                self.frames.push(Frame {
                    kind: FrameKind::Item(ItemHead {
                        depth: self.lists.len().min(255) as u8,
                        marker,
                        checked: None,
                    }),
                    quote: self.quote,
                    spans: Vec::new(),
                    after: Vec::new(),
                });
            }
            Tag::BlockQuote(_) => {
                self.flush_loose();
                self.quote += 1;
            }
            Tag::CodeBlock(kind) => {
                let language = match kind {
                    CodeBlockKind::Fenced(info) => {
                        info.split_whitespace().next().unwrap_or("").to_owned()
                    }
                    CodeBlockKind::Indented => String::new(),
                };
                self.code = Some((language, String::new()));
            }
            Tag::Table(alignments) => {
                self.table = Some(TableState {
                    alignments: alignments
                        .into_iter()
                        .map(|a| match a {
                            Alignment::None => AlignView::Auto,
                            Alignment::Left => AlignView::Left,
                            Alignment::Center => AlignView::Center,
                            Alignment::Right => AlignView::Right,
                        })
                        .collect(),
                    ..TableState::default()
                });
            }
            Tag::FootnoteDefinition(label) => {
                let n = self.number(&label);
                self.frames.push(Frame {
                    kind: FrameKind::Footnote(n.to_string()),
                    quote: self.quote,
                    spans: Vec::new(),
                    after: Vec::new(),
                });
            }
            _ => {}
        }
    }

    fn end(&mut self, tag: TagEnd) {
        match tag {
            TagEnd::Paragraph if self.table.is_none() && !self.frame_owns_text() => {
                self.flush_loose();
            }
            TagEnd::Heading(level) => {
                self.heading = false;
                let spans = std::mem::take(&mut self.spans);
                self.emit(if self.quote > 0 {
                    BlockView::Quote { spans }
                } else {
                    BlockView::Heading {
                        level: heading_level(level),
                        spans,
                    }
                });
            }
            TagEnd::Strong => self.bold = self.bold.saturating_sub(1),
            TagEnd::Emphasis => self.italic = self.italic.saturating_sub(1),
            TagEnd::Strikethrough => self.strike = self.strike.saturating_sub(1),
            TagEnd::Link => self.link = None,
            TagEnd::Item => {
                self.close_frame();
                self.flush_loose();
            }
            TagEnd::List(_) => {
                self.lists.pop();
            }
            TagEnd::BlockQuote(_) => {
                self.flush_loose();
                self.quote = self.quote.saturating_sub(1);
            }
            TagEnd::CodeBlock => {
                if let Some((language, code)) = self.code.take() {
                    if language == "mermaid" && !self.streaming && self.media {
                        let source = code.strip_suffix('\n').unwrap_or(&code).to_owned();
                        self.emit(BlockView::Diagram {
                            key: crate::diagram::key(&source),
                            source,
                        });
                        return;
                    }
                    let lines = highlight(&language, &code, self.streaming);
                    self.emit(BlockView::Code { language, lines });
                }
            }
            TagEnd::TableCell => {
                if let Some(table) = self.table.as_mut() {
                    let cell = CellView {
                        spans: std::mem::take(&mut table.cell),
                    };
                    table.row.push(cell);
                }
            }
            TagEnd::TableHead => {
                if let Some(table) = self.table.as_mut() {
                    table.head = std::mem::take(&mut table.row);
                }
            }
            TagEnd::TableRow => {
                if let Some(table) = self.table.as_mut() {
                    let row = std::mem::take(&mut table.row);
                    table.rows.push(row);
                }
            }
            TagEnd::Table => {
                if let Some(table) = self.table.take() {
                    self.emit(BlockView::Table {
                        alignments: table.alignments,
                        head: table.head,
                        rows: table.rows,
                    });
                }
            }
            TagEnd::FootnoteDefinition => self.close_frame(),
            _ => {}
        }
    }
}

fn heading_level(level: HeadingLevel) -> u8 {
    match level {
        HeadingLevel::H1 => 1,
        HeadingLevel::H2 => 2,
        HeadingLevel::H3 => 3,
        HeadingLevel::H4 => 4,
        HeadingLevel::H5 => 5,
        HeadingLevel::H6 => 6,
    }
}

static SYNTAXES: LazyLock<SyntaxSet> = LazyLock::new(two_face::syntax::extra_newlines);

static THEME: LazyLock<Theme> = LazyLock::new(|| {
    let rule = |selector: &str, class: u8| ThemeItem {
        scope: ScopeSelectors::from_str(selector).expect("a valid scope selector"),
        style: StyleModifier {
            foreground: Some(Color {
                r: class,
                g: 0,
                b: 0,
                a: 255,
            }),
            ..StyleModifier::default()
        },
    };
    Theme {
        settings: ThemeSettings {
            foreground: Some(Color {
                r: 0,
                g: 0,
                b: 0,
                a: 255,
            }),
            ..ThemeSettings::default()
        },
        scopes: vec![
            rule("comment", 1),
            rule("keyword - keyword.operator, storage", 2),
            rule("string", 3),
            rule("constant.numeric, constant.language, constant.character", 4),
            rule(
                "entity.name.function, support.function, variable.function",
                5,
            ),
            rule(
                "entity.name.type, entity.name.class, support.type, support.class",
                6,
            ),
        ],
        ..Theme::default()
    }
});

fn token(class: u8) -> TokenView {
    match class {
        1 => TokenView::Comment,
        2 => TokenView::Keyword,
        3 => TokenView::String,
        4 => TokenView::Number,
        5 => TokenView::Function,
        6 => TokenView::Type,
        _ => TokenView::Plain,
    }
}

fn plain_lines(code: &str) -> Vec<Vec<RunView>> {
    let mut lines: Vec<&str> = code.split('\n').collect();
    if lines.last() == Some(&"") {
        lines.pop();
    }
    lines
        .into_iter()
        .map(|line| {
            vec![RunView {
                text: line.trim_end_matches('\r').to_owned(),
                token: TokenView::Plain,
            }]
        })
        .collect()
}

fn highlight(language: &str, code: &str, streaming: bool) -> Vec<Vec<RunView>> {
    if streaming || language.is_empty() {
        return plain_lines(code);
    }
    let Some(syntax) = SYNTAXES.find_syntax_by_token(language) else {
        return plain_lines(code);
    };
    let mut highlighter = HighlightLines::new(syntax, &THEME);
    let mut lines = Vec::new();
    for line in LinesWithEndings::from(code) {
        let Ok(styled) = highlighter.highlight_line(line, &SYNTAXES) else {
            return plain_lines(code);
        };
        let mut runs: Vec<RunView> = Vec::new();
        for (style, text) in styled {
            let text = text.trim_end_matches(['\n', '\r']);
            if text.is_empty() {
                continue;
            }
            let class = token(style.foreground.r);
            match runs.last_mut() {
                Some(last) if last.token == class => last.text.push_str(text),
                _ => runs.push(RunView {
                    text: text.to_owned(),
                    token: class,
                }),
            }
        }
        if runs.is_empty() {
            runs.push(RunView {
                text: String::new(),
                token: TokenView::Plain,
            });
        }
        lines.push(runs);
    }
    lines
}
