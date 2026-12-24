//! Tests for the New project part of the view and the create command.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

const NOT_CONFIRMED: &str = "Not confirmed: the connection was lost.";

fn base(path: &str, names: &[&str], count: u32) -> BaseFolder {
    BaseFolder {
        path: path.into(),
        projects: names.iter().map(|n| (*n).to_owned()).collect(),
        project_count: count,
    }
}

fn create_event(base_folder: &str, name: &str, text: &str) -> Event {
    Event::CreateProject {
        base_folder: base_folder.into(),
        name: name.into(),
        text: text.into(),
    }
}

fn create_message(id: &str, base_folder: &str, name: &str, text: &str) -> Message {
    Message::CreateProject {
        id: id.into(),
        base_folder: base_folder.into(),
        name: name.into(),
        text: text.into(),
    }
}

fn creates(desktop: &mut FakeDesktop, shell: &Shell) -> Vec<Message> {
    desktop
        .read(shell)
        .into_iter()
        .filter(|m| matches!(m, Message::CreateProject { .. }))
        .collect()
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

fn start_id(shell: &Shell) -> String {
    let (_, bytes) = shell
        .log
        .randoms
        .iter()
        .rfind(|(len, _)| *len == 16)
        .expect("a start id was requested");
    format!("s-{}", data_encoding::BASE64URL_NOPAD.encode(bytes))
}

fn first_snapshot() -> Message {
    snapshot(
        1,
        vec![project("P1", "P1")],
        vec![thread("P1:t", "P1", "Old", ThreadStatus::Idle)],
        None,
    )
}

#[test]
fn the_new_project_part_shows_the_desktops_folders_with_the_default_first() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &first_snapshot());
    let part = shell.view().new_project;
    assert!(part.available && !part.pending && part.error.is_none() && part.folders.is_empty());

    shell.send(Event::OpenNewProject);
    let asked = desktop.read(&shell);
    assert_eq!(
        asked
            .iter()
            .filter(|m| matches!(m, Message::NewProjectOptionsRequest))
            .count(),
        1
    );
    shell.deliver(
        &mut desktop,
        &Message::NewProjectOptions {
            folders: vec![
                base("/a", &["one", "two", "three"], 5),
                base("/b", &["two"], 1),
                base("/c", &["x", "y"], 2),
                base("/d", &[], 0),
            ],
        },
    );
    let shown: Vec<_> = shell
        .view()
        .new_project
        .folders
        .iter()
        .map(|f| (f.path.clone(), f.hint.clone(), f.is_default))
        .collect();
    assert_eq!(
        shown,
        vec![
            (
                "/a".to_owned(),
                Some("Has one, two, three and 2 more".to_owned()),
                true
            ),
            ("/b".to_owned(), Some("Has two".to_owned()), false),
            ("/c".to_owned(), Some("Has x and y".to_owned()), false),
            ("/d".to_owned(), None, false),
        ]
    );

    shell.presence(false);
    assert!(!shell.view().new_project.available);

    let mut old = FakeDesktop::new();
    old.versions = VersionRange { min: 1, max: 10 };
    let mut shell = paired_online(&mut old);
    shell.deliver(&mut old, &first_snapshot());
    shell.send(Event::OpenNewProject);
    assert!(!shell.view().new_project.available);
    assert!(
        old.read(&shell)
            .iter()
            .all(|m| !matches!(m, Message::NewProjectOptionsRequest))
    );

    let mut shell = Shell::new();
    shell.send(Event::Start);
    shell.send(Event::StartDemo);
    shell.send(Event::OpenNewProject);
    assert!(!shell.view().new_project.available);
}

#[test]
fn a_create_sends_the_form_and_opens_the_new_thread() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &first_snapshot());

    shell.send(create_event("/a", "my-app", "A todo app"));
    shell.send(create_event("/a", "other", "Again"));
    shell.send(Event::StartThread {
        project: "P1".into(),
        worktree: false,
        plan: false,
        text: "Hi".into(),
        provider: None,
        model: None,
        thinking_level: None,
    });
    let randoms = shell
        .log
        .randoms
        .iter()
        .filter(|(len, _)| *len == 16)
        .count();
    assert_eq!(randoms, 1);
    let id = start_id(&shell);
    let seen = desktop.read(&shell);
    assert_eq!(
        seen.iter()
            .filter(|m| matches!(m, Message::CreateProject { .. }))
            .collect::<Vec<_>>(),
        vec![&create_message(&id, "/a", "my-app", "A todo app")]
    );
    assert!(
        seen.iter()
            .all(|m| !matches!(m, Message::StartThread { .. }))
    );
    let view = shell.view();
    assert!(view.new_project.pending && view.new_thread.pending);

    shell.deliver(&mut desktop, &result(&id, None, Some("P9:s1")));
    let mut added = change(2, 1);
    added.projects = Some(vec![project("P1", "P1"), project("P9", "my-app")]);
    added.threads = vec![thread("P9:s1", "P9", "A todo app", ThreadStatus::Idle)];
    shell.deliver(&mut desktop, &Message::StateChange(added));
    assert!(desktop.read(&shell).contains(&Message::Subscribe {
        thread: Some("P9:s1".into())
    }));
    let view = shell.view();
    assert!(!view.new_project.pending);
    assert_eq!(view.thread.expect("the new thread is open").id, "P9:s1");

    shell.send(create_event("/a", "  ", "x"));
    assert!(creates(&mut desktop, &shell).is_empty());
}

