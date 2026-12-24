//! Tests for the task pill row and read-only workers.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

const NOTICE: &str = "Subagents are read-only. The Lead Agent coordinates with them as necessary.";
const WORKFLOW_NOTICE: &str =
    "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.";

fn pill(id: &str, label: &str, status: ThreadStatus, needs_you: bool) -> TaskThread {
    TaskThread {
        id: id.into(),
        label: label.into(),
        status,
        needs_you,
        rolled_up_running: false,
        quiet_mark: None,
        provider: None,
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

fn rolled(summary: ThreadSummary) -> ThreadSummary {
    ThreadSummary {
        rolled_up_running: true,
        ..summary
    }
}

fn marks_of_rows(shell: &Shell) -> Vec<(String, ThreadIndicatorView)> {
    shell.view().projects[0]
        .threads
        .iter()
        .map(|t| (t.id.clone(), t.indicator))
        .collect()
}

#[test]
fn only_leads_and_other_threads_are_listed() {
    let task = |extra: Vec<TaskThread>| ThreadSummary {
        workflow_thread: Some("F".into()),
        ..rolled(lead(
            "L",
            ThreadStatus::Idle,
            [
                vec![
                    pill("L", "Lead", ThreadStatus::Idle, false),
                    pill("D", "Designer", ThreadStatus::Idle, false),
                    pill("I", "Implementer", ThreadStatus::Running, false),
                ],
                extra,
            ]
            .concat(),
        ))
    };
    let flow = |rolled_up| ThreadSummary {
        rolled_up_running: rolled_up,
        ..thread("F", "p", "Workflow", ThreadStatus::Idle)
    };
    let (mut shell, mut desktop) = online(vec![
        flow(true),
        task(Vec::new()),
        member("D", "L"),
        ThreadSummary {
            status: ThreadStatus::Running,
            ..member("I", "L")
        },
        thread("R", "p", "Runs", ThreadStatus::Running),
        ThreadSummary {
            needs_you: true,
            ..rolled(thread("P", "p", "Plain", ThreadStatus::Idle))
        },
        thread("C", "p", "Child", ThreadStatus::Idle),
    ]);
    assert_eq!(row_ids(&shell), ids(&["F", "R", "P", "C"]));
    assert_eq!(
        marks_of_rows(&shell),
        vec![
            ("F".to_owned(), ThreadIndicatorView::RunningRolledUp),
            ("R".to_owned(), ThreadIndicatorView::Running),
            ("P".to_owned(), ThreadIndicatorView::Waiting),
            ("C".to_owned(), ThreadIndicatorView::None),
        ]
    );
    assert_eq!(
        shell.view().projects[0].threads[0].status,
        ThreadStatusView::Idle
    );

    let mut add = change(1, 0);
    add.threads = vec![
        task(vec![pill("H", "Check docs", ThreadStatus::Idle, false)]),
        member("H", "L"),
    ];
    shell.deliver(&mut desktop, &Message::StateChange(add));
    assert_eq!(row_ids(&shell), ids(&["F", "R", "P", "C"]));

    let mut clear = change(2, 1);
    clear.threads = vec![
        flow(false),
        ThreadSummary {
            rolled_up_running: false,
            ..task(Vec::new())
        },
    ];
    shell.deliver(&mut desktop, &Message::StateChange(clear));
    assert_eq!(marks_of_rows(&shell)[0].1, ThreadIndicatorView::None);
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
    assert_eq!(read_only.button.as_ref().unwrap().label, "Chat with Lead");
    assert_eq!(read_only.button.as_ref().unwrap().target, "L");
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
        thread: read_only.button.unwrap().target,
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

#[test]
fn workflow_pills_open_a_subtask_lead_with_its_own_pills() {
    use ThreadIndicatorView::{None, RunningRolledUp, Waiting};
    let allows_send = |shell: &Shell| shell.view().thread.unwrap().composer.can_send;
    let flow_pills = vec![
        pill("F", "Workflow", ThreadStatus::Idle, false),
        TaskThread {
            rolled_up_running: true,
            ..pill("S1", "TASK-9.1", ThreadStatus::Idle, false)
        },
        pill("S2", "TASK-9.2", ThreadStatus::Idle, true),
    ];
    let (mut shell, mut desktop) = online(vec![
        ThreadSummary {
            workflow_threads: flow_pills,
            ..thread("F", "p", "Workflow", ThreadStatus::Idle)
        },
        ThreadSummary {
            workflow_thread: Some("F".into()),
            ..lead(
                "S1",
                ThreadStatus::Idle,
                vec![
                    pill("S1", "Lead", ThreadStatus::Idle, false),
                    pill("I1", "Implementer", ThreadStatus::Idle, false),
                ],
            )
        },
        ThreadSummary {
            workflow_thread: Some("F".into()),
            ..thread("S2", "p", "Two", ThreadStatus::Idle)
        },
        ThreadSummary {
            workflow_thread: Some("F".into()),
            ..member("I1", "S1")
        },
    ]);
    shell.send(Event::OpenThread { thread: "F".into() });
    desktop.read(&shell);
    assert_eq!(
        marks(&shell),
        vec![
            ("Workflow".to_owned(), true, None),
            ("TASK-9.1".to_owned(), false, RunningRolledUp),
            ("TASK-9.2".to_owned(), false, Waiting),
        ]
    );
    assert!(shell.view().thread.unwrap().read_only.is_none());
    assert!(allows_send(&shell));

    shell.send(Event::OpenThread {
        thread: "S1".into(),
    });
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Subscribe {
            thread: Some("S1".into())
        }]
    );
    assert_eq!(shell.view().thread.unwrap().id, "S1");
}

#[test]
fn lead_that_runs_a_workflow_shows_both_lists_in_one_row() {
    let allows_send = |shell: &Shell| shell.view().thread.unwrap().composer.can_send;
    let pill_ids = |shell: &Shell| -> Vec<String> {
        shell
            .view()
            .thread
            .unwrap()
            .pills
            .iter()
            .map(|p| p.id.clone())
            .collect()
    };
    let selected = |shell: &Shell| -> Vec<String> {
        shell
            .view()
            .thread
            .unwrap()
            .pills
            .iter()
            .filter(|p| p.selected)
            .map(|p| p.label.clone())
            .collect()
    };
    let indexes = |shell: &Shell| {
        let v = shell.view().thread.unwrap();
        (v.selected_pill, v.first_waiting_pill, v.last_waiting_pill)
    };
    let (mut shell, mut desktop) = online(vec![
        ThreadSummary {
            workflow_threads: vec![
                pill("L", "Workflow", ThreadStatus::Idle, false),
                pill("S1", "TASK-9.1", ThreadStatus::Idle, false),
                pill("S2", "TASK-9.2", ThreadStatus::Idle, true),
            ],
            ..lead(
                "L",
                ThreadStatus::Idle,
                vec![
                    pill("L", "Lead", ThreadStatus::Idle, false),
                    pill("D", "Designer", ThreadStatus::Idle, false),
                    pill("H", "Check docs", ThreadStatus::Idle, true),
                ],
            )
        },
        member("D", "L"),
        member("H", "L"),
        ThreadSummary {
            workflow_thread: Some("L".into()),
            ..lead(
                "S1",
                ThreadStatus::Idle,
                vec![
                    pill("S1", "Lead", ThreadStatus::Idle, false),
                    pill("I1", "Implementer", ThreadStatus::Idle, false),
                ],
            )
        },
        ThreadSummary {
            workflow_thread: Some("L".into()),
            ..thread("S2", "p", "Two", ThreadStatus::Idle)
        },
        member("I1", "S1"),
    ]);
    shell.send(Event::OpenThread { thread: "L".into() });
    desktop.read(&shell);
    assert_eq!(pill_ids(&shell), ids(&["L", "D", "H", "S1", "S2"]));
    assert_eq!(
        labels(&shell),
        ids(&["Lead", "Designer", "Check docs", "TASK-9.1", "TASK-9.2"])
    );
    assert_eq!(selected(&shell), ids(&["Lead"]));
    assert_eq!(indexes(&shell), (Some(0), Some(2), Some(4)));
    assert!(shell.view().thread.unwrap().read_only.is_none());
    assert!(allows_send(&shell));

    shell.send(Event::OpenThread { thread: "D".into() });
    desktop.read(&shell);
    assert_eq!(pill_ids(&shell), ids(&["L", "D", "H", "S1", "S2"]));
    assert_eq!(
        labels(&shell),
        ids(&["Lead", "Designer", "Check docs", "TASK-9.1", "TASK-9.2"])
    );
    assert_eq!(selected(&shell), ids(&["Designer"]));
    assert_eq!(indexes(&shell), (Some(1), Some(2), Some(4)));
    let read_only = shell.view().thread.unwrap().read_only.unwrap();
    assert_eq!(read_only.button.as_ref().unwrap().label, "Chat with Lead");
    assert_eq!(read_only.button.as_ref().unwrap().target, "L");
    assert!(!allows_send(&shell));

    shell.send(Event::OpenThread {
        thread: "S1".into(),
    });
    desktop.read(&shell);
    assert_eq!(pill_ids(&shell), ids(&["L", "S1", "I1"]));
    assert_eq!(labels(&shell), ids(&["Workflow", "Lead", "Implementer"]));
    assert_eq!(selected(&shell), ids(&["Lead"]));
    let read_only = shell.view().thread.unwrap().read_only.unwrap();
    assert_eq!(
        read_only.button.as_ref().unwrap().label,
        "Chat with Workflow"
    );
    assert_eq!(read_only.button.as_ref().unwrap().target, "L");
    assert!(!allows_send(&shell));
}

fn workflow_subtask_threads() -> Vec<ThreadSummary> {
    let sub = |id: &str, flow: &str| ThreadSummary {
        workflow_thread: Some(flow.into()),
        ..thread(id, "p", id, ThreadStatus::Idle)
    };
    vec![
        ThreadSummary {
            workflow_threads: vec![
                pill("F", "Workflow", ThreadStatus::Idle, true),
                pill("S1", "TASK-9.1", ThreadStatus::Idle, false),
            ],
            ..thread("F", "p", "Workflow", ThreadStatus::Idle)
        },
        ThreadSummary {
            task_threads: vec![
                pill("S1", "Lead", ThreadStatus::Idle, false),
                pill("I1", "Implementer", ThreadStatus::Idle, false),
            ],
            ..sub("S1", "F")
        },
        ThreadSummary {
            task_lead: Some("S1".into()),
            ..sub("I1", "F")
        },
        ThreadSummary {
            task_threads: vec![pill("S9", "Lead", ThreadStatus::Idle, false)],
            ..sub("S9", "X")
        },
    ]
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn workflow_subtask_shows_a_workflow_pill_and_is_read_only() {
    let sub = |id: &str, flow: &str| ThreadSummary {
        workflow_thread: Some(flow.into()),
        ..thread(id, "p", id, ThreadStatus::Idle)
    };
    let allows = |shell: &Shell| {
        let c = shell.view().thread.unwrap().composer;
        [c.can_send, c.can_steer, c.can_queue, c.can_stop]
    };
    let ids_labels = |shell: &Shell| -> (Vec<String>, Vec<String>, Vec<String>) {
        let pills = shell.view().thread.unwrap().pills;
        (
            pills.iter().map(|p| p.id.clone()).collect(),
            pills.iter().map(|p| p.label.clone()).collect(),
            pills
                .iter()
                .filter(|p| p.selected)
                .map(|p| p.label.clone())
                .collect(),
        )
    };
    let (mut shell, mut desktop) = online(workflow_subtask_threads());

    shell.send(Event::OpenThread {
        thread: "S1".into(),
    });
    desktop.read(&shell);
    assert_eq!(
        ids_labels(&shell),
        (
            ids(&["F", "S1", "I1"]),
            ids(&["Workflow", "Lead", "Implementer"]),
            ids(&["Lead"])
        )
    );
    let v = shell.view().thread.unwrap();
    assert_eq!(v.pills[0].indicator, ThreadIndicatorView::Waiting);
    assert_eq!((v.selected_pill, v.first_waiting_pill), (Some(1), Some(0)));
    let read_only = v.read_only.unwrap();
    assert_eq!(read_only.notice, WORKFLOW_NOTICE);
    assert_eq!(
        read_only.button.as_ref().unwrap().label,
        "Chat with Workflow"
    );
    assert_eq!(read_only.button.as_ref().unwrap().target, "F");
    assert_eq!(allows(&shell), [false; 4]);
    shell.send(Event::Send { text: "Hi".into() });
    assert!(desktop.read(&shell).is_empty());

    shell.send(Event::OpenThread {
        thread: "I1".into(),
    });
    desktop.read(&shell);
    assert_eq!(
        ids_labels(&shell),
        (
            ids(&["F", "S1", "I1"]),
            ids(&["Workflow", "Lead", "Implementer"]),
            ids(&["Implementer"])
        )
    );
    assert_eq!(shell.view().thread.unwrap().selected_pill, Some(2));
    let read_only = shell.view().thread.unwrap().read_only.unwrap();
    assert_eq!(read_only.notice, WORKFLOW_NOTICE);
    assert_eq!(
        read_only.button.as_ref().unwrap().label,
        "Chat with Workflow"
    );
    assert_eq!(read_only.button.as_ref().unwrap().target, "F");
    assert_eq!(allows(&shell), [false; 4]);
    shell.send(Event::Send { text: "Hi".into() });
    assert!(desktop.read(&shell).is_empty());

    let mut running = change(1, 0);
    running.threads = vec![ThreadSummary {
        status: ThreadStatus::Running,
        task_lead: Some("S1".into()),
        ..sub("I1", "F")
    }];
    shell.deliver(&mut desktop, &Message::StateChange(running));
    assert_eq!(allows(&shell), [false; 4]);
    assert_eq!(
        shell
            .view()
            .thread
            .unwrap()
            .read_only
            .unwrap()
            .button
            .unwrap()
            .target,
        "F"
    );
    shell.send(Event::Steer {
        text: "Use X".into(),
    });
    shell.send(Event::Queue {
        text: "Then Y".into(),
    });
    shell.send(Event::Stop);
    assert!(desktop.read(&shell).is_empty());

    let mut lead_running = change(2, 1);
    lead_running.threads = vec![ThreadSummary {
        status: ThreadStatus::Running,
        task_threads: vec![
            pill("S1", "Lead", ThreadStatus::Running, false),
            pill("I1", "Implementer", ThreadStatus::Running, false),
        ],
        ..sub("S1", "F")
    }];
    shell.deliver(&mut desktop, &Message::StateChange(lead_running));
    shell.send(Event::OpenThread {
        thread: "S1".into(),
    });
    desktop.read(&shell);
    assert_eq!(allows(&shell), [false; 4]);
    assert_eq!(
        shell
            .view()
            .thread
            .unwrap()
            .read_only
            .unwrap()
            .button
            .unwrap()
            .target,
        "F"
    );
    shell.send(Event::Steer {
        text: "Use X".into(),
    });
    shell.send(Event::Queue {
        text: "Then Y".into(),
    });
    shell.send(Event::Stop);
    assert!(desktop.read(&shell).is_empty());

    shell.send(Event::OpenThread { thread: "F".into() });
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Subscribe {
            thread: Some("F".into())
        }]
    );
    let view = shell.view().thread.unwrap();
    assert_eq!(view.id, "F");
    assert!(view.read_only.is_none());
    assert_eq!(allows(&shell), [true, false, false, false]);

    shell.send(Event::OpenThread {
        thread: "S9".into(),
    });
    desktop.read(&shell);
    assert_eq!(
        ids_labels(&shell),
        (
            ids(&["X", "S9"]),
            ids(&["Workflow", "Lead"]),
            ids(&["Lead"])
        )
    );
    let v = shell.view().thread.unwrap();
    assert_eq!(v.pills[0].indicator, ThreadIndicatorView::None);
    assert_eq!(v.read_only.unwrap().button.unwrap().target, "X");
}

