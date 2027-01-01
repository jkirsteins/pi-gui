//! Tests for the cards, the question records and the answers.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn card(id: &str, heading: &str, options: &[&str], close: CardClose) -> Card {
    Card {
        id: id.into(),
        thread: "L".into(),
        subtask: Some("TASK-9 Lead".into()),
        from: None,
        heading: heading.into(),
        options: options.iter().map(|o| (*o).to_owned()).collect(),
        close,
    }
}

fn question(index: u32, id: &str, outcome: Option<&str>, sections: &[&str]) -> TranscriptEntry {
    TranscriptEntry {
        index,
        kind: EntryKind::Question,
        text: "Which database?".into(),
        streaming: false,
        question: Some(QuestionEntry {
            id: id.into(),
            subtask: Some("TASK-9 Lead".into()),
            from: None,
            outcome: outcome.map(str::to_owned),
            sections: sections.iter().map(|s| (*s).to_owned()).collect(),
        }),
        images: Vec::new(),
        tool: None,
        worked_ms: None,
        decision: None,
        message_id: None,
    }
}

fn snapshot_with(seq: u32, entries: Vec<TranscriptEntry>, cards: Vec<Card>) -> Message {
    let start = entries.first().map_or(0, |e| e.index);
    Message::StateSnapshot(StateSnapshot {
        seq,
        projects: vec![project("p", "P")],
        threads: vec![
            thread("w", "p", "Work", ThreadStatus::Idle),
            thread("x", "p", "Other", ThreadStatus::Idle),
        ],
        transcript: Some(page("w", start, entries)),
        cards,
        mcp_waits: Vec::new(),
        queue: Vec::new(),
        merge_queue: Vec::new(),
        limits: Vec::new(),
        intent: None,
        workflow: None,
    })
}

fn open(shell: &mut Shell, desktop: &mut FakeDesktop, thread: &str) {
    shell.send(Event::OpenThread {
        thread: thread.into(),
    });
    assert_eq!(
        desktop.read(shell),
        vec![Message::Subscribe {
            thread: Some(thread.into())
        }]
    );
}

fn thread_view(shell: &Shell) -> ThreadView {
    shell.view().thread.expect("a thread is open")
}

fn spans_text(spans: &[SpanView]) -> String {
    spans.iter().map(|s| s.text.as_str()).collect()
}

fn section_page(question: &str, section: u32, offset: u32, total: u32, text: &str) -> Message {
    Message::SectionPage(SectionPage {
        thread: "w".into(),
        question: question.into(),
        section,
        offset,
        total,
        text: text.into(),
    })
}

fn request(question: &str, section: u32, offset: u32) -> Message {
    Message::SectionRequest {
        thread: "w".into(),
        question: question.into(),
        section,
        offset,
    }
}

