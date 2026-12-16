use crate::view::{EntryKindView, ItemView, ToolRowView};
use pi_remote_protocol::{EntryKind, TranscriptEntry};

pub(crate) fn items(entries: &[TranscriptEntry]) -> Vec<ItemView> {
    let mut items: Vec<ItemView> = Vec::new();
    for entry in entries {
        let kind = match entry.kind {
            EntryKind::User => EntryKindView::User,
            EntryKind::Assistant => EntryKindView::Assistant,
            EntryKind::Tool => {
                let row = ToolRowView {
                    index: entry.index,
                    label: entry.text.clone(),
                    running: entry.streaming,
                };
                if let Some(ItemView::Tools { tools, .. }) = items.last_mut() {
                    tools.push(row);
                } else {
                    items.push(ItemView::Tools {
                        summary: String::new(),
                        running: false,
                        tools: vec![row],
                    });
                }
                continue;
            }
        };
        items.push(ItemView::Message {
            index: entry.index,
            kind,
            streaming: entry.streaming,
            text: entry.text.clone(),
        });
    }
    for item in &mut items {
        if let ItemView::Tools {
            summary,
            running,
            tools,
        } = item
        {
            *running = tools.iter().any(|t| t.running);
            *summary = match tools.as_slice() {
                [only] => only.label.clone(),
                many => format!("{} tool calls", many.len()),
            };
        }
    }
    items
}
