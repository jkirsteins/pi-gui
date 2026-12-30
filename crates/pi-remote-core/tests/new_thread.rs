//! Tests for starting a thread from the phone and for project icons.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn offering(id: &str, worktree: bool, process: bool, icon: Option<&str>) -> Project {
    Project {
        offers_worktree: worktree,
        offers_process: process,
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

fn start_event(project: &str, worktree: bool, freeform: bool, text: &str) -> Event {
    Event::StartThread {
        project: project.into(),
        worktree,
        freeform,
        text: text.into(),
        provider: None,
        model: None,
        thinking_level: None,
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
        run: None,
    }
}

fn start_ids(shell: &Shell) -> Vec<String> {
    shell
        .log
        .randoms
        .iter()
        .filter(|(len, _)| *len == 16)
        .map(|(_, bytes)| format!("s-{}", data_encoding::BASE64URL_NOPAD.encode(bytes)))
        .collect()
}

fn start_id(shell: &Shell) -> String {
    start_ids(shell).pop().expect("a start id was requested")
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
        .map(|p| (p.id.as_str(), p.worktree, p.process, p.icon.clone()))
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
    let one = start_id(&shell);
    assert_eq!(start_ids(&shell).len(), 1);
    assert_eq!(
        starts(&mut desktop, &shell),
        vec![start_message(
            &one,
            "P1",
            StartEnvironment::Worktree,
            StartKind::Freeform,
            "Build it"
        )]
    );
    assert!(shell.view().new_thread.pending);

    shell.deliver(&mut desktop, &result(&one, None, Some("P1:s9")));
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
    let two = start_id(&shell);
    assert_eq!(
        starts(&mut desktop, &shell),
        vec![start_message(
            &two,
            "P2",
            StartEnvironment::Worktree,
            StartKind::Lifecycle,
            "Two"
        )]
    );
    shell.deliver(&mut desktop, &result(&two, None, None));
    shell.send(start_event("P3", true, false, "Three"));
    let three = start_id(&shell);
    assert_eq!(
        starts(&mut desktop, &shell),
        vec![start_message(
            &three,
            "P3",
            StartEnvironment::Local,
            StartKind::Lifecycle,
            "Three"
        )]
    );
    shell.deliver(&mut desktop, &result(&three, None, None));
    assert!(one != two && two != three && one != three);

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
    let id = start_id(&shell);
    shell.deliver(&mut desktop, &result(&id, Some("Unknown project"), None));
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
                ..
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
    assert!(shell.images.iter().all(|piece| piece.key == "icon:P1:aaa"));
    let pieces: Vec<u8> = shell
        .images
        .iter()
        .flat_map(|piece| piece.bytes.clone())
        .collect();
    assert_eq!(pieces, bytes);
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

fn options(project: &str) -> Message {
    let model = |id: &str, label: &str| ModelChoice {
        provider: "anthropic".into(),
        model: id.into(),
        label: label.into(),
    };
    Message::NewThreadOptions {
        project: project.into(),
        models: vec![model("claude-x", "Claude X"), model("claude-b", "Claude B")],
        default_model: Some(ModelRef {
            provider: "anthropic".into(),
            model: "claude-x".into(),
        }),
        thinking_levels: vec!["low".into(), "high".into()],
        default_thinking_level: Some("high".into()),
    }
}

fn options_requests(desktop: &mut FakeDesktop, shell: &Shell) -> Vec<String> {
    desktop
        .read(shell)
        .into_iter()
        .filter_map(|m| match m {
            Message::NewThreadOptionsRequest { project } => Some(project),
            _ => None,
        })
        .collect()
}

fn two_projects() -> Message {
    snapshot(
        1,
        vec![
            offering("P1", true, true, None),
            offering("P2", true, false, None),
        ],
        vec![thread("P1:t", "P1", "Old", ThreadStatus::Idle)],
        None,
    )
}

#[test]
fn new_thread_options_follow_the_chosen_project() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &two_projects());
    desktop.read(&shell);
    assert!(shell.view().new_thread.models.is_empty());

    shell.send(Event::NewThreadProject {
        project: "P1".into(),
    });
    assert_eq!(options_requests(&mut desktop, &shell), vec!["P1"]);
    shell.deliver(&mut desktop, &options("P1"));
    let view = shell.view().new_thread;
    let listed: Vec<_> = view
        .models
        .iter()
        .map(|m| (m.model.as_str(), m.label.as_str(), m.is_default))
        .collect();
    assert_eq!(
        listed,
        vec![
            ("claude-x", "Claude X", true),
            ("claude-b", "Claude B", false)
        ]
    );
    assert_eq!(view.thinking_levels, vec!["low", "high"]);
    assert_eq!(view.default_thinking_level.as_deref(), Some("high"));
    assert!(view.can_attach);

    shell.send(Event::NewThreadProject {
        project: "P2".into(),
    });
    assert_eq!(options_requests(&mut desktop, &shell), vec!["P2"]);
    shell.deliver(&mut desktop, &options("P1"));
    let view = shell.view().new_thread;
    assert!(view.models.is_empty() && view.thinking_levels.is_empty());
    assert!(view.default_thinking_level.is_none());

    let mut old = FakeDesktop::new();
    old.versions = VersionRange { min: 1, max: 5 };
    let mut shell = paired_online(&mut old);
    shell.deliver(&mut old, &two_projects());
    old.read(&shell);
    shell.send(Event::NewThreadProject {
        project: "P1".into(),
    });
    assert!(options_requests(&mut old, &shell).is_empty());
    let view = shell.view().new_thread;
    assert!(view.models.is_empty() && view.thinking_levels.is_empty() && !view.can_attach);
}