#[test]
fn a_refused_create_shows_the_error_and_opens_nothing() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &first_snapshot());
    shell.send(create_event("/a", "taken", "x"));
    let id = start_id(&shell);
    assert_eq!(creates(&mut desktop, &shell).len(), 1);
    shell.deliver(
        &mut desktop,
        &result(&id, Some("/a/taken already exists and is not empty."), None),
    );
    let view = shell.view();
    assert_eq!(
        view.new_project.error.as_deref(),
        Some("/a/taken already exists and is not empty.")
    );
    assert!(!view.new_project.pending);
    assert!(view.new_thread.error.is_none());
    assert!(view.thread.is_none());
    assert!(
        desktop
            .read(&shell)
            .iter()
            .all(|m| !matches!(m, Message::Subscribe { thread: Some(_) }))
    );

    shell.send(create_event("/a", "fresh", "x"));
    let view = shell.view().new_project;
    assert!(view.pending && view.error.is_none());
}

#[test]
fn a_pending_create_is_sent_again_and_given_up_on_an_older_desktop() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &first_snapshot());
    shell.send(create_event("/a", "my-app", ""));
    let id = start_id(&shell);
    let first = creates(&mut desktop, &shell);
    assert_eq!(first, vec![create_message(&id, "/a", "my-app", "")]);

    shell.presence(false);
    let part = shell.view().new_project;
    assert!(part.pending && part.error.is_none());
    shell.presence(true);
    shell.handshake(&mut desktop).expect("accepted");
    assert_eq!(creates(&mut desktop, &shell), first);

    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &first_snapshot());
    shell.send(create_event("/a", "my-app", ""));
    assert_eq!(creates(&mut desktop, &shell).len(), 1);
    shell.presence(false);
    desktop.versions = VersionRange { min: 1, max: 10 };
    shell.presence(true);
    shell.handshake(&mut desktop).expect("accepted");
    let view = shell.view();
    assert!(!view.new_project.pending);
    assert_eq!(view.new_project.error.as_deref(), Some(NOT_CONFIRMED));
    assert!(view.new_thread.error.is_none());
    assert!(creates(&mut desktop, &shell).is_empty());
}

#[test]
fn a_create_leaves_the_new_thread_attachments_alone() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &first_snapshot());
    shell.send(Event::AttachToNewThread {
        kind: AttachKind::File,
        name: "n.txt".into(),
        bytes: vec![7; 3],
    });
    shell.send(create_event("/a", "my-app", "Hi"));
    let seen = desktop.read(&shell);
    assert_eq!(
        seen.iter()
            .filter(|m| matches!(m, Message::CreateProject { .. }))
            .count(),
        1
    );
    assert!(
        seen.iter()
            .all(|m| !matches!(m, Message::UploadStart { .. }))
    );
    let view = shell.view();
    assert!(
        view.new_thread
            .attachments
            .iter()
            .any(|a| a.name == "n.txt")
    );
    assert!(view.new_project.pending);
}

#[test]
fn opening_new_project_again_drops_the_old_folders() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(&mut desktop, &first_snapshot());
    shell.send(Event::OpenNewProject);
    shell.deliver(
        &mut desktop,
        &Message::NewProjectOptions {
            folders: vec![base("/a", &[], 0), base("/b", &[], 0)],
        },
    );
    desktop.read(&shell);
    shell.send(Event::OpenNewProject);
    assert!(shell.view().new_project.folders.is_empty());
    assert!(
        desktop
            .read(&shell)
            .contains(&Message::NewProjectOptionsRequest)
    );
    shell.deliver(
        &mut desktop,
        &Message::NewProjectOptions {
            folders: vec![base("/b", &[], 0), base("/a", &[], 0)],
        },
    );
    let shown: Vec<_> = shell
        .view()
        .new_project
        .folders
        .iter()
        .map(|f| (f.path.clone(), f.is_default))
        .collect();
    assert_eq!(
        shown,
        vec![("/b".to_owned(), true), ("/a".to_owned(), false)]
    );
}