#[test]
fn lead_of_an_archived_workflow_is_listed_and_read_only_without_a_button() {
    let archived = |extra: ThreadSummary| ThreadSummary {
        workflow_archived: true,
        ..extra
    };
    let allows = |shell: &Shell| {
        let c = shell.view().thread.unwrap().composer;
        [c.can_send, c.can_steer, c.can_queue, c.can_stop]
    };
    let (mut shell, mut desktop) = online(vec![
        archived(lead(
            "L1",
            ThreadStatus::Idle,
            vec![
                pill("L1", "Lead", ThreadStatus::Idle, false),
                pill("D1", "Designer", ThreadStatus::Idle, false),
            ],
        )),
        ThreadSummary {
            task_lead: Some("L1".into()),
            ..archived(thread("D1", "p", "D1", ThreadStatus::Idle))
        },
        ThreadSummary {
            workflow_threads: vec![
                pill("G", "Workflow", ThreadStatus::Idle, false),
                pill("L2", "TASK-9.1", ThreadStatus::Idle, false),
            ],
            ..thread("G", "p", "Workflow", ThreadStatus::Idle)
        },
        ThreadSummary {
            workflow_thread: Some("G".into()),
            task_threads: vec![pill("L2", "Lead", ThreadStatus::Idle, false)],
            ..thread("L2", "p", "L2", ThreadStatus::Idle)
        },
    ]);
    assert_eq!(row_ids(&shell), ids(&["L1", "G"]));

    for open in ["L1", "D1"] {
        shell.send(Event::OpenThread {
            thread: open.into(),
        });
        desktop.read(&shell);
        assert_eq!(labels(&shell), ids(&["Lead", "Designer"]), "{open}");
        let read_only = shell.view().thread.unwrap().read_only.unwrap();
        assert_eq!(read_only.notice, WORKFLOW_NOTICE, "{open}");
        assert!(read_only.button.is_none(), "{open}");
        assert_eq!(allows(&shell), [false; 4], "{open}");
        shell.send(Event::Send { text: "Hi".into() });
        shell.send(Event::Steer { text: "Hi".into() });
        shell.send(Event::Queue { text: "Hi".into() });
        shell.send(Event::Stop);
        assert!(desktop.read(&shell).is_empty(), "{open}");
    }

    shell.send(Event::OpenThread {
        thread: "L2".into(),
    });
    desktop.read(&shell);
    assert_eq!(labels(&shell)[0], "Workflow");
    let button = shell
        .view()
        .thread
        .unwrap()
        .read_only
        .unwrap()
        .button
        .unwrap();
    assert_eq!(button.label, "Chat with Workflow");
    assert_eq!(button.target, "G");
}