fn long_text() -> String {
    let mut text = String::from("# Proposal\n\nA paragraph with a \u{fc} in it.\n\n");
    while text.len() < 70_000 {
        text.push_str("Another paragraph of the proposal.\n\n");
    }
    text.truncate(70_000);
    text
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn card_and_question_records_follow_the_desktop_and_sections_load_page_by_page() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    open(&mut shell, &mut desktop, "w");
    let k = card(
        "K",
        "Which database?",
        &["Postgres", "SQLite"],
        CardClose::Dismiss,
    );
    let entries = vec![
        entry(10, EntryKind::User, "go", false),
        question(11, "q1", None, &["Proposal", "Design"]),
        question(12, "q0", Some("Red"), &[""]),
    ];
    shell.deliver(
        &mut desktop,
        &snapshot_with(1, entries.clone(), vec![k.clone()]),
    );
    let view = thread_view(&shell);
    assert_eq!(
        view.card,
        Some(CardView {
            id: "K".into(),
            subtask: Some("TASK-9 Lead".into()),
            from: None,
            heading: "Which database?".into(),
            options: vec!["Postgres".into(), "SQLite".into()],
            ticked: None,
            close_label: "Dismiss".into(),
            pending: false,
            context: None,
        })
    );
    assert_eq!(view.items.len(), 3);
    assert!(matches!(
        &view.items[0],
        ItemView::Message { index: 10, .. }
    ));
    let ItemView::Question {
        outcome, sections, ..
    } = &view.items[1]
    else {
        panic!("a question")
    };
    assert_eq!(*outcome, None);
    assert!(sections[0].loading && !sections[1].loading);
    assert!(matches!(&view.items[2], ItemView::Question { outcome: Some(o), .. } if o == "Red"));
    assert_eq!(desktop.read(&shell), vec![request("q1", 0, 0)]);

    // pages
    let text = long_text();
    let mut cut = 40_000;
    while !text.is_char_boundary(cut) {
        cut += 1;
    }
    let (first, rest) = text.split_at(cut);
    let first_page = section_page("q1", 0, 0, 70_000, first);
    shell.deliver(&mut desktop, &first_page);
    #[allow(
        clippy::cast_possible_truncation,
        reason = "a test text of 70000 bytes"
    )]
    let next = request("q1", 0, first.len() as u32);
    assert_eq!(desktop.read(&shell), vec![next]);
    shell.deliver(&mut desktop, &first_page);
    shell.deliver(
        &mut desktop,
        &Message::SectionPage(SectionPage {
            thread: "x".into(),
            question: "q1".into(),
            section: 0,
            offset: u32::try_from(cut).unwrap(),
            total: 70_000,
            text: "other".into(),
        }),
    );
    shell.deliver(&mut desktop, &section_page("q0", 0, 0, 3, "abc"));
    shell.deliver(&mut desktop, &section_page("q1", 0, 7, 70_000, "zzz"));
    assert!(desktop.read(&shell).is_empty());
    let loading = |shell: &Shell, item: usize, section: usize| -> SectionView {
        match &thread_view(shell).items[item] {
            ItemView::Question { sections, .. } => sections[section].clone(),
            _ => panic!("a question"),
        }
    };
    assert!(loading(&shell, 1, 0).loading);
    shell.deliver(
        &mut desktop,
        &section_page("q1", 0, u32::try_from(cut).unwrap(), 70_000, rest),
    );
    let proposal = loading(&shell, 1, 0);
    assert!(!proposal.loading);
    let blocks = proposal.blocks.clone().expect("blocks");
    assert!(
        matches!(&blocks[0], BlockView::Heading { spans, .. } if spans_text(spans) == "Proposal")
    );
    assert_eq!(blocks, markdown::render(&text, false));
    assert!(desktop.read(&shell).is_empty());

    // Design is asked for once
    shell.send(Event::LoadSection {
        question: "q1".into(),
        section: 1,
    });
    shell.send(Event::LoadSection {
        question: "q1".into(),
        section: 1,
    });
    assert_eq!(desktop.read(&shell), vec![request("q1", 1, 0)]);
    assert!(loading(&shell, 1, 1).loading);

    // a change without cards keeps the card
    let mut plain = change(2, 1);
    plain.threads = vec![thread("w", "p", "Work", ThreadStatus::Running)];
    shell.deliver(&mut desktop, &Message::StateChange(plain));
    assert!(thread_view(&shell).card.is_some());

    // a gap makes the core resync; the new snapshot keeps complete sections
    shell.deliver(&mut desktop, &Message::StateChange(change(9, 8)));
    assert_eq!(
        desktop.read(&shell),
        vec![Message::Subscribe {
            thread: Some("w".into())
        }]
    );
    shell.deliver(
        &mut desktop,
        &snapshot_with(10, entries.clone(), vec![k.clone()]),
    );
    assert!(desktop.read(&shell).is_empty());
    assert_eq!(loading(&shell, 1, 0).blocks, Some(blocks.clone()));
    assert!(!loading(&shell, 1, 1).loading);
    shell.send(Event::LoadSection {
        question: "q1".into(),
        section: 1,
    });
    assert_eq!(desktop.read(&shell), vec![request("q1", 1, 0)]);

    // a change closes the card and the record
    let mut closing = change(11, 10);
    closing.cards = Some(vec![]);
    closing.transcript = Some(page(
        "w",
        10,
        vec![
            entry(10, EntryKind::User, "go", false),
            question(11, "q1", Some("SQLite"), &["Proposal", "Design"]),
            question(12, "q0", Some("Red"), &[""]),
        ],
    ));
    shell.deliver(&mut desktop, &Message::StateChange(closing));
    let view = thread_view(&shell);
    assert!(view.card.is_none());
    assert!(matches!(&view.items[1], ItemView::Question { outcome: Some(o), .. } if o == "SQLite"));
    assert_eq!(loading(&shell, 1, 0).blocks, Some(blocks));
    assert!(desktop.read(&shell).is_empty());

    // another thread and back forgets the text
    open(&mut shell, &mut desktop, "x");
    shell.deliver(
        &mut desktop,
        &snapshot_with(12, entries.clone(), vec![k.clone()]),
    );
    let mut late = change(12, 11);
    late.cards = Some(vec![k.clone()]);
    shell.deliver(&mut desktop, &Message::StateChange(late));
    assert!(thread_view(&shell).card.is_none());
    assert!(thread_view(&shell).items.is_empty());
    assert!(desktop.read(&shell).is_empty());
    open(&mut shell, &mut desktop, "w");
    shell.deliver(&mut desktop, &snapshot_with(13, entries, vec![k]));
    assert_eq!(desktop.read(&shell), vec![request("q1", 0, 0)]);
    assert!(loading(&shell, 1, 0).blocks.is_none());
}