fn attached(shell: &Shell) -> Vec<String> {
    shell
        .view()
        .new_thread
        .attachments
        .into_iter()
        .map(|a| a.name)
        .collect()
}

fn paced(shell: &mut Shell, desktop: &mut FakeDesktop) -> Vec<Message> {
    shell.advance(50);
    desktop.read(shell)
}

fn upload_ok(shell: &mut Shell, desktop: &mut FakeDesktop, upload: &str) {
    shell.deliver(
        desktop,
        &Message::UploadResult {
            upload: upload.into(),
            ok: true,
            error: None,
        },
    );
}

fn attach_new(shell: &mut Shell, kind: AttachKind, name: &str, len: usize) {
    shell.send(Event::AttachToNewThread {
        kind,
        name: name.into(),
        bytes: vec![7; len],
    });
}

#[allow(
    clippy::too_many_lines,
    reason = "one end-to-end scenario, read top to bottom"
)]
#[test]
fn a_start_with_attachments_uploads_them_and_then_starts_with_the_picks() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &two_projects());
    shell.send(Event::OpenThread {
        thread: "P1:t".into(),
    });
    shell.send(Event::NewThreadProject {
        project: "P1".into(),
    });
    desktop.read(&shell);
    attach_new(&mut shell, AttachKind::Image, "a.png", 3);
    attach_new(&mut shell, AttachKind::File, "n.txt", 60_000);
    attach_new(&mut shell, AttachKind::File, "x.txt", 5);
    shell.send(Event::RemoveNewThreadAttachment { id: 3 });
    assert_eq!(attached(&shell), ["a.png", "n.txt"]);
    assert!(
        shell
            .view()
            .thread
            .expect("a thread is open")
            .composer
            .attachments
            .is_empty()
    );

    let pick = Event::StartThread {
        project: "P1".into(),
        worktree: false,
        freeform: false,
        text: String::new(),
        provider: Some("anthropic".into()),
        model: Some("claude-b".into()),
        thinking_level: Some("low".into()),
    };
    shell.send(pick.clone());
    let x = start_id(&shell);
    let first = paced(&mut shell, &mut desktop);
    assert_eq!(
        first,
        vec![Message::UploadStart {
            upload: format!("{x}-0"),
            command: x.clone(),
            thread: None,
            kind: UploadKind::Image,
            name: "a.png".into(),
            size: 3,
        }]
    );
    assert_eq!(
        paced(&mut shell, &mut desktop),
        vec![Message::UploadChunk {
            upload: format!("{x}-0"),
            offset: 0,
            data: data_encoding::BASE64.encode(&[7; 3]),
        }]
    );
    let view = shell.view().new_thread;
    assert!(view.pending);
    let upload = view.upload.expect("an upload runs");
    assert_eq!((upload.current, upload.count), (1, 2));

    upload_ok(&mut shell, &mut desktop, &format!("{x}-0"));
    let mut seen = Vec::new();
    for _ in 0..6 {
        seen.extend(paced(&mut shell, &mut desktop));
        if seen
            .iter()
            .filter(|m| matches!(m, Message::UploadChunk { .. }))
            .count()
            == 2
        {
            break;
        }
    }
    assert!(
        matches!(&seen[0], Message::UploadStart { upload, thread: None, kind: UploadKind::File, .. } if *upload == format!("{x}-1"))
    );
    assert_eq!(seen.len(), 3);
    assert!(starts(&mut desktop, &shell).is_empty());
    upload_ok(&mut shell, &mut desktop, &format!("{x}-1"));
    assert_eq!(
        starts(&mut desktop, &shell),
        vec![Message::StartThread {
            id: x.clone(),
            project: "P1".into(),
            environment: StartEnvironment::Local,
            kind: StartKind::Lifecycle,
            text: String::new(),
            model: Some(ModelRef {
                provider: "anthropic".into(),
                model: "claude-b".into()
            }),
            thinking_level: Some("low".into()),
            attachments: vec![format!("{x}-0"), format!("{x}-1")],
        }]
    );
    shell.deliver(&mut desktop, &result(&x, None, Some("P1:s9")));
    let mut added = change(2, 1);
    added.threads = vec![thread("P1:s9", "P1", "Build it", ThreadStatus::Idle)];
    shell.deliver(&mut desktop, &Message::StateChange(added));
    let view = shell.view();
    assert_eq!(view.thread.expect("the new thread is open").id, "P1:s9");
    assert!(view.new_thread.attachments.is_empty() && view.new_thread.upload.is_none());
    assert!(!view.new_thread.pending);

    attach_new(&mut shell, AttachKind::File, "big.txt", 10);
    shell.send(pick.clone());
    let y = start_id(&shell);
    assert!(x != y);
    desktop.read(&shell);
    paced(&mut shell, &mut desktop);
    shell.deliver(
        &mut desktop,
        &Message::UploadResult {
            upload: format!("{y}-0"),
            ok: false,
            error: Some("big.txt: File is larger than 25 MB.".into()),
        },
    );
    assert!(starts(&mut desktop, &shell).is_empty());
    let view = shell.view().new_thread;
    assert!(!view.pending);
    assert_eq!(
        view.error.as_deref(),
        Some("big.txt: File is larger than 25 MB.")
    );
    assert_eq!(attached(&shell), ["big.txt"]);

    shell.send(pick);
    desktop.read(&shell);
    shell.closed(1006);
    let view = shell.view().new_thread;
    assert!(!view.pending);
    assert_eq!(
        view.error.as_deref(),
        Some("Not sent: the connection was lost.")
    );
    assert_eq!(attached(&shell), ["big.txt"]);

    let mut old = FakeDesktop::new();
    old.versions = VersionRange { min: 1, max: 5 };
    let mut shell = paired_online(&mut old);
    shell.deliver(&mut old, &two_projects());
    shell.send(Event::StartThread {
        project: "P1".into(),
        worktree: false,
        freeform: false,
        text: "Hi".into(),
        provider: Some("anthropic".into()),
        model: Some("claude-b".into()),
        thinking_level: Some("low".into()),
    });
    assert_eq!(
        starts(&mut old, &shell),
        vec![start_message(
            &start_id(&shell),
            "P1",
            StartEnvironment::Local,
            StartKind::Lifecycle,
            "Hi"
        )]
    );
}

