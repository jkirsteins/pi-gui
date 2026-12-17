//! Tests for the task pill row and read-only workers.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

const NOTICE: &str = "Subagents are read-only. The Lead Agent coordinates with them as necessary.";

fn pill(id: &str, label: &str, status: ThreadStatus, needs_you: bool) -> TaskThread {
    TaskThread {
        id: id.into(),
        label: label.into(),
        status,
        needs_you,
        rolled_up_running: false,
    }
}

fn lead(id: &str, status: ThreadStatus, pills: Vec<TaskThread>) -> ThreadSummary {
    ThreadSummary {
        task_threads: pills,
        ..thread(id, "p", "Lead task", status)
    }
}

fn member(id: &str, lead: &str) -> ThreadSummary {
    ThreadSummary {
        task_lead: Some(lead.into()),
        ..thread(id, "p", id, ThreadStatus::Idle)
    }
}

fn row_ids(shell: &Shell) -> Vec<String> {
    shell.view().projects[0]
        .threads
        .iter()
        .map(|t| t.id.clone())
        .collect()
}

fn marks(shell: &Shell) -> Vec<(String, bool, ThreadIndicatorView)> {
    shell
        .view()
        .thread
        .unwrap()
        .pills
        .iter()
        .map(|p| (p.label.clone(), p.selected, p.indicator))
        .collect()
}

fn labels(shell: &Shell) -> Vec<String> {
    shell
        .view()
        .thread
        .unwrap()
        .pills
        .iter()
        .map(|p| p.label.clone())
        .collect()
}

fn ids(list: &[&str]) -> Vec<String> {
    list.iter().map(|s| (*s).to_owned()).collect()
}

fn online(threads: Vec<ThreadSummary>) -> (Shell, FakeDesktop) {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(
        &mut desktop,
        &snapshot(0, vec![project("p", "P1")], threads, None),
    );
    (shell, desktop)
}

#[test]
fn only_leads_and_other_threads_are_listed() {
    let (mut shell, mut desktop) = online(vec![
        lead(
            "L",
            ThreadStatus::Idle,
            vec![
                pill("L", "Lead", ThreadStatus::Idle, false),
                pill("D", "Designer", ThreadStatus::Idle, false),
                pill("I", "Implementer", ThreadStatus::Running, false),
            ],
        ),
        member("D", "L"),
        ThreadSummary {
            status: ThreadStatus::Running,
            ..member("I", "L")
        },
        thread("P", "p", "Plain", ThreadStatus::Idle),
        thread("C", "p", "Child", ThreadStatus::Idle),
    ]);
    assert_eq!(row_ids(&shell), ids(&["L", "P", "C"]));
    let l = shell.view().projects[0].threads[0].clone();
    assert_eq!(l.indicator, ThreadIndicatorView::Running);
    assert_eq!(l.status, ThreadStatusView::Idle);

    let mut add = change(1, 0);
    add.threads = vec![
        lead(
            "L",
            ThreadStatus::Idle,
            vec![
                pill("L", "Lead", ThreadStatus::Idle, false),
                pill("D", "Designer", ThreadStatus::Idle, false),
                pill("I", "Implementer", ThreadStatus::Running, false),
                pill("H", "Check docs", ThreadStatus::Idle, false),
            ],
        ),
        member("H", "L"),
    ];
    shell.deliver(&mut desktop, &Message::StateChange(add));
    assert_eq!(row_ids(&shell), ids(&["L", "P", "C"]));
    assert_eq!(
        shell.view().projects[0].threads[0].indicator,
        ThreadIndicatorView::Running
    );

    let mut idle = change(2, 1);
    idle.threads = vec![
        lead(
            "L",
            ThreadStatus::Idle,
            vec![
                pill("L", "Lead", ThreadStatus::Idle, false),
                pill("D", "Designer", ThreadStatus::Idle, false),
                pill("I", "Implementer", ThreadStatus::Idle, false),
                pill("H", "Check docs", ThreadStatus::Idle, false),
            ],
        ),
        member("I", "L"),
    ];
    shell.deliver(&mut desktop, &Message::StateChange(idle));
    assert_eq!(row_ids(&shell), ids(&["L", "P", "C"]));
    assert_eq!(
        shell.view().projects[0].threads[0].indicator,
        ThreadIndicatorView::None
    );
}