fn cmd(id: &str, thread: &str, action: ThreadAction) -> Message {
    Message::Command {
        id: id.into(),
        thread: thread.into(),
        action,
    }
}

fn card_change(seq: u32, base: u32, cards: Vec<Card>) -> Message {
    let mut c = change(seq, base);
    c.cards = Some(cards);
    Message::StateChange(c)
}

#[test]
fn card_view_id_follows_the_card_when_the_heading_repeats() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    open(&mut shell, &mut desktop, "w");
    let same = |id| card(id, "Approve the design", &["Confirm"], CardClose::Cancel);
    shell.deliver(
        &mut desktop,
        &snapshot_with(
            1,
            vec![entry(0, EntryKind::User, "go", false)],
            vec![same("c1")],
        ),
    );
    assert_eq!(thread_view(&shell).card.unwrap().id, "c1");
    shell.deliver(&mut desktop, &card_change(2, 1, vec![same("c2")]));
    let view = thread_view(&shell).card.unwrap();
    assert_eq!(view.id, "c2");
    assert_eq!(view.heading, "Approve the design");
}

fn result(id: &str, ok: bool, error: Option<&str>) -> Message {
    Message::CommandResult {
        id: id.into(),
        ok,
        error: error.map(str::to_owned),
        thread: None,
        run: None,
    }
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn the_card_answers_with_an_option_text_or_both_and_dismisses() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    open(&mut shell, &mut desktop, "w");
    let choice = |id: &str, close| card(id, "Which database?", &["Postgres", "SQLite"], close);
    let mut running = snapshot_with(1, vec![], vec![choice("K", CardClose::Dismiss)]);
    if let Message::StateSnapshot(s) = &mut running {
        s.threads[0].status = ThreadStatus::Running;
    }
    shell.deliver(&mut desktop, &running);
    let composer = thread_view(&shell).composer;
    assert!(composer.can_send && composer.can_stop);
    assert!(!composer.can_steer && !composer.can_queue);
    shell.send(Event::Steer { text: "x".into() });
    shell.send(Event::Queue { text: "x".into() });
    assert!(desktop.read(&shell).is_empty());

    let ticked = |shell: &Shell| thread_view(shell).card.unwrap().ticked;
    shell.send(Event::TickOption { index: 1 });
    assert_eq!(ticked(&shell), Some(1));
    shell.send(Event::TickOption { index: 1 });
    assert_eq!(ticked(&shell), None);
    shell.send(Event::TickOption { index: 0 });
    shell.send(Event::TickOption { index: 1 });
    assert_eq!(ticked(&shell), Some(1));
    shell.send(Event::TickOption { index: 5 });
    assert_eq!(ticked(&shell), Some(1));

    shell.send(Event::Send {
        text: "keep it small".into(),
    });
    let sent = desktop.read(&shell);
    let first = message_id_sent(&shell);
    assert_eq!(
        sent,
        vec![cmd(
            &first,
            "L",
            ThreadAction::Answer {
                card: "K".into(),
                option: Some(1),
                text: Some("keep it small".into())
            }
        )]
    );
    let view = thread_view(&shell);
    assert_eq!(view.card, None);
    assert!(view.composer.can_steer && view.composer.can_queue);
    shell.send(Event::TickOption { index: 0 });
    shell.send(Event::Send {
        text: "more".into(),
    });
    shell.send(Event::DismissCard);
    assert!(desktop.read(&shell).is_empty());

    shell.deliver(&mut desktop, &result(&first, true, None));
    shell.deliver(
        &mut desktop,
        &card_change(2, 1, vec![choice("K2", CardClose::Dismiss)]),
    );
    let view = thread_view(&shell).card.unwrap();
    assert!(!view.pending && view.ticked.is_none());

    shell.send(Event::Send { text: "   ".into() });
    assert!(desktop.read(&shell).is_empty());
    shell.send(Event::Send {
        text: "Use the cache".into(),
    });
    let sent = desktop.read(&shell);
    let second = message_id_sent(&shell);
    assert_eq!(
        sent,
        vec![cmd(
            &second,
            "L",
            ThreadAction::Answer {
                card: "K2".into(),
                option: None,
                text: Some("Use the cache".into())
            }
        )]
    );
    shell.deliver(&mut desktop, &result(&second, true, None));

    shell.deliver(
        &mut desktop,
        &card_change(3, 2, vec![choice("K3", CardClose::Dismiss)]),
    );
    shell.send(Event::TickOption { index: 0 });
    shell.send(Event::Send {
        text: String::new(),
    });
    let sent = desktop.read(&shell);
    let third = message_id_sent(&shell);
    assert_eq!(
        sent,
        vec![cmd(
            &third,
            "L",
            ThreadAction::Answer {
                card: "K3".into(),
                option: Some(0),
                text: None
            }
        )]
    );
    shell.deliver(&mut desktop, &result(&third, true, None));

    shell.deliver(
        &mut desktop,
        &card_change(4, 3, vec![choice("K4", CardClose::Dismiss)]),
    );
    shell.send(Event::DismissCard);
    assert_eq!(
        desktop.read(&shell),
        vec![cmd("c1", "L", ThreadAction::Dismiss { card: "K4".into() })]
    );
    shell.deliver(
        &mut desktop,
        &result("c1", false, Some("Answered on the desktop: SQLite")),
    );
    shell.deliver(&mut desktop, &card_change(5, 4, vec![]));
    let view = thread_view(&shell);
    assert_eq!(
        view.composer.error.as_deref(),
        Some("Answered on the desktop: SQLite")
    );
    assert!(view.card.is_none());
    assert!(desktop.read(&shell).is_empty());

    shell.deliver(
        &mut desktop,
        &card_change(6, 5, vec![choice("K5", CardClose::Dismiss)]),
    );
    shell.send(Event::DismissCard);
    assert_eq!(desktop.read(&shell).len(), 1);
    shell.presence(false);
    assert_eq!(
        thread_view(&shell).composer.error.as_deref(),
        Some("Not confirmed: the connection was lost.")
    );
    shell.send(Event::DismissCard);
    assert!(shell.view().stale);
    assert!(desktop.read(&shell).is_empty());
}

