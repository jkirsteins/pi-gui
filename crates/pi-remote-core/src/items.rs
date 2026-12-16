use crate::mirror::Mirror;
use crate::view::{ItemView, ToolRowView};
use pi_remote_protocol::EntryKind;

pub(crate) fn items(mirror: &Mirror) -> Vec<ItemView> {
    let mut items: Vec<ItemView> = Vec::new();
    for entry in &mirror.entries {
        match entry.kind {
            EntryKind::User => items.push(ItemView::Message {
                index: entry.index,
                text: entry.text.clone(),
            }),
            EntryKind::Assistant => items.push(ItemView::Reply {
                index: entry.index,
                streaming: entry.streaming,
                blocks: mirror
                    .replies
                    .get(&entry.index)
                    .map(|r| r.blocks.clone())
                    .unwrap_or_default(),
            }),
            EntryKind::Question => {}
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
            }
        }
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
