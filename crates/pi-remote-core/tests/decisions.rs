//! Tests for the decision entries and the Decisions sheets, against a fake desktop.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::{
    DecidedBy, DecisionEntry, DecisionRow, DecisionType, DecisionValue, EntryKind, Message,
    ProjectAction, TaskThread, ThreadAction, ThreadStatus, ThreadSummary, TranscriptEntry,
    VersionRange,
};

/// Task lead "L", workflow thread "W" and plain thread "N", all in project "P".
fn decision_threads() -> Vec<ThreadSummary> {
    let pill = |id: &str, label: &str| TaskThread {
        id: id.into(),
        label: label.into(),
        status: ThreadStatus::Idle,
        needs_you: false,
        rolled_up_running: false,
        quiet_mark: None,
        provider: None,
    };
    let mut lead = thread("L", "P", "Lead", ThreadStatus::Idle);
    lead.task_threads = vec![pill("L", "Lead")];
    let mut workflow = thread("W", "P", "Run epic", ThreadStatus::Idle);
    workflow.workflow_threads = vec![pill("W", "Workflow")];
    vec![
        lead,
        workflow,
        thread("N", "P", "Plain", ThreadStatus::Idle),
    ]
}

/// Opens a thread and delivers the snapshot `seq` with its transcript.
fn open(
    shell: &mut Shell,
    desktop: &mut FakeDesktop,
    seq: u32,
    thread: &str,
    entries: Vec<TranscriptEntry>,
) {
    shell.send(Event::OpenThread {
        thread: thread.into(),
    });
    desktop.read(shell);
    shell.deliver(
        desktop,
        &snapshot(
            seq,
            vec![project("P", "P")],
            decision_threads(),
            Some(page(thread, 0, entries)),
        ),
    );
}

/// A shell paired with a current desktop, with the task lead "L" open; its entry was decided by the lead.
fn paired_with_decision_threads(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = paired_online(desktop);
    open(
        &mut shell,
        desktop,
        1,
        "L",
        vec![decision_entry(0, DecidedBy::Lead, None)],
    );
    shell
}

fn decision_entry(index: u32, decided_by: DecidedBy, subtask: Option<&str>) -> TranscriptEntry {
    let mut entry = entry(index, EntryKind::Decision, "", false);
    entry.decision = Some(DecisionEntry {
        decision_type: DecisionType::Question,
        label: "Questions".into(),
        decided_by,
        subtask: subtask.map(str::to_owned),
        what: "Picked the first option".into(),
        why: "It is the smallest change".into(),
        cost: "None".into(),
        impact: "The card is answered".into(),
    });
    entry
}

fn value_of(view: &ViewModel, decision_type: &str) -> (DecisionValueView, bool) {
    let rows = &view.decisions.as_ref().expect("a sheet is open").rows;
    let row = rows
        .iter()
        .find(|row| row.decision_type == decision_type)
        .expect("the row");
    (row.value, row.pinned)
}

#[test]
fn a_task_lead_shows_its_decision_entry_and_reads_and_sets_its_sheet() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_with_decision_threads(&mut desktop);
    let view = shell.view().thread.expect("open");
    assert!(view.can_decide);
    assert!(view.items.iter().any(|item| matches!(
        item,
        ItemView::Decision { decided_by, label, what, .. }
            if decided_by == "Decided by the lead" && label == "Questions" && what.starts_with("Picked")
    )));

    shell.send(Event::OpenThreadDecisions);
    assert!(
        desktop
            .read(&shell)
            .contains(&Message::ThreadDecisionsRequest { thread: "L".into() })
    );
    let row = |value, pinned| DecisionRow {
        decision_type: DecisionType::Done,
        label: "Done".into(),
        value,
        pinned,
    };
    shell.deliver(
        &mut desktop,
        &Message::ThreadDecisions {
            thread: "L".into(),
            rows: vec![row(DecisionValue::Lead, true)],
        },
    );
    let sheet = shell.view().decisions.expect("sheet");
    assert!(!sheet.project);
    assert_eq!(
        value_of(&shell.view(), "done"),
        (DecisionValueView::Lead, true)
    );

    shell.send(Event::CloseDecisions);
    shell.send(Event::OpenProjectDecisions {
        project: "P".into(),
    });
    assert!(
        desktop
            .read(&shell)
            .contains(&Message::ProjectDecisionsRequest {
                project: "P".into()
            })
    );
    shell.deliver(
        &mut desktop,
        &Message::ProjectDecisions {
            project: "P".into(),
            rows: vec![row(DecisionValue::Ask, false)],
        },
    );
    assert!(shell.view().decisions.expect("sheet").project);
    shell.send(Event::SetDecisionDefault {
        decision_type: "done".into(),
        value: "lead".into(),
    });
    assert!(desktop.read(&shell).iter().any(|m| matches!(
        m,
        Message::ProjectCommand { project, action: ProjectAction::SetDecisionDefault { decision_type: DecisionType::Done, value: DecisionValue::Lead }, .. }
            if project == "P"
    )));
}

