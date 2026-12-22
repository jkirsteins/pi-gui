//! Tests for starting a thread from the phone and for project icons.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn offering(id: &str, worktree: bool, task_kind: bool, icon: Option<&str>) -> Project {
    Project {
        offers_worktree: worktree,
        offers_task_kind: task_kind,
        icon: icon.map(str::to_owned),
        ..project(id, id)
    }
}

fn starts(desktop: &mut FakeDesktop, shell: &Shell) -> Vec<Message> {
    desktop
        .read(shell)
        .into_iter()
        .filter(|m| matches!(m, Message::StartThread { .. }))
        .collect()
}

fn start_event(project: &str, worktree: bool, plan: bool, text: &str) -> Event {
    Event::StartThread {
        project: project.into(),
        worktree,
        plan,
        text: text.into(),
    }
}

fn start_message(
    id: &str,
    project: &str,
    environment: StartEnvironment,
    kind: StartKind,
    text: &str,
) -> Message {
    Message::StartThread {
        id: id.into(),
        project: project.into(),
        environment,
        kind,
        text: text.into(),
        model: None,
        thinking_level: None,
        attachments: Vec::new(),
    }
}

fn result(id: &str, error: Option<&str>, thread: Option<&str>) -> Message {
    Message::CommandResult {
        id: id.into(),
        ok: error.is_none(),
        error: error.map(str::to_owned),
        thread: thread.map(str::to_owned),
    }
}

fn first_snapshot() -> Message {
    snapshot(
        1,
        vec![
            offering("P1", true, true, Some("aaa")),
            offering("P2", true, false, None),
            offering("P3", false, false, None),
        ],
        vec![thread("P1:t", "P1", "Old", ThreadStatus::Idle)],
        None,
    )
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn a_start_sends_the_choices_and_opens_the_new_thread() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &first_snapshot());

    let view = shell.view();
    let new_thread = &view.new_thread;
    assert!(new_thread.available && !new_thread.pending && new_thread.error.is_none());
    let listed: Vec<_> = new_thread
        .projects
        .iter()
        .map(|p| (p.id.as_str(), p.worktree, p.task_kind, p.icon.clone()))
        .collect();
    assert_eq!(
        listed,
        vec![
            ("P1", true, true, Some("icon:P1:aaa".to_owned())),
            ("P2", true, false, None),
            ("P3", false, false, None),
        ]
    );
    assert_eq!(view.projects.len(), 1);
    assert_eq!(view.projects[0].id, "P1");
    assert_eq!(view.projects[0].icon.as_deref(), Some("icon:P1:aaa"));

    shell.send(start_event("P1", true, true, "Build it"));
    shell.send(start_event("P1", false, false, "Again"));
    assert_eq!(
        starts(&mut desktop, &shell),
        vec![start_message(
            "c1",
            "P1",
            StartEnvironment::Worktree,
            StartKind::Plan,
            "Build it"
        )]
    );
    assert!(shell.view().new_thread.pending);

    shell.deliver(&mut desktop, &result("c1", None, Some("P1:s9")));
    let mut added = change(2, 1);
    added.threads = vec![thread("P1:s9", "P1", "Build it", ThreadStatus::Idle)];
    shell.deliver(&mut desktop, &Message::StateChange(added));
    assert!(desktop.read(&shell).contains(&Message::Subscribe {
        thread: Some("P1:s9".into())
    }));
    let view = shell.view();
    assert!(!view.new_thread.pending);
    assert_eq!(view.thread.expect("the new thread is open").id, "P1:s9");

    shell.send(start_event("P2", true, true, "Two"));
    assert_eq!(
        starts(&mut desktop, &shell),
        vec![start_message(
            "c2",
            "P2",
            StartEnvironment::Worktree,
            StartKind::Spec,
            "Two"
        )]
    );
    shell.deliver(&mut desktop, &result("c2", None, None));
    shell.send(start_event("P3", true, false, "Three"));
    assert_eq!(
        starts(&mut desktop, &shell),
        vec![start_message(
            "c3",
            "P3",
            StartEnvironment::Local,
            StartKind::Spec,
            "Three"
        )]
    );
    shell.deliver(&mut desktop, &result("c3", None, None));

    shell.send(start_event("P1", true, false, "  "));
    shell.send(start_event("nope", true, false, "Hi"));
    assert!(starts(&mut desktop, &shell).is_empty());

    shell.presence(false);
    let view = shell.view();
    assert!(!view.new_thread.available);
    assert_eq!(
        view.new_thread.projects[0].icon.as_deref(),
        Some("icon:P1:aaa")
    );
    shell.send(start_event("P1", true, false, "Offline"));
    assert!(starts(&mut desktop, &shell).is_empty());

    let mut old = FakeDesktop::new();
    old.versions = VersionRange { min: 1, max: 3 };
    let mut shell = paired_online(&mut old);
    shell.deliver(&mut old, &first_snapshot());
    let view = shell.view();
    assert!(!view.new_thread.available);
    assert!(view.new_thread.projects.iter().all(|p| p.icon.is_none()));
    shell.send(start_event("P1", true, false, "Hi"));
    assert!(starts(&mut old, &shell).is_empty());
}

