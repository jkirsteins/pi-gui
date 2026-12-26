//! Tests for the decision entries and the Decisions sheets, against the demo and a fake desktop.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::{
    DecisionRow, DecisionType, DecisionValue, Message, TaskThread, ThreadAction, ThreadStatus,
    VersionRange,
};

fn demo() -> Shell {
    let mut shell = Shell::new();
    shell.send(Event::Start);
    shell.send(Event::StartDemo);
    shell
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
fn the_demo_task_lead_shows_a_decision_entry_and_has_a_decisions_sheet() {
    let mut shell = demo();
    shell.send(Event::OpenThread {
        thread: "demo-17".into(),
    });
    let view = shell.view().thread.expect("open");
    assert!(view.can_decide);
    assert!(view.items.iter().any(|item| matches!(
        item,
        ItemView::Decision { decided_by, label, what, .. }
            if decided_by == "Decided by the lead" && label == "Questions" && what.starts_with("Picked")
    )));

    shell.send(Event::OpenThreadDecisions);
    let sheet = shell.view().decisions.expect("sheet");
    assert_eq!(sheet.rows.len(), 11);
    assert!(!sheet.project);

    shell.send(Event::SetDecision {
        decision_type: "done".into(),
        value: "lead".into(),
    });
    assert_eq!(
        value_of(&shell.view(), "done"),
        (DecisionValueView::Lead, true)
    );
    shell.send(Event::SetDecision {
        decision_type: "done".into(),
        value: "default".into(),
    });
    assert_eq!(
        value_of(&shell.view(), "done"),
        (DecisionValueView::Ask, false)
    );

    shell.send(Event::CloseDecisions);
    shell.send(Event::OpenProjectDecisions {
        project: "demo-pi-gui".into(),
    });
    assert!(shell.view().decisions.expect("sheet").project);
    shell.send(Event::SetDecisionDefault {
        decision_type: "question".into(),
        value: "lead".into(),
    });
    assert_eq!(
        value_of(&shell.view(), "question"),
        (DecisionValueView::Lead, false)
    );
    shell.send(Event::CloseDecisions);
    shell.send(Event::OpenThreadDecisions);
    assert_eq!(
        value_of(&shell.view(), "question"),
        (DecisionValueView::Lead, false)
    );
}

#[test]
fn the_demo_workflow_thread_has_a_workflow_lead_entry_and_other_threads_have_no_control() {
    let mut shell = demo();
    shell.send(Event::OpenThread {
        thread: "demo-8".into(),
    });
    let view = shell.view().thread.expect("open");
    assert!(view.can_decide);
    assert!(view.items.iter().any(|item| matches!(
        item,
        ItemView::Decision { decided_by, subtask: Some(subtask), .. }
            if decided_by == "Decided by the workflow lead" && subtask == "TASK-1.2"
    )));

    shell.send(Event::OpenThread {
        thread: "demo-1".into(),
    });
    assert!(!shell.view().thread.expect("open").can_decide);
    shell.send(Event::OpenThreadDecisions);
    assert!(shell.view().decisions.is_none());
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