#[test]
fn pill_row_gives_the_selected_and_needs_you_pill_indexes() {
    let pills = |d_waits: bool, h2_waits: bool| {
        vec![
            pill("L", "Lead", ThreadStatus::Idle, false),
            pill("D", "Designer", ThreadStatus::Idle, d_waits),
            pill("I", "Implementer", ThreadStatus::Running, false),
            pill("H1", "Check links", ThreadStatus::Idle, false),
            pill("H2", "Spell check", ThreadStatus::Idle, h2_waits),
        ]
    };
    let (mut shell, mut desktop) = online(vec![
        lead("L", ThreadStatus::Idle, pills(true, true)),
        member("D", "L"),
        member("I", "L"),
        member("H1", "L"),
        member("H2", "L"),
        thread("P", "p", "Plain", ThreadStatus::Idle),
    ]);
    let indexes = |shell: &Shell| {
        let view = shell.view().thread.unwrap();
        (
            view.selected_pill,
            view.first_waiting_pill,
            view.last_waiting_pill,
        )
    };
    shell.send(Event::OpenThread { thread: "L".into() });
    assert_eq!(indexes(&shell), (Some(0), Some(1), Some(4)));
    shell.send(Event::OpenThread {
        thread: "H2".into(),
    });
    assert_eq!(indexes(&shell), (Some(4), Some(1), Some(4)));
    let mut change = change(1, 0);
    change.threads = vec![lead("L", ThreadStatus::Idle, pills(false, false))];
    shell.deliver(&mut desktop, &Message::StateChange(change));
    assert_eq!(indexes(&shell), (Some(4), None, None));
    shell.send(Event::OpenThread { thread: "P".into() });
    assert_eq!(indexes(&shell), (None, None, None));
}

