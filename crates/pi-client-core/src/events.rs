//! Which transcript entries are events, and what the box of each shows.

/// The color group of an event box.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EventKind {
    /// A message to or from another thread.
    Thread,
    /// A decision or an answer.
    Decision,
    /// A note from the app about the thread or the task.
    System,
}

impl EventKind {
    /// The name the shells and their styles use.
    #[must_use]
    pub fn name(self) -> &'static str {
        match self {
            Self::Thread => "thread",
            Self::Decision => "decision",
            Self::System => "system",
        }
    }
}

/// The kind and label of a custom message that is an app note. Any other type belongs to some
/// other extension and is not an event.
#[must_use]
pub fn note_event(custom_type: &str) -> Option<(EventKind, &'static str)> {
    Some(match custom_type {
        "workflow-answer" => (EventKind::Decision, "Workflow answer"),
        "lifecycle" | "lifecycle-model-fallback" | "lifecycle-model-switch" => {
            (EventKind::System, "Task note")
        }
        "merge-queued" | "merge-not-yet" | "merge-queue-left" => (EventKind::System, "Merge note"),
        "pi-gui-thread-stopped"
        | "pi-gui:pause-cut"
        | "pi-gui:pause-resumed"
        | "pi-gui:disk-resumed"
        | "pi-gui:runtime-interrupted" => (EventKind::System, "Thread note"),
        _ => return None,
    })
}

/// The label of a lead's decision.
#[must_use]
pub fn decision_label(decided_by: &str) -> &'static str {
    if decided_by == "lead" {
        "Decided by the lead"
    } else {
        "Decided by the workflow lead"
    }
}

/// A tool whose call is drawn as an event box instead of a tool row.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EventTool {
    /// The box kind.
    pub kind: EventKind,
    /// The box label.
    pub label: &'static str,
    /// The input shown as the preview; the plan change has none and lists its parts instead.
    pub preview_key: Option<&'static str>,
    /// The input shown as the expanded box's text; absent when the preview is all of it.
    pub text_key: Option<&'static str>,
}

/// The event a tool call is drawn as, if it is one.
#[must_use]
pub fn event_tool(name: &str) -> Option<EventTool> {
    let (kind, label, preview_key, text_key) = match name {
        "send_message_to_thread" => (
            EventKind::Thread,
            "Message to thread",
            Some("message"),
            Some("message"),
        ),
        "create_child_thread" => (
            EventKind::Thread,
            "New sub-thread",
            Some("prompt"),
            Some("prompt"),
        ),
        "start_thread" => (
            EventKind::Thread,
            "New thread",
            Some("title"),
            Some("prompt"),
        ),
        "answer_subtask_question" => (
            EventKind::Decision,
            "Answer",
            Some("answer"),
            Some("answer"),
        ),
        "amend_contract" => (
            EventKind::Decision,
            "Contract change",
            Some("reason"),
            Some("reason"),
        ),
        "update_epic_plan" => (EventKind::Decision, "Plan change", None, None),
        "set_stage" => (
            EventKind::System,
            "Stage change",
            Some("stage"),
            Some("stage"),
        ),
        _ => return None,
    };
    Some(EventTool {
        kind,
        label,
        preview_key,
        text_key,
    })
}

/// The preview of a plan change: the subtasks it names, else what else it changes.
#[must_use]
pub fn plan_preview(
    satisfied: &[String],
    drop: &[String],
    add: &[String],
    edges: bool,
    milestones: bool,
) -> String {
    let named: Vec<String> = [("Count as done", satisfied), ("Drop", drop), ("Add", add)]
        .iter()
        .filter(|(_, ids)| !ids.is_empty())
        .map(|(verb, ids)| format!("{verb} {}", ids.join(", ")))
        .collect();
    if !named.is_empty() {
        return named.join("; ");
    }
    [(edges, "Dependencies"), (milestones, "Milestones")]
        .iter()
        .filter(|(given, _)| *given)
        .map(|(_, part)| *part)
        .collect::<Vec<_>>()
        .join(", ")
}

/// The first line that is not blank.
#[must_use]
pub fn first_line(text: &str) -> &str {
    text.lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or_default()
}

/// Why a call did not do its work: the error its result names, or the text of a failed result.
#[must_use]
pub fn call_failure(details_error: &str, failed: bool, result: &str) -> Option<String> {
    if !details_error.is_empty() {
        return Some(details_error.to_owned());
    }
    failed.then(|| {
        if result.is_empty() {
            "No result".to_owned()
        } else {
            result.to_owned()
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_listed_types_are_events() {
        assert_eq!(note_event("merge-queued").map(|e| e.1), Some("Merge note"));
        assert_eq!(note_event("my-extension"), None);
        assert_eq!(event_tool("read"), None);
    }

    #[test]
    fn a_plan_preview_names_subtasks_before_other_parts() {
        let drop = vec!["TASK-1.6".to_owned()];
        assert_eq!(plan_preview(&[], &drop, &[], true, false), "Drop TASK-1.6");
        assert_eq!(
            plan_preview(&[], &[], &[], true, true),
            "Dependencies, Milestones"
        );
    }

    #[test]
    fn a_failure_is_the_named_error_or_a_failed_result() {
        assert_eq!(call_failure("No", false, "text"), Some("No".to_owned()));
        assert_eq!(call_failure("", true, ""), Some("No result".to_owned()));
        assert_eq!(call_failure("", false, "text"), None);
    }
}
