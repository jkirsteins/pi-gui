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

#[test]
fn demo_starts_threads_and_serves_a_project_icon() {
    let mut shell = Shell::new();
    shell.send(Event::Start);
    shell.send(Event::StartDemo);
    let view = shell.view();
    assert!(view.new_thread.available);
    let find = |id: &str| {
        view.new_thread
            .projects
            .iter()
            .find(|p| p.id == id)
            .unwrap()
            .clone()
    };
    let (app, site) = (find("demo-app"), find("demo-website"));
    assert!(app.worktree && app.task_kind);
    assert_eq!(app.icon.as_deref(), Some("icon:demo-app:demo"));
    assert!(!site.worktree && !site.task_kind && site.icon.is_none());
    let listed = view.projects.iter().find(|p| p.id == "demo-app").unwrap();
    assert_eq!(listed.icon, app.icon);

    shell.send(Event::LoadImage {
        key: "icon:demo-app:demo".into(),
    });
    assert_eq!(shell.images.len(), 1);
    assert_eq!(shell.images[0].key, "icon:demo-app:demo");
    assert!(shell.images[0].bytes.starts_with(&[0x89, b'P', b'N', b'G']));
    assert!(
        shell
            .view()
            .icons
            .iter()
            .any(|i| i.key == "icon:demo-app:demo" && i.state == ImageStateView::Ready)
    );

    shell.send(Event::StartThread {
        project: "demo-app".into(),
        worktree: false,
        plan: false,
        text: "fail".into(),
        provider: None,
        model: None,
        thinking_level: None,
    });
    let view = shell.view();
    assert_eq!(
        view.new_thread.error.as_deref(),
        Some("The demo refused this start.")
    );
    assert!(view.thread.is_none());

    shell.send(Event::StartThread {
        project: "demo-app".into(),
        worktree: true,
        plan: true,
        text: "Build it".into(),
        provider: None,
        model: None,
        thinking_level: None,
    });
    let view = shell.view();
    assert!(view.new_thread.error.is_none() && !view.new_thread.pending);
    let opened = view.thread.expect("the new thread is open");
    assert_eq!(opened.title, "Build it");
    assert_eq!(opened.status, ThreadStatusView::Idle);
    assert_eq!(opened.entries.len(), 1);
    assert_eq!(opened.entries[0].kind, EntryKindView::User);
    assert_eq!(opened.entries[0].text, "Build it");
}

#[test]
fn demo_names_no_other_product() {
    let mut shell = Shell::new();
    shell.send(Event::Start);
    shell.send(Event::StartDemo);
    let view = shell.view();
    let projects: Vec<(&str, &str)> = view
        .new_thread
        .projects
        .iter()
        .map(|p| (p.id.as_str(), p.name.as_str()))
        .collect();
    assert_eq!(
        projects,
        vec![("demo-app", "my-app"), ("demo-website", "website")]
    );

    let mut texts: Vec<String> = Vec::new();
    for project in &view.projects {
        texts.push(project.id.clone());
        texts.push(project.name.clone());
    }
    let ids: Vec<String> = view
        .projects
        .iter()
        .flat_map(|p| &p.threads)
        .map(|t| {
            texts.push(t.title.clone());
            t.id.clone()
        })
        .collect();
    assert!(ids.len() >= 6);

    let filler = regex_free_filler;
    for id in &ids {
        shell.send(Event::OpenThread { thread: id.clone() });
        while thread_view(&shell).has_older {
            shell.send(Event::LoadOlder);
        }
        let opened = thread_view(&shell);
        texts.push(opened.title.clone());
        texts.extend(opened.composer.model.clone());
        for entry in &opened.entries {
            assert!(!filler(&entry.text), "{id}: filler text {:?}", entry.text);
            texts.push(entry.text.clone());
        }
        if id == "demo-1" {
            assert_eq!(opened.entries.len(), 45);
            assert_eq!(
                opened.entries[0].text,
                "Run the tests for the settings screen."
            );
        }
    }

    shell.send(Event::NewThreadProject {
        project: "demo-app".into(),
    });
    let sheet = shell.view().new_thread;
    let models: Vec<(&str, &str, &str, bool)> = sheet
        .models
        .iter()
        .map(|m| {
            (
                m.provider.as_str(),
                m.model.as_str(),
                m.label.as_str(),
                m.is_default,
            )
        })
        .collect();
    assert_eq!(
        models,
        vec![
            ("demo", "large", "Large model", true),
            ("demo", "fast", "Fast model", false),
            ("other", "fast", "Other: Fast model", false)
        ]
    );
    for model in &sheet.models {
        texts.extend([
            model.provider.clone(),
            model.model.clone(),
            model.label.clone(),
        ]);
    }

    for text in &texts {
        let lower = text.to_lowercase();
        assert!(
            !lower.contains("pi-gui") && !lower.contains("claude"),
            "{text:?}"
        );
    }
}