#[test]
fn lead_and_worker_show_the_same_pills() {
    use ThreadIndicatorView::{None, Running, Waiting};
    let (mut shell, mut desktop) = online(vec![
        lead(
            "L",
            ThreadStatus::Idle,
            vec![
                pill("L", "Lead", ThreadStatus::Idle, false),
                pill("D", "Designer", ThreadStatus::Idle, true),
                pill("I", "Implementer", ThreadStatus::Running, false),
                pill("H", "Check docs", ThreadStatus::Idle, false),
            ],
        ),
        member("D", "L"),
        member("I", "L"),
        member("H", "L"),
        thread("P", "p", "Plain", ThreadStatus::Idle),
    ]);
    shell.send(Event::OpenThread { thread: "L".into() });
    desktop.read(&shell);
    assert_eq!(
        marks(&shell),
        vec![
            ("Lead".to_owned(), true, None),
            ("Designer".to_owned(), false, Waiting),
            ("Implementer".to_owned(), false, Running),
            ("Check docs".to_owned(), false, None),
        ]
    );

    let mut add = change(1, 0);
    add.threads = vec![
        lead(
            "L",
            ThreadStatus::Idle,
            vec![
                pill("L", "Lead", ThreadStatus::Idle, false),
                pill("D", "Designer", ThreadStatus::Idle, true),
                pill("I", "Implementer", ThreadStatus::Running, false),
                pill("R", "Reviewer", ThreadStatus::Idle, false),
                pill("H", "Check docs", ThreadStatus::Idle, false),
            ],
        ),
        member("R", "L"),
    ];
    shell.deliver(&mut desktop, &Message::StateChange(add));
    assert_eq!(
        labels(&shell),
        ["Lead", "Designer", "Implementer", "Reviewer", "Check docs"]
    );

    shell.send(Event::OpenThread { thread: "D".into() });
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Subscribe {
            thread: Some("D".into())
        }]
    );
    let view = shell.view().thread.unwrap();
    assert_eq!(view.id, "D");
    assert_eq!(
        labels(&shell),
        ["Lead", "Designer", "Implementer", "Reviewer", "Check docs"]
    );
    let selected: Vec<_> = view.pills.iter().filter(|p| p.selected).collect();
    assert_eq!(selected.len(), 1);
    assert_eq!(selected[0].label, "Designer");

    shell.send(Event::OpenThread { thread: "P".into() });
    assert!(shell.view().thread.unwrap().pills.is_empty());
}

#[test]
fn worker_is_read_only_and_chat_with_lead_opens_the_lead() {
    let (mut shell, mut desktop) = online(vec![
        lead(
            "L",
            ThreadStatus::Idle,
            vec![
                pill("L", "Lead", ThreadStatus::Idle, false),
                pill("I", "Implementer", ThreadStatus::Idle, false),
            ],
        ),
        member("I", "L"),
    ]);
    let allows = |shell: &Shell| {
        let c = shell.view().thread.unwrap().composer;
        [c.can_send, c.can_steer, c.can_queue, c.can_stop]
    };
    shell.send(Event::OpenThread { thread: "I".into() });
    desktop.read(&shell);
    let read_only = shell.view().thread.unwrap().read_only.unwrap();
    assert_eq!(read_only.notice, NOTICE);
    assert_eq!(read_only.lead, "L");
    assert_eq!(allows(&shell), [false; 4]);
    shell.send(Event::Send { text: "Hi".into() });
    assert!(desktop.read(&shell).is_empty());

    let mut running = change(1, 0);
    running.threads = vec![ThreadSummary {
        status: ThreadStatus::Running,
        ..member("I", "L")
    }];
    shell.deliver(&mut desktop, &Message::StateChange(running));
    assert_eq!(allows(&shell), [false; 4]);
    shell.send(Event::Steer {
        text: "Use X".into(),
    });
    shell.send(Event::Queue {
        text: "Then Y".into(),
    });
    shell.send(Event::Stop);
    assert!(desktop.read(&shell).is_empty());

    shell.send(Event::OpenThread {
        thread: read_only.lead,
    });
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Subscribe {
            thread: Some("L".into())
        }]
    );
    let view = shell.view().thread.unwrap();
    assert_eq!(view.id, "L");
    assert!(view.read_only.is_none());
    assert_eq!(allows(&shell), [true, false, false, false]);
}
