//! Tests for the demo mode.

mod common;
use common::*;
use pi_remote_core::*;

fn thread_view(shell: &Shell) -> ThreadView {
    shell.view().thread.expect("a thread is open")
}

fn last_text(shell: &Shell) -> String {
    thread_view(shell).entries.last().unwrap().text.clone()
}

fn status(shell: &Shell, id: &str) -> ThreadStatusView {
    shell
        .view()
        .projects
        .iter()
        .flat_map(|p| &p.threads)
        .find(|t| t.id == id)
        .unwrap()
        .status
}

#[test]
fn demo_host_simulates_a_desktop_inside_the_core() {
    let mut shell = Shell::new();
    shell.send(Event::Start);
    assert_eq!(shell.state(), ConnectionView::Unpaired);
    let (stores, randoms) = (shell.log.stores.len(), shell.log.randoms.len());

    shell.send(Event::StartDemo);
    let view = shell.view();
    assert_eq!(view.connection, ConnectionView::Demo);
    assert!(!view.stale);
    assert!(view.projects.len() >= 2);
    assert!(
        view.projects
            .iter()
            .flat_map(|p| &p.threads)
            .any(|t| t.needs_you)
    );
    assert_eq!(shell.log.timers, vec![400]);

    // the running thread streams, grows with each tick, then finishes
    shell.send(Event::OpenThread {
        thread: "demo-1".into(),
    });
    let opened = thread_view(&shell);
    assert_eq!(opened.entries.len(), 20);
    assert!(opened.entries.last().unwrap().streaming);
    assert_eq!(opened.status, ThreadStatusView::Running);
    let mut text = last_text(&shell);
    let mut ticks = 0;
    while thread_view(&shell).entries.last().unwrap().streaming {
        shell.advance(400);
        ticks += 1;
        assert!(ticks < 100, "the reply never finishes");
        let now = last_text(&shell);
        assert!(
            now.split_whitespace().count() > text.split_whitespace().count(),
            "the reply grows with each tick"
        );
        text = now;
    }
    assert_eq!(thread_view(&shell).status, ThreadStatusView::Idle);
    assert_eq!(status(&shell, "demo-1"), ThreadStatusView::Idle);

    // older entries load by paging
    assert!(thread_view(&shell).has_older);
    shell.send(Event::LoadOlder);
    assert_eq!(thread_view(&shell).entries.first().unwrap().index, 5);
    shell.send(Event::LoadOlder);
    let all = thread_view(&shell);
    assert_eq!(all.entries.first().unwrap().index, 0);
    assert!(!all.has_older);

    // sending to an idle thread streams a reply, then the thread is idle again
    shell.send(Event::OpenThread {
        thread: "demo-3".into(),
    });
    assert!(thread_view(&shell).composer.can_send);
    let before = thread_view(&shell).entries.len();
    shell.send(Event::Send {
        text: "Please fix it".into(),
    });
    let sent = thread_view(&shell);
    assert_eq!(sent.entries.len(), before + 2);
    assert_eq!(sent.entries[before].text, "Please fix it");
    assert!(sent.entries[before + 1].streaming);
    assert_eq!(sent.status, ThreadStatusView::Running);
    assert!(sent.composer.can_stop && !sent.composer.can_send);
    assert!(
        !sent.composer.pending,
        "the demo result cleared the command"
    );
    while thread_view(&shell).status == ThreadStatusView::Running {
        shell.advance(400);
    }
    assert!(!thread_view(&shell).entries.last().unwrap().streaming);

    // stop ends a running reply at once
    shell.send(Event::Send {
        text: "Again".into(),
    });
    shell.advance(400);
    let partial = last_text(&shell);
    assert!(thread_view(&shell).entries.last().unwrap().streaming);
    shell.send(Event::Stop);
    let stopped = thread_view(&shell);
    assert_eq!(stopped.status, ThreadStatusView::Idle);
    assert!(!stopped.entries.last().unwrap().streaming);
    assert_eq!(stopped.entries.last().unwrap().text, partial);
    shell.advance(4_000);
    assert_eq!(last_text(&shell), partial);

    // answering the thread that needs the user clears the mark
    let needs_you = |shell: &Shell| shell.view().projects[0].threads[1].needs_you;
    assert!(needs_you(&shell));
    shell.send(Event::OpenThread {
        thread: "demo-2".into(),
    });
    shell.send(Event::Send {
        text: "Approved".into(),
    });
    assert!(!needs_you(&shell));

    assert!(!shell.view().stale);
    assert!(shell.log.connects.is_empty());
    assert_eq!(shell.log.stores.len(), stores);
    assert_eq!(shell.log.randoms.len(), randoms);
}

