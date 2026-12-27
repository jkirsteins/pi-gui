use crate::mirror::Mirror;
use crate::view::{
    AttachmentView, ItemView, SectionView, ToolGlyphView, ToolRowView, ToolStatusView,
};
use pi_remote_protocol::{DecidedBy, EntryKind, TranscriptEntry};

/// The desktop's "Worked for" duration: seconds under a minute, minutes and seconds under an hour.
fn worked_label(ms: u32) -> String {
    let total = ms.saturating_add(500).div_euclid(1000).max(1);
    let text = if total < 60 {
        format!("{total}s")
    } else {
        let (minutes, seconds) = (total / 60, total % 60);
        if minutes < 60 {
            if seconds > 0 {
                format!("{minutes}m {seconds}s")
            } else {
                format!("{minutes}m")
            }
        } else {
            let (hours, rest) = (minutes / 60, minutes % 60);
            if rest > 0 {
                format!("{hours}h {rest}m")
            } else {
                format!("{hours}h")
            }
        }
    };
    format!("Worked for {text}")
}

fn glyph_of(name: &str) -> ToolGlyphView {
    let name = name.to_ascii_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| name.contains(w));
    if has(&["write", "edit", "patch", "apply"]) {
        ToolGlyphView::Diff
    } else if has(&["bash", "shell", "exec", "terminal", "command", "run"]) {
        ToolGlyphView::Terminal
    } else if has(&[
        "read", "view", "cat", "open", "file", "glob", "grep", "search", "ls",
    ]) {
        ToolGlyphView::File
    } else {
        ToolGlyphView::Spark
    }
}

fn tool_row(entry: &TranscriptEntry) -> ToolRowView {
    let (status, word) = if entry.streaming {
        (ToolStatusView::Running, "running")
    } else if entry.tool.as_ref().is_some_and(|t| t.failed) {
        (ToolStatusView::Failed, "failed")
    } else {
        (ToolStatusView::Done, "done")
    };
    let (glyph, meta) = match &entry.tool {
        Some(tool) => (glyph_of(&tool.name), format!("{} \u{b7} {word}", tool.name)),
        None => (ToolGlyphView::Spark, word.to_owned()),
    };
    ToolRowView {
        index: entry.index,
        label: entry.text.clone(),
        status,
        glyph,
        meta,
        detail: entry.tool.as_ref().and_then(|t| t.error.clone()),
    }
}

fn decision_item(entry: &TranscriptEntry) -> Option<ItemView> {
    let decision = entry.decision.as_ref()?;
    Some(ItemView::Decision {
        index: entry.index,
        decided_by: match decision.decided_by {
            DecidedBy::Lead => "Decided by the lead".into(),
            DecidedBy::WorkflowLead => "Decided by the workflow lead".into(),
        },
        label: decision.label.clone(),
        subtask: decision.subtask.clone(),
        what: decision.what.clone(),
        why: decision.why.clone(),
        cost: decision.cost.clone(),
        impact: decision.impact.clone(),
    })
}

pub(crate) fn items(mirror: &Mirror) -> Vec<ItemView> {
    let mut items: Vec<ItemView> = Vec::new();
    for entry in mirror.entries() {
        if let Some(ms) = entry.worked_ms {
            items.push(ItemView::Worked {
                index: entry.index,
                label: worked_label(ms),
            });
        }
        match entry.kind {
            EntryKind::User => items.push(ItemView::Message {
                index: entry.index,
                blocks: mirror
                    .replies
                    .get(&entry.index)
                    .map(|r| r.blocks.clone())
                    .unwrap_or_default(),
                attachments: entry
                    .images
                    .iter()
                    .enumerate()
                    .map(|(n, name)| AttachmentView {
                        key: format!(
                            "att:{}:{}:{n}",
                            mirror.open().unwrap_or_default(),
                            entry.index
                        ),
                        name: name.clone(),
                    })
                    .collect(),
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
            EntryKind::Decision => items.extend(decision_item(entry)),
            EntryKind::Question => {
                let Some(question) = &entry.question else {
                    continue;
                };
                let sections = question
                    .sections
                    .iter()
                    .enumerate()
                    .map(|(i, label)| {
                        #[allow(
                            clippy::cast_possible_truncation,
                            reason = "a record holds a handful of sections"
                        )]
                        let text = mirror.sections.get(&(question.id.clone(), i as u32));
                        SectionView {
                            label: label.clone(),
                            loading: text.is_some_and(|t| t.in_flight),
                            blocks: text.and_then(|t| t.blocks.clone()),
                        }
                    })
                    .collect();
                items.push(ItemView::Question {
                    index: entry.index,
                    id: question.id.clone(),
                    heading: entry.text.clone(),
                    subtask: question.subtask.clone(),
                    from: question.from.clone(),
                    outcome: question.outcome.clone(),
                    sections,
                });
            }
            EntryKind::Tool => {
                let row = tool_row(entry);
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
            *running = tools.iter().any(|t| t.status == ToolStatusView::Running);
            *summary = match tools.as_slice() {
                [only] => only.label.clone(),
                many => format!("{} tool calls", many.len()),
            };
        }
    }
    items
}