#[test]
fn a_sub_thread_card_and_its_record_show_the_raising_threads_label() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    open(&mut shell, &mut desktop, "w");
    let raised = Card {
        id: "q1".into(),
        thread: "r".into(),
        subtask: None,
        from: Some("Reviewer".into()),
        heading: "Allow a forced git command?".into(),
        options: vec!["Allow once".into(), "Refuse".into()],
        close: CardClose::Dismiss,
    };
    let labelled = |id: &str, from: Option<&str>| TranscriptEntry {
        index: if id == "q1" { 11 } else { 12 },
        kind: EntryKind::Question,
        text: "Allow a forced git command?".into(),
        streaming: false,
        question: Some(QuestionEntry {
            id: id.into(),
            subtask: None,
            from: from.map(str::to_owned),
            outcome: None,
            sections: vec![],
        }),
        images: Vec::new(),
        tool: None,
        worked_ms: None,
        decision: None,
        message_id: None,
    };
    shell.deliver(
        &mut desktop,
        &snapshot_with(
            1,
            vec![
                entry(10, EntryKind::User, "go", false),
                labelled("q1", Some("Reviewer")),
            ],
            vec![raised],
        ),
    );
    let view = thread_view(&shell);
    let card = view.card.expect("a card");
    assert_eq!(card.id, "q1");
    assert_eq!(card.from.as_deref(), Some("Reviewer"));
    assert_eq!(card.subtask, None);
    assert!(matches!(
        &view.items[1],
        ItemView::Question { index: 11, from: Some(from), .. } if from == "Reviewer"
    ));
    desktop.read(&shell);

    shell.send(Event::TickOption { index: 0 });
    shell.send(Event::Send {
        text: String::new(),
    });
    let sent = desktop.read(&shell);
    let answer = message_id_sent(&shell);
    assert_eq!(
        sent,
        vec![cmd(
            &answer,
            "r",
            ThreadAction::Answer {
                card: "q1".into(),
                option: Some(0),
                text: None
            }
        )]
    );
    shell.deliver(&mut desktop, &result(&answer, true, None));

    let mut next = change(2, 1);
    next.cards = Some(vec![Card {
        from: None,
        id: "q2".into(),
        ..card_for("q2")
    }]);
    next.transcript = Some(page(
        "w",
        10,
        vec![
            entry(10, EntryKind::User, "go", false),
            labelled("q1", Some("Reviewer")),
            labelled("q2", None),
        ],
    ));
    shell.deliver(&mut desktop, &Message::StateChange(next));
    let view = thread_view(&shell);
    assert_eq!(view.card.expect("a card").from, None);
    assert!(matches!(
        &view.items[2],
        ItemView::Question {
            index: 12,
            from: None,
            ..
        }
    ));
}