fn demo_card_thread() -> Shell {
    let mut shell = Shell::new();
    shell.send(Event::Start);
    shell.send(Event::StartDemo);
    shell.send(Event::OpenThread {
        thread: "demo-2".into(),
    });
    shell
}

fn question_item(shell: &Shell) -> ItemView {
    thread_view(shell)
        .items
        .into_iter()
        .find(|i| matches!(i, ItemView::Question { index: 6, .. }))
        .expect("question 6")
}

fn outcome_of(shell: &Shell) -> Option<String> {
    match question_item(shell) {
        ItemView::Question { outcome, .. } => outcome,
        _ => unreachable!(),
    }
}

fn block_text(block: &BlockView) -> String {
    match block {
        BlockView::Paragraph { spans } | BlockView::Heading { spans, .. } => {
            spans.iter().map(|s| s.text.as_str()).collect()
        }
        _ => String::new(),
    }
}

fn demo_needs_you(shell: &Shell) -> bool {
    shell.view().projects[0].threads[1].needs_you
}

#[test]
fn demo_approval_card_is_read_and_answered() {
    let mut shell = demo_card_thread();
    let (stores, randoms) = (shell.log.stores.len(), shell.log.randoms.len());
    let card = thread_view(&shell).card.expect("a card");
    assert_eq!(card.heading, "Approve the dark mode design");
    assert_eq!(card.subtask.as_deref(), Some("TASK-15 Dark mode"));
    assert_eq!(card.options, vec!["Confirm".to_owned()]);
    assert_eq!(card.close_label, "Cancel");
    let ItemView::Question {
        outcome, sections, ..
    } = question_item(&shell)
    else {
        unreachable!()
    };
    assert_eq!(outcome, None);
    assert_eq!(
        sections
            .iter()
            .map(|s| s.label.as_str())
            .collect::<Vec<_>>(),
        ["Proposal", "Design"]
    );
    let proposal = sections[0].blocks.as_ref().expect("Proposal is loaded");
    assert_eq!(
        block_text(&proposal[0]),
        "Switch the app to a dark theme when the system is dark."
    );
    assert!(sections[1].blocks.is_none());

    shell.send(Event::LoadSection {
        question: "demo-card".into(),
        section: 1,
    });
    let ItemView::Question { sections, .. } = question_item(&shell) else {
        unreachable!()
    };
    let design = sections[1].blocks.as_ref().expect("Design is loaded");
    assert_eq!(block_text(design.last().unwrap()), "End of the design.");

    shell.send(Event::TickOption { index: 0 });
    shell.send(Event::Send {
        text: "Ship it".into(),
    });
    let view = thread_view(&shell);
    assert!(view.card.is_none());
    assert_eq!(outcome_of(&shell), Some("Confirm".into()));
    assert!(view.entries.iter().any(|e| e.text == "Ship it"));
    assert!(view.entries.last().unwrap().streaming);
    assert!(!demo_needs_you(&shell));

    let mut shell = demo_card_thread();
    shell.send(Event::Send {
        text: "Approved".into(),
    });
    assert_eq!(outcome_of(&shell), Some("Not answered".into()));
    assert!(thread_view(&shell).card.is_none());

    let mut shell = demo_card_thread();
    shell.send(Event::DismissCard);
    assert_eq!(outcome_of(&shell), Some("Cancel".into()));
    assert!(thread_view(&shell).card.is_none());
    assert!(!demo_needs_you(&shell));
    assert!(shell.log.connects.is_empty());
    assert_eq!(shell.log.stores.len(), stores);
    assert_eq!(shell.log.randoms.len(), randoms);
}