#[test]
fn a_workflow_thread_shows_a_workflow_lead_entry_and_a_plain_thread_has_no_control() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_with_decision_threads(&mut desktop);
    open(
        &mut shell,
        &mut desktop,
        2,
        "W",
        vec![decision_entry(0, DecidedBy::WorkflowLead, Some("TASK-1.2"))],
    );
    let view = shell.view().thread.expect("open");
    assert!(view.can_decide);
    assert!(view.items.iter().any(|item| matches!(
        item,
        ItemView::Decision { decided_by, subtask: Some(subtask), .. }
            if decided_by == "Decided by the workflow lead" && subtask == "TASK-1.2"
    )));

    open(&mut shell, &mut desktop, 3, "N", vec![]);
    assert!(!shell.view().thread.expect("open").can_decide);
    shell.send(Event::OpenThreadDecisions);
    assert!(shell.view().decisions.is_none());
    assert!(
        !desktop
            .read(&shell)
            .iter()
            .any(|m| matches!(m, Message::ThreadDecisionsRequest { .. }))
    );
}

#[test]
fn an_older_desktop_has_no_decisions_and_a_current_one_is_asked_again_after_a_pick() {
    let mut old = FakeDesktop::new();
    old.versions = VersionRange { min: 1, max: 12 };
    let shell = paired_online(&mut old);
    assert!(shell.view().projects.iter().all(|p| !p.can_decide));

    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    let mut lead = thread("T", "P", "Lead", ThreadStatus::Idle);
    lead.task_threads = vec![TaskThread {
        id: "T".into(),
        label: "Lead".into(),
        status: ThreadStatus::Idle,
        needs_you: false,
        rolled_up_running: false,
        quiet_mark: None,
        provider: None,
    }];
    shell.send(Event::OpenThread { thread: "T".into() });
    desktop.read(&shell);
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![project("P", "P")],
            vec![lead],
            Some(page("T", 0, vec![])),
        ),
    );
    assert!(shell.view().thread.expect("open").can_decide);

    shell.send(Event::OpenThreadDecisions);
    let sent = desktop.read(&shell);
    assert!(sent.contains(&Message::ThreadDecisionsRequest { thread: "T".into() }));
    assert!(shell.view().decisions.expect("sheet").loading);
    let rows = |value| {
        vec![DecisionRow {
            decision_type: DecisionType::Question,
            label: "Questions".into(),
            value,
            pinned: false,
        }]
    };
    shell.deliver(
        &mut desktop,
        &Message::ThreadDecisions {
            thread: "T".into(),
            rows: rows(DecisionValue::Ask),
        },
    );
    shell.send(Event::SetDecision {
        decision_type: "question".into(),
        value: "lead".into(),
    });
    let sent = desktop.read(&shell);
    let Some(Message::Command { id, thread, action }) = sent.into_iter().last() else {
        panic!("a command was sent");
    };
    assert_eq!(thread, "T");
    assert_eq!(
        action,
        ThreadAction::SetDecision {
            decision_type: DecisionType::Question,
            value: pi_remote_protocol::DecisionPick::Lead
        }
    );
    assert!(shell.view().decisions.expect("sheet").pending);
    shell.deliver(
        &mut desktop,
        &Message::CommandResult {
            id,
            ok: true,
            error: None,
            thread: None,
            run: None,
        },
    );
    assert!(
        desktop
            .read(&shell)
            .contains(&Message::ThreadDecisionsRequest { thread: "T".into() })
    );
}