#[test]
fn a_refused_start_shows_the_error_and_opens_nothing() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &first_snapshot());

    shell.send(start_event("P1", false, false, "Hi"));
    assert_eq!(starts(&mut desktop, &shell).len(), 1);
    shell.deliver(&mut desktop, &result("c1", Some("Unknown project"), None));
    let view = shell.view();
    assert_eq!(view.new_thread.error.as_deref(), Some("Unknown project"));
    assert!(!view.new_thread.pending && view.thread.is_none());
    assert!(
        desktop
            .read(&shell)
            .iter()
            .all(|m| !matches!(m, Message::Subscribe { .. }))
    );

    shell.send(start_event("P1", false, false, "Hi"));
    let view = shell.view();
    assert!(view.new_thread.pending && view.new_thread.error.is_none());
    shell.presence(false);
    let view = shell.view();
    assert!(!view.new_thread.pending);
    assert_eq!(
        view.new_thread.error.as_deref(),
        Some("Not confirmed: the connection was lost.")
    );
}

fn icon(project: &str, icon: &str) -> ImageSource {
    ImageSource::ProjectIcon {
        project: project.into(),
        icon: icon.into(),
    }
}

fn icon_page(project: &str, id: &str, offset: u32, total: u32, bytes: &[u8]) -> Message {
    Message::ImagePage(ImagePage {
        thread: String::new(),
        image: icon(project, id),
        offset,
        total,
        data: data_encoding::BASE64.encode(bytes),
        attempt: 1,
    })
}

fn icon_requests(desktop: &mut FakeDesktop, shell: &Shell) -> Vec<(ImageSource, u32, u32)> {
    desktop
        .read(shell)
        .into_iter()
        .filter_map(|m| match m {
            Message::ImageRequest {
                thread,
                image,
                offset,
                attempt,
            } => {
                assert_eq!(thread, "");
                Some((image, offset, attempt))
            }
            _ => None,
        })
        .collect()
}

fn icon_state(shell: &Shell, key: &str) -> Option<ImageStateView> {
    shell
        .view()
        .icons
        .into_iter()
        .find(|i| i.key == key)
        .map(|i| i.state)
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn project_icons_load_in_pages_and_survive_thread_switches() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(
        &mut desktop,
        &snapshot(
            1,
            vec![
                offering("P1", false, false, Some("aaa")),
                offering("P2", false, false, Some("bbb")),
            ],
            vec![thread("T", "P1", "T", ThreadStatus::Idle)],
            None,
        ),
    );
    let view = shell.view();
    assert_eq!(view.projects[0].icon.as_deref(), Some("icon:P1:aaa"));
    assert_eq!(
        view.new_thread.projects[0].icon.as_deref(),
        Some("icon:P1:aaa")
    );

    shell.send(Event::LoadImage {
        key: "icon:P1:aaa".into(),
    });
    assert_eq!(
        icon_requests(&mut desktop, &shell),
        vec![(icon("P1", "aaa"), 0, 1)]
    );
    assert_eq!(
        icon_state(&shell, "icon:P1:aaa"),
        Some(ImageStateView::Loading)
    );

    let bytes: Vec<u8> = (0..60_000u32).map(|i| (i % 251) as u8).collect();
    shell.send(Event::OpenThread { thread: "T".into() });
    shell.deliver(
        &mut desktop,
        &icon_page("P1", "aaa", 0, 60_000, &bytes[..48_000]),
    );
    shell.send(Event::CloseThread);
    let asked = icon_requests(&mut desktop, &shell);
    assert!(asked.contains(&(icon("P1", "aaa"), 48_000, 1)), "{asked:?}");
    shell.deliver(
        &mut desktop,
        &icon_page("P1", "aaa", 48_000, 60_000, &bytes[48_000..]),
    );
    assert_eq!(shell.images.len(), 1);
    assert_eq!(shell.images[0].key, "icon:P1:aaa");
    assert_eq!(shell.images[0].bytes, bytes);
    assert_eq!(
        icon_state(&shell, "icon:P1:aaa"),
        Some(ImageStateView::Ready)
    );

    shell.send(Event::LoadImage {
        key: "icon:P2:bbb".into(),
    });
    assert_eq!(
        icon_requests(&mut desktop, &shell),
        vec![(icon("P2", "bbb"), 0, 2)]
    );
    shell.deliver(
        &mut desktop,
        &Message::ImageMissing {
            thread: String::new(),
            image: icon("P2", "bbb"),
            offset: 0,
            attempt: 2,
        },
    );
    shell.send(Event::LoadImage {
        key: "icon:P1:old".into(),
    });
    assert!(icon_requests(&mut desktop, &shell).is_empty());
    for key in ["icon:P2:bbb", "icon:P1:old"] {
        assert!(
            matches!(icon_state(&shell, key), Some(ImageStateView::Failed { .. })),
            "{key}"
        );
    }
    assert_eq!(
        icon_state(&shell, "icon:P1:aaa"),
        Some(ImageStateView::Ready)
    );

    shell.send(Event::LoadImage {
        key: "icon:P1:aaa".into(),
    });
    assert_eq!(icon_requests(&mut desktop, &shell).len(), 1);
    shell.closed(1006);
    shell.advance(500);
    let mut older = desktop.restarted();
    older.versions = VersionRange { min: 1, max: 3 };
    assert_eq!(shell.connect_and_handshake(&mut older), Ok(false));
    older.read(&shell);
    shell.deliver(
        &mut older,
        &snapshot(
            1,
            vec![offering("P1", false, false, Some("aaa"))],
            vec![thread("T", "P1", "T", ThreadStatus::Idle)],
            None,
        ),
    );
    assert!(icon_requests(&mut older, &shell).is_empty());
    assert!(matches!(
        icon_state(&shell, "icon:P1:aaa"),
        Some(ImageStateView::Failed { .. })
    ));
}