#[test]
#[allow(
    clippy::too_many_lines,
    reason = "one scenario with its whole snapshot"
)]
fn worker_and_helper_pills_get_the_model_mark_of_their_provider() {
    use ModelMarkView::{Claude, Generic, Openai};
    let with = |id: &str, label: &str, provider: Option<&str>| TaskThread {
        provider: provider.map(str::to_owned),
        ..pill(id, label, ThreadStatus::Idle, false)
    };
    let model_marks = |shell: &Shell| -> Vec<(String, Option<ModelMarkView>)> {
        shell
            .view()
            .thread
            .unwrap()
            .pills
            .iter()
            .map(|p| (p.label.clone(), p.model_mark))
            .collect()
    };
    let (mut shell, mut desktop) = online(vec![
        ThreadSummary {
            workflow_threads: vec![
                with("L", "Workflow", Some("claude-bridge")),
                with("S1", "TASK-9.1", Some("claude-bridge")),
            ],
            ..lead(
                "L",
                ThreadStatus::Idle,
                vec![
                    with("L", "Lead", Some("claude-bridge")),
                    with("D", "Designer", Some("anthropic")),
                    with("B", "PR Babysitter", Some("claude-bridge")),
                    with("I", "Implementer", Some("openai")),
                    with("R", "Reviewer", Some("openai-codex")),
                    with("H", "Check docs", Some("openrouter")),
                    with("O", "Old helper", None),
                ],
            )
        },
        member("D", "L"),
        member("B", "L"),
        member("I", "L"),
        member("R", "L"),
        member("H", "L"),
        member("O", "L"),
        ThreadSummary {
            workflow_thread: Some("L".into()),
            ..lead(
                "S1",
                ThreadStatus::Idle,
                vec![
                    with("S1", "Lead", Some("claude-bridge")),
                    with("I1", "Implementer", Some("openai-codex")),
                ],
            )
        },
        member("I1", "S1"),
        ThreadSummary {
            workflow_threads: vec![
                with("F", "Workflow", Some("claude-bridge")),
                with("S2", "TASK-9.2", Some("openai")),
            ],
            ..thread("F", "p", "Run epic", ThreadStatus::Idle)
        },
    ]);
    shell.send(Event::OpenThread { thread: "L".into() });
    desktop.read(&shell);
    let expected = |labels: &[&str], marks: &[Option<ModelMarkView>]| -> Vec<_> {
        labels
            .iter()
            .map(|l| (*l).to_owned())
            .zip(marks.iter().copied())
            .collect()
    };
    assert_eq!(
        model_marks(&shell),
        expected(
            &[
                "Lead",
                "Designer",
                "PR Babysitter",
                "Implementer",
                "Reviewer",
                "Check docs",
                "Old helper",
                "TASK-9.1"
            ],
            &[
                None,
                Some(Claude),
                Some(Claude),
                Some(Openai),
                Some(Openai),
                Some(Generic),
                None,
                None
            ]
        )
    );

    shell.send(Event::OpenThread {
        thread: "S1".into(),
    });
    desktop.read(&shell);
    assert_eq!(
        model_marks(&shell),
        expected(
            &["Workflow", "Lead", "Implementer"],
            &[None, None, Some(Openai)]
        )
    );
    shell.send(Event::OpenThread { thread: "F".into() });
    desktop.read(&shell);
    assert_eq!(
        model_marks(&shell),
        expected(&["Workflow", "TASK-9.2"], &[None, None])
    );
}