fn regex_free_filler(text: &str) -> bool {
    ["Question ", "Answer ", "Ran step "].iter().any(|prefix| {
        text.strip_prefix(prefix)
            .is_some_and(|rest| !rest.is_empty() && rest.chars().all(|c| c.is_ascii_digit()))
    })
}

fn open_demo(shell: &mut Shell, id: &str) -> IntentView {
    shell.send(Event::OpenThread { thread: id.into() });
    thread_view(shell).intent.expect("the demo sends an intent")
}

fn has_diagram(intent: &IntentView) -> bool {
    intent
        .blocks
        .iter()
        .any(|block| matches!(block, BlockView::Diagram { .. }))
}

fn span(text: &str) -> SpanView {
    SpanView {
        text: text.into(),
        bold: false,
        italic: false,
        strike: false,
        code: false,
        link: None,
    }
}

#[test]
fn the_demo_sends_each_kind_of_intent() {
    let mut shell = Shell::new();
    shell.send(Event::Start);
    shell.send(Event::StartDemo);

    let lead = open_demo(&mut shell, "demo-5");
    assert_eq!(lead.kind, IntentKindView::Understanding);
    assert_eq!(lead.note, None);
    assert!(has_diagram(&lead));
    let designer = open_demo(&mut shell, "demo-6");
    assert_eq!(designer, lead);

    let release = open_demo(&mut shell, "demo-9");
    assert_eq!(release.kind, IntentKindView::Unconfirmed);
    assert_eq!(release.note.as_deref(), Some("Not confirmed yet."));
    assert_eq!(
        release.blocks,
        vec![BlockView::Paragraph {
            spans: vec![span("Run the tests for the settings screen.")],
        }]
    );

    let banner = open_demo(&mut shell, "demo-1");
    assert_eq!(banner.kind, IntentKindView::Message);
    assert_eq!(banner.note, None);
    assert_eq!(
        banner.blocks,
        vec![BlockView::Paragraph {
            spans: vec![span("Run the tests for the settings screen.")],
        }]
    );
}

#[test]
fn the_demo_confirms_the_release_notes_understanding_while_open() {
    let mut shell = Shell::new();
    shell.send(Event::Start);
    shell.send(Event::StartDemo);
    open_demo(&mut shell, "demo-9");
    shell.send(Event::Send {
        text: "Confirm it".into(),
    });
    for _ in 0..14 {
        shell.advance(400);
    }
    let waiting = thread_view(&shell).intent.expect("an intent");
    assert_eq!(waiting.kind, IntentKindView::Unconfirmed);
    assert_eq!(waiting.note.as_deref(), Some("Not confirmed yet."));

    shell.advance(400);
    let confirmed = thread_view(&shell).intent.expect("an intent");
    assert_eq!(confirmed.kind, IntentKindView::Understanding);
    assert_eq!(confirmed.note, None);
    assert!(matches!(
        confirmed.blocks.first(),
        Some(BlockView::Heading { spans, .. }) if spans == &[span("Release notes")]
    ));

    let helper = open_demo(&mut shell, "demo-10");
    assert_eq!(helper, confirmed);
}