#[test]
fn an_older_desktop_on_reconnect_hides_earlier_new_thread_options() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &two_projects());
    shell.send(Event::NewThreadProject {
        project: "P1".into(),
    });
    desktop.read(&shell);
    shell.deliver(&mut desktop, &options("P1"));
    assert_eq!(shell.view().new_thread.models.len(), 2);

    shell.closed(1006);
    shell.advance(500);
    let mut old = desktop.restarted();
    old.versions = VersionRange { min: 1, max: 5 };
    assert_eq!(shell.connect_and_handshake(&mut old), Ok(false));
    old.read(&shell);
    shell.deliver(&mut old, &two_projects());
    let view = shell.view().new_thread;
    assert!(view.models.is_empty() && view.thinking_levels.is_empty());
    assert!(view.default_thinking_level.is_none() && !view.can_attach);
}

fn pick_both(shell: &mut Shell) {
    shell.send(Event::PickNewThreadModel {
        provider: Some("anthropic".into()),
        model: Some("claude-b".into()),
    });
    shell.send(Event::PickNewThreadThinking {
        level: Some("low".into()),
    });
}

fn picks(shell: &Shell) -> (Option<String>, Option<String>) {
    let view = shell.view().new_thread;
    (
        view.picked_model.map(|m| m.model),
        view.picked_thinking_level,
    )
}