#[test]
fn pills_get_the_quiet_mark_and_higher_marks_win() {
    use ThreadIndicatorView as I;
    const WAKE: &str = "2026-12-24T14:30:00.000Z";
    let marked = |p: TaskThread, kind, wake: Option<&str>| TaskThread {
        quiet_mark: Some(QuietMark {
            kind,
            rolled_up: false,
            wakes_at: wake.map(str::to_owned),
        }),
        ..p
    };
    let idle = ThreadStatus::Idle;
    let pills = vec![
        marked(pill("L", "Lead", idle, false), QuietKind::Ci, None),
        marked(
            pill("B", "PR Babysitter", idle, false),
            QuietKind::Ci,
            Some(WAKE),
        ),
        marked(
            pill("I", "Implementer", ThreadStatus::Running, false),
            QuietKind::Sleeping,
            None,
        ),
        marked(pill("D", "Designer", idle, true), QuietKind::Sleeping, None),
        marked(
            pill("R", "Reviewer", idle, false),
            QuietKind::Sleeping,
            Some(WAKE),
        ),
        marked(
            TaskThread {
                rolled_up_running: true,
                ..pill("H", "Check docs", idle, false)
            },
            QuietKind::Ci,
            None,
        ),
        marked(
            pill("F", "Fixer", ThreadStatus::Failed, false),
            QuietKind::Sleeping,
            None,
        ),
    ];
    let (mut shell, mut desktop) = online(vec![
        lead("L", idle, pills),
        member("B", "L"),
        member("I", "L"),
        member("D", "L"),
        member("R", "L"),
        member("H", "L"),
        member("F", "L"),
    ]);
    shell.send(Event::OpenThread { thread: "L".into() });
    desktop.read(&shell);
    let got: Vec<_> = marks(&shell).into_iter().map(|(l, _, i)| (l, i)).collect();
    assert_eq!(
        got,
        vec![
            ("Lead".to_owned(), I::CiWaiting),
            ("PR Babysitter".to_owned(), I::CiWaiting),
            ("Implementer".to_owned(), I::Running),
            ("Designer".to_owned(), I::Waiting),
            ("Reviewer".to_owned(), I::Sleeping),
            ("Check docs".to_owned(), I::RunningRolledUp),
            ("Fixer".to_owned(), I::Sleeping),
        ]
    );
    let wakes: Vec<_> = shell
        .view()
        .thread
        .unwrap()
        .pills
        .iter()
        .map(|p| (p.label.clone(), p.wakes_at.clone()))
        .filter(|(_, w)| w.is_some())
        .collect();
    assert_eq!(
        wakes,
        vec![
            ("PR Babysitter".to_owned(), Some(WAKE.to_owned())),
            ("Reviewer".to_owned(), Some(WAKE.to_owned())),
        ]
    );
}