fn card_for(id: &str) -> Card {
    card(
        id,
        "Allow a forced git command?",
        &["Allow once"],
        CardClose::Dismiss,
    )
}

fn fifty() -> Vec<TranscriptEntry> {
    (0..50)
        .map(|i| entry(i, EntryKind::Assistant, "text", false))
        .collect()
}

fn geometry(shell: &mut Shell, top: u32, bottom: u32, content: u32) {
    shell.send(Event::TranscriptGeometry {
        top,
        bottom,
        content,
    });
}

#[test]
fn the_card_points_at_its_record_and_show_context_leaves_the_bottom() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    open(&mut shell, &mut desktop, "w");
    shell.deliver(&mut desktop, &snapshot_with(1, fifty(), Vec::new()));
    geometry(&mut shell, 1200, 2000, 2000);

    let c1 = card("c1", "Which database?", &["Postgres"], CardClose::Dismiss);
    let mut update = change(2, 1);
    update.transcript = Some(page("w", 50, vec![question(50, "c1", None, &[""])]));
    update.cards = Some(vec![c1.clone()]);
    shell.deliver(&mut desktop, &Message::StateChange(update));
    assert_eq!(thread_view(&shell).card.unwrap().context, Some(50));

    let before = thread_view(&shell).scroll;
    shell.send(Event::ShowCardContext);
    let after = thread_view(&shell).scroll;
    assert_eq!(after.to_context, before.to_context + 1);
    geometry(&mut shell, 1200, 2000, 2400);
    assert_eq!(thread_view(&shell).scroll.to_bottom, before.to_bottom);

    let mut bare = fifty();
    bare.push(question(50, "c1", None, &[]));
    shell.deliver(&mut desktop, &snapshot_with(3, bare, vec![c1.clone()]));
    assert_eq!(thread_view(&shell).card.unwrap().context, None);
    let held = thread_view(&shell).scroll.to_context;
    shell.send(Event::ShowCardContext);
    assert_eq!(thread_view(&shell).scroll.to_context, held);

    let mut other = fifty();
    other.push(question(50, "c2", None, &[""]));
    shell.deliver(&mut desktop, &snapshot_with(4, other, vec![c1]));
    assert_eq!(thread_view(&shell).card.unwrap().context, None);
}