fn reconnect(shell: &mut Shell, desktop: &FakeDesktop, max: u16) -> FakeDesktop {
    shell.closed(1006);
    shell.advance(500);
    let mut next = desktop.restarted();
    next.versions = VersionRange { min: 1, max };
    assert_eq!(shell.connect_and_handshake(&mut next), Ok(false));
    next.read(shell);
    shell.deliver(&mut next, &two_projects());
    next
}

#[test]
fn new_thread_picks_survive_a_disconnect_and_reset_on_project_change_or_older_desktop() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &two_projects());
    shell.send(Event::NewThreadProject {
        project: "P1".into(),
    });
    desktop.read(&shell);
    shell.deliver(&mut desktop, &options("P1"));
    pick_both(&mut shell);
    assert_eq!(picks(&shell), (Some("claude-b".into()), Some("low".into())));

    shell.closed(1006);
    assert_eq!(picks(&shell), (None, None));
    shell.advance(500);
    let mut again = desktop.restarted();
    assert_eq!(shell.connect_and_handshake(&mut again), Ok(false));
    again.read(&shell);
    shell.deliver(&mut again, &two_projects());
    assert_eq!(picks(&shell), (Some("claude-b".into()), Some("low".into())));

    shell.send(Event::NewThreadProject {
        project: "P2".into(),
    });
    shell.send(Event::NewThreadProject {
        project: "P1".into(),
    });
    again.read(&shell);
    shell.deliver(&mut again, &options("P1"));
    assert_eq!(picks(&shell), (None, None));

    pick_both(&mut shell);
    assert_eq!(picks(&shell), (Some("claude-b".into()), Some("low".into())));
    let old = reconnect(&mut shell, &again, 5);
    let _ = reconnect(&mut shell, &old, 6);
    assert_eq!(picks(&shell), (None, None));
}

#[test]
fn an_older_desktop_refuses_new_thread_drafts_with_a_reason() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &two_projects());
    shell.send(Event::NewThreadProject {
        project: "P1".into(),
    });
    attach_new(&mut shell, AttachKind::File, "n.txt", 5);
    let mut old = reconnect(&mut shell, &desktop, 5);

    shell.send(start_event("P1", false, false, "Hi"));
    assert!(starts(&mut old, &shell).is_empty());
    let view = shell.view().new_thread;
    assert_eq!(
        view.error.as_deref(),
        Some(
            "This desktop cannot take attachments for a new thread. Update the desktop app, or remove the attachments to start."
        )
    );
    assert!(!view.pending);
    assert_eq!(attached(&shell), ["n.txt"]);

    let id = shell.view().new_thread.attachments[0].id;
    shell.send(Event::RemoveNewThreadAttachment { id });
    shell.send(start_event("P1", false, false, "Hi"));
    assert_eq!(
        starts(&mut old, &shell),
        vec![start_message(
            &start_id(&shell),
            "P1",
            StartEnvironment::Local,
            StartKind::Lifecycle,
            "Hi"
        )]
    );
}

#[test]
fn a_project_chosen_while_resyncing_gets_its_options_after_the_snapshot() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &two_projects());
    shell.send(Event::NewThreadProject {
        project: "P1".into(),
    });
    desktop.read(&shell);
    shell.deliver(&mut desktop, &options("P1"));

    shell.closed(1006);
    shell.advance(500);
    let mut next = desktop.restarted();
    assert_eq!(shell.connect_and_handshake(&mut next), Ok(false));
    next.read(&shell);
    shell.send(Event::NewThreadProject {
        project: "P2".into(),
    });
    assert!(options_requests(&mut next, &shell).is_empty());

    shell.deliver(&mut next, &two_projects());
    assert_eq!(options_requests(&mut next, &shell), vec!["P2"]);
    shell.deliver(&mut next, &options("P2"));
    assert_eq!(shell.view().new_thread.models.len(), 2);

    shell.deliver(&mut next, &two_projects());
    assert!(options_requests(&mut next, &shell).is_empty());
}

const NOT_CONFIRMED: &str = "Not confirmed: the connection was lost.";

fn pending_start(desktop: &mut FakeDesktop) -> (Shell, String) {
    let mut shell = paired_online(desktop);
    shell.deliver(desktop, &first_snapshot());
    shell.send(start_event("P1", false, false, "Hi"));
    let id = start_id(&shell);
    assert_eq!(starts(desktop, &shell).len(), 1);
    (shell, id)
}

fn gave_up(shell: &Shell) {
    let view = shell.view().new_thread;
    assert!(!view.pending);
    assert_eq!(view.error.as_deref(), Some(NOT_CONFIRMED));
}