#[test]
fn workflow_rows_carry_the_progress_text_and_follow_changes() {
    let progress = |shell: &Shell| -> Vec<(String, Option<String>)> {
        shell.view().projects[0]
            .threads
            .iter()
            .map(|row| (row.id.clone(), row.workflow_progress.clone()))
            .collect()
    };
    let flow = |text: Option<&str>| ThreadSummary {
        workflow_progress: text.map(str::to_owned),
        workflow_threads: vec![
            pill("F", "Workflow", ThreadStatus::Idle, false),
            pill("S1", "TASK-9.1", ThreadStatus::Idle, false),
        ],
        ..thread("F", "p", "Run epic", ThreadStatus::Idle)
    };
    let (mut shell, mut desktop) = online(vec![
        flow(Some("1 of 4 merged - 1 failed - 1 running")),
        thread("P", "p", "Plain", ThreadStatus::Idle),
        lead(
            "L",
            ThreadStatus::Idle,
            vec![pill("L", "Lead", ThreadStatus::Idle, false)],
        ),
    ]);
    let get = |shell: &Shell, id: &str| {
        progress(shell)
            .into_iter()
            .find(|(row, _)| row == id)
            .unwrap()
            .1
    };
    assert_eq!(
        get(&shell, "F").as_deref(),
        Some("1 of 4 merged - 1 failed - 1 running")
    );
    assert_eq!(get(&shell, "P"), None);
    assert_eq!(get(&shell, "L"), None);

    shell.deliver(
        &mut desktop,
        &Message::StateChange(StateChange {
            threads: vec![flow(Some("2 of 4 merged - 1 needs you"))],
            ..change(1, 0)
        }),
    );
    assert_eq!(
        get(&shell, "F").as_deref(),
        Some("2 of 4 merged - 1 needs you")
    );

    shell.deliver(
        &mut desktop,
        &Message::StateChange(StateChange {
            threads: vec![flow(None)],
            ..change(2, 1)
        }),
    );
    assert_eq!(get(&shell, "F"), None);
}