#[test]
fn a_start_pending_at_a_connection_loss_is_sent_again_with_the_same_id() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &first_snapshot());
    attach_new(&mut shell, AttachKind::Image, "a.png", 3);
    shell.send(start_event("P1", false, false, "Hi"));
    let x = start_id(&shell);
    paced(&mut shell, &mut desktop);
    paced(&mut shell, &mut desktop);
    upload_ok(&mut shell, &mut desktop, &format!("{x}-0"));
    let first = starts(&mut desktop, &shell);
    let mut expected = start_message(
        &x,
        "P1",
        StartEnvironment::Local,
        StartKind::Lifecycle,
        "Hi",
    );
    if let Message::StartThread { attachments, .. } = &mut expected {
        *attachments = vec![format!("{x}-0")];
    }
    assert_eq!(first, vec![expected.clone()]);

    shell.presence(false);
    let view = shell.view().new_thread;
    assert!(view.pending && view.error.is_none());

    shell.presence(true);
    shell.handshake(&mut desktop).expect("accepted");
    let seen = desktop.read(&shell);
    assert_eq!(
        seen.iter()
            .filter(|m| matches!(m, Message::StartThread { .. }))
            .collect::<Vec<_>>(),
        vec![&expected]
    );
    assert!(
        seen.iter()
            .all(|m| !matches!(m, Message::UploadStart { .. }))
    );

    shell.closed(1006);
    shell.advance(60_000);
    assert_eq!(shell.connect_and_handshake(&mut desktop), Ok(false));
    let view = shell.view().new_thread;
    assert!(view.pending && view.error.is_none());
    assert_eq!(
        desktop
            .read(&shell)
            .into_iter()
            .filter(|m| matches!(m, Message::StartThread { .. }))
            .collect::<Vec<_>>(),
        vec![expected]
    );

    shell.deliver(&mut desktop, &first_snapshot());
    shell.deliver(&mut desktop, &result(&x, None, Some("P1:s9")));
    let mut added = change(2, 1);
    added.threads = vec![thread("P1:s9", "P1", "Hi", ThreadStatus::Idle)];
    shell.deliver(&mut desktop, &Message::StateChange(added));
    assert!(desktop.read(&shell).contains(&Message::Subscribe {
        thread: Some("P1:s9".into())
    }));
    let view = shell.view();
    assert!(!view.new_thread.pending && view.new_thread.error.is_none());
    assert_eq!(view.thread.expect("the new thread is open").id, "P1:s9");
}

#[test]
fn a_pending_start_is_given_up_when_the_core_stops_reconnecting_or_the_desktop_is_too_old() {
    let mut desktop = FakeDesktop::new();
    let (mut shell, _) = pending_start(&mut desktop);
    shell.closed(4409);
    gave_up(&shell);

    let mut desktop = FakeDesktop::new();
    let (mut shell, _) = pending_start(&mut desktop);
    desktop.registry.revoke(&desktop.device.unwrap());
    shell.closed(1006);
    shell.advance(60_000);
    assert!(shell.connect_and_handshake(&mut desktop).is_err());
    assert_eq!(shell.state(), ConnectionView::Revoked);
    gave_up(&shell);

    let mut desktop = FakeDesktop::new();
    let (mut shell, _) = pending_start(&mut desktop);
    shell.presence(false);
    desktop.versions = VersionRange { min: 20, max: 20 };
    shell.presence(true);
    assert!(shell.handshake(&mut desktop).is_err());
    assert!(matches!(shell.state(), ConnectionView::Incompatible { .. }));
    gave_up(&shell);

    let mut desktop = FakeDesktop::new();
    desktop.versions = VersionRange { min: 1, max: 7 };
    let (mut shell, _) = pending_start(&mut desktop);
    shell.presence(false);
    gave_up(&shell);
    shell.presence(true);
    shell.handshake(&mut desktop).expect("accepted");
    assert!(
        desktop
            .read(&shell)
            .iter()
            .all(|m| !matches!(m, Message::StartThread { .. }))
    );
}

fn menu(shell: &Shell) -> (Vec<String>, u32, Option<String>) {
    let view = shell.view().new_thread;
    let ids = view.projects.into_iter().map(|p| p.id).collect();
    (ids, view.recent, view.project)
}

fn open_sheet(shell: &mut Shell, project: Option<&str>) {
    shell.send(Event::OpenNewThread {
        project: project.map(Into::into),
    });
}

fn listed(ids: &[&str], recent: u32, project: &str) -> (Vec<String>, u32, Option<String>) {
    let ids = ids.iter().map(ToString::to_string).collect();
    (ids, recent, Some(project.into()))
}

#[test]
fn the_new_thread_sheet_lists_recent_projects_first_and_keeps_its_order() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    let projects = |n: usize| -> Vec<Project> {
        ["P1", "P2", "P3", "P4", "P5", "P6"][..n]
            .iter()
            .map(|p| Project {
                icon: (*p == "P6").then(|| "i6".into()),
                ..project(p, p)
            })
            .collect()
    };
    let t = |id: &str, p: &str| thread(id, p, id, ThreadStatus::Idle);
    let threads = vec![
        t("a", "P5"),
        t("b", "P5"),
        t("c", "P3"),
        t("d", "P1"),
        t("e", "P4"),
    ];
    shell.deliver(&mut desktop, &snapshot(1, projects(6), threads, None));
    open_sheet(&mut shell, None);
    // The icon of P6, which has no thread.
    assert_eq!(
        icon_requests(&mut desktop, &shell),
        [(icon("P6", "i6"), 0, 1)]
    );
    shell.deliver(&mut desktop, &icon_page("P6", "i6", 0, 3, b"abc"));
    let first = listed(&["P5", "P3", "P1", "P2", "P4", "P6"], 3, "P5");
    assert_eq!(menu(&shell), first);

    let mut next = change(2, 1);
    next.projects = Some([vec![project("P0", "P0")], projects(6)].concat());
    next.threads = vec![t("f", "P2")];
    next.removed_threads = vec!["d".into()];
    next.thread_order = Some(["f", "e", "a", "b", "c"].map(Into::into).to_vec());
    shell.deliver(&mut desktop, &Message::StateChange(next));
    let mut same = first.clone();
    same.0.push("P0".into());
    assert_eq!(menu(&shell), same);

    let mut next = change(3, 2);
    let late = Project {
        icon: Some("i7".into()),
        ..project("P7", "P7")
    };
    next.projects = Some([vec![late, project("P0", "P0")], projects(6)].concat());
    shell.deliver(&mut desktop, &Message::StateChange(next));
    same.0.push("P7".into());
    assert_eq!(menu(&shell), same);
    assert_eq!(
        icon_requests(&mut desktop, &shell),
        [(icon("P7", "i7"), 0, 2)]
    );

    let mut next = change(4, 3);
    next.projects = Some(vec![
        project("P1", "P1"),
        project("P2", "P2"),
        project("P5", "P5"),
    ]);
    shell.deliver(&mut desktop, &Message::StateChange(next));
    assert_eq!(menu(&shell), listed(&["P5", "P1", "P2"], 0, "P5"));
    let mut next = change(5, 4);
    next.projects = Some([vec![project("P0", "P0")], projects(6)].concat());
    shell.deliver(&mut desktop, &Message::StateChange(next));
    open_sheet(&mut shell, None);
    assert_eq!(
        menu(&shell),
        listed(&["P2", "P4", "P5", "P0", "P1", "P3", "P6"], 3, "P2")
    );
    open_sheet(&mut shell, Some("P6"));
    assert_eq!(
        menu(&shell),
        listed(&["P2", "P4", "P5", "P0", "P1", "P3", "P6"], 3, "P6")
    );
    open_sheet(&mut shell, Some("nope"));
    assert_eq!(
        menu(&shell),
        listed(&["P2", "P4", "P5", "P0", "P1", "P3", "P6"], 3, "P2")
    );

    // Early archive: its project leaves Recent.
    shell.send(Event::ArchiveThread { thread: "f".into() });
    shell.send(Event::ConfirmAction);
    open_sheet(&mut shell, None);
    assert_eq!(
        menu(&shell),
        listed(&["P4", "P5", "P3", "P0", "P1", "P2", "P6"], 3, "P4")
    );

    shell.deliver(
        &mut desktop,
        &snapshot(6, projects(3), vec![t("c", "P3")], None),
    );
    open_sheet(&mut shell, None);
    assert_eq!(menu(&shell), listed(&["P3", "P1", "P2"], 0, "P3"));
    shell.deliver(&mut desktop, &snapshot(7, projects(4), vec![], None));
    open_sheet(&mut shell, None);
    assert_eq!(menu(&shell), listed(&["P1", "P2", "P3", "P4"], 0, "P1"));
}
