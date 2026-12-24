//! Tests for the backlog screen and the backlog task detail of protocol version 10.

#![allow(
    clippy::too_many_lines,
    reason = "each scenario walks a long story step by step"
)]

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

fn open_backlog(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = paired_online(desktop);
    shell.deliver(
        desktop,
        &snapshot(
            1,
            vec![
                project("P1", "P1"),
                project("P2", "P2"),
                project("P3", "P3"),
            ],
            vec![],
            None,
        ),
    );
    desktop.read(&shell);
    shell
}

fn task(id: &str, status: &str) -> BacklogTask {
    BacklogTask {
        id: id.into(),
        title: id.into(),
        status: status.into(),
        priority: None,
        task_type: None,
        labels: vec![],
        milestone: None,
        dependencies: vec![],
        parent: None,
        ready: false,
        rank: 0,
        created: None,
        updated: None,
    }
}

fn page(project: &str, revision: u32, start: u32, total: u32, tasks: Vec<BacklogTask>) -> Message {
    Message::BacklogList(BacklogList {
        project: project.into(),
        revision,
        start,
        total,
        statuses: vec!["To Do".into(), "Done".into()],
        tasks,
        problem: None,
    })
}

fn projects(list: &[(&str, &str)]) -> Message {
    Message::BacklogProjects {
        projects: list
            .iter()
            .map(|(id, name)| BacklogProject {
                id: (*id).into(),
                name: (*name).into(),
            })
            .collect(),
    }
}

fn backlog(shell: &Shell) -> BacklogView {
    shell.view().backlog.expect("an open backlog")
}

fn ids(shell: &Shell) -> Vec<String> {
    backlog(shell)
        .groups
        .iter()
        .flat_map(|g| g.tasks.iter().map(|t| t.id.clone()))
        .collect()
}

fn watch(project: Option<&str>) -> Message {
    Message::BacklogWatch {
        project: project.map(str::to_owned),
    }
}

fn reconnect(shell: &mut Shell, desktop: &mut FakeDesktop) {
    shell.closed(1006);
    shell.advance(500);
    assert_eq!(shell.connect_and_handshake(desktop), Ok(false));
}

#[test]
fn the_backlog_watches_the_shown_project_and_shows_only_complete_lists() {
    let mut desktop = FakeDesktop::new();
    let mut shell = open_backlog(&mut desktop);
    shell.send(Event::OpenBacklog);
    assert!(shell.view().backlog_available);
    assert_eq!(desktop.read(&shell), vec![Message::BacklogProjectsRequest]);
    let view = backlog(&shell);
    assert_eq!(view.title, "Backlog");
    assert!(view.projects.is_empty());
    assert_eq!(view.message.expect("a message").title, "Loading tasks...");

    shell.deliver(&mut desktop, &projects(&[]));
    let message = backlog(&shell).message.expect("a message");
    assert_eq!(message.title, "No backlog yet");
    assert_eq!(
        message.detail.as_deref(),
        Some("None of your folders has a Backlog.md backlog.")
    );

    shell.send(Event::CloseBacklog);
    shell.send(Event::OpenBacklog);
    shell.deliver(&mut desktop, &projects(&[("P1", "One"), ("P2", "Two")]));
    assert_eq!(
        desktop.read(&shell),
        vec![
            watch(None),
            Message::BacklogProjectsRequest,
            watch(Some("P1"))
        ]
    );
    let view = backlog(&shell);
    assert_eq!(
        view.projects
            .iter()
            .map(|p| (p.id.as_str(), p.selected))
            .collect::<Vec<_>>(),
        vec![("P1", true), ("P2", false)]
    );
    assert_eq!(view.title, "One");
    assert_eq!(view.message.expect("a message").title, "Loading tasks...");

    shell.deliver(
        &mut desktop,
        &page(
            "P1",
            1,
            0,
            3,
            vec![task("TASK-1", "To Do"), task("TASK-2", "To Do")],
        ),
    );
    let view = backlog(&shell);
    assert_eq!(view.message.expect("a message").title, "Loading tasks...");
    assert!(view.groups.is_empty());
    shell.deliver(
        &mut desktop,
        &page("P1", 1, 2, 3, vec![task("TASK-3", "To Do")]),
    );
    let view = backlog(&shell);
    assert!(view.message.is_none());
    assert_eq!(view.groups.len(), 1);
    assert_eq!(view.groups[0].label, "To Do");
    assert_eq!(ids(&shell), ["TASK-1", "TASK-2", "TASK-3"]);

    shell.deliver(
        &mut desktop,
        &page("P1", 2, 0, 2, vec![task("TASK-1", "To Do")]),
    );
    shell.deliver(
        &mut desktop,
        &page("P1", 1, 1, 2, vec![task("TASK-9", "To Do")]),
    );
    shell.deliver(
        &mut desktop,
        &page("P2", 3, 0, 1, vec![task("TASK-7", "To Do")]),
    );
    assert_eq!(ids(&shell), ["TASK-1", "TASK-2", "TASK-3"]);
    shell.deliver(
        &mut desktop,
        &page("P1", 2, 1, 2, vec![task("TASK-2", "To Do")]),
    );
    assert_eq!(ids(&shell), ["TASK-1", "TASK-2"]);

    shell.send(Event::SearchBacklog { query: "x".into() });
    shell.send(Event::PickBacklogProject {
        project: "P2".into(),
    });
    assert_eq!(desktop.read(&shell), vec![watch(Some("P2"))]);
    let view = backlog(&shell);
    assert_eq!(view.query, "");
    assert_eq!(view.title, "Two");
    assert_eq!(view.message.expect("a message").title, "Loading tasks...");

    shell.deliver(
        &mut desktop,
        &Message::BacklogList(BacklogList {
            project: "P2".into(),
            revision: 4,
            start: 0,
            total: 0,
            statuses: vec![],
            tasks: vec![],
            problem: Some(BacklogProblem {
                kind: BacklogProblemKind::CliMissing,
                message: "Backlog.md CLI not found.".into(),
            }),
        }),
    );
    let message = backlog(&shell).message.expect("a message");
    assert_eq!(message.title, "Backlog.md CLI not found");
    assert_eq!(
        message.detail.as_deref(),
        Some("The Backlog view reads tasks through the backlog command. Install it with:")
    );
    assert_eq!(message.command.as_deref(), Some("npm i -g backlog.md"));

    reconnect(&mut shell, &mut desktop);
    assert!(desktop.read(&shell).contains(&watch(Some("P2"))));

    shell.send(Event::CloseBacklog);
    shell.send(Event::OpenBacklog);
    shell.deliver(&mut desktop, &projects(&[("P1", "One"), ("P2", "Two")]));
    let sent = desktop.read(&shell);
    assert_eq!(
        sent[sent.len() - 3..],
        [
            watch(None),
            Message::BacklogProjectsRequest,
            watch(Some("P2"))
        ]
    );

    desktop.versions = VersionRange { min: 1, max: 9 };
    reconnect(&mut shell, &mut desktop);
    assert!(!shell.view().backlog_available);
    assert!(shell.view().backlog.is_none());
    shell.send(Event::PickBacklogProject {
        project: "P1".into(),
    });
    shell.send(Event::OpenBacklogTask {
        project: "P1".into(),
        task: "TASK-1".into(),
    });
    shell.send(Event::CloseBacklog);
    shell.send(Event::OpenBacklog);
    let sent = serde_json::to_string(&desktop.read(&shell)).expect("messages serialize");
    assert!(!sent.contains("\"type\":\"backlog_"), "{sent}");
    assert!(shell.view().backlog.is_none());
}

fn linked(task: &mut BacklogTask, parent: Option<&str>, dependencies: &[&str]) {
    task.parent = parent.map(str::to_owned);
    task.dependencies = dependencies.iter().map(|d| (*d).to_owned()).collect();
}

fn list_of_five(second_status: &str, revision: u32) -> Message {
    let mut two = task("TASK-2", second_status);
    two.title = "Two".into();
    two.priority = Some("high".into());
    two.task_type = Some("bug".into());
    two.labels = vec!["ios".into()];
    linked(&mut two, Some("TASK-5"), &["TASK-1", "TASK-3", "TASK-9"]);
    let mut four = task("TASK-4", "To Do");
    linked(&mut four, Some("task-2"), &[]);
    let mut three = task("TASK-3", "To Do");
    linked(&mut three, Some("TASK-2"), &[]);
    page(
        "P1",
        revision,
        0,
        5,
        vec![
            task("TASK-1", "Done"),
            two,
            four,
            three,
            task("TASK-5", "To Do"),
        ],
    )
}

fn detail_view(shell: &Shell) -> BacklogDetailView {
    backlog(shell).detail.expect("an open task")
}

fn requests(sent: &[Message]) -> Vec<(String, String)> {
    sent.iter()
        .filter_map(|m| match m {
            Message::BacklogTaskRequest { project, task } => Some((project.clone(), task.clone())),
            _ => None,
        })
        .collect()
}

fn link(id: &str, found: bool, open: bool) -> BacklogLinkView {
    BacklogLinkView {
        id: id.into(),
        found,
        open,
    }
}

fn answer(task: &str) -> BacklogTaskDetail {
    BacklogTaskDetail {
        project: "P1".into(),
        task: task.into(),
        created: None,
        updated: None,
        description: None,
        criteria: vec![],
        plan: None,
        notes: None,
        summary: None,
        comments: vec![],
        references: vec![],
        problem: None,
    }
}

#[test]
fn the_open_task_is_asked_for_after_each_list_and_shows_every_section() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_online(&mut desktop);
    shell.deliver(
        &mut desktop,
        &snapshot(1, vec![project("P1", "P1")], vec![], None),
    );
    desktop.read(&shell);

    shell.send(Event::OpenBacklogTask {
        project: "P1".into(),
        task: "task-2".into(),
    });
    assert_eq!(
        desktop.read(&shell),
        vec![Message::BacklogProjectsRequest, watch(Some("P1"))]
    );
    let detail = detail_view(&shell);
    assert_eq!(detail.id, "task-2");
    assert!(detail.loading);

    shell.deliver(&mut desktop, &projects(&[("P1", "One")]));
    shell.deliver(&mut desktop, &list_of_five("To Do", 1));
    assert_eq!(
        requests(&desktop.read(&shell)),
        vec![("P1".to_owned(), "TASK-2".to_owned())]
    );
    let detail = detail_view(&shell);
    assert_eq!(detail.id, "TASK-2");
    assert_eq!(detail.title, "Two");
    assert_eq!(detail.status, "To Do");
    assert_eq!(detail.priority, "High");
    assert_eq!(detail.task_type, "Bug");
    assert_eq!(detail.milestone, "None");
    assert_eq!(detail.labels, ["ios"]);
    assert_eq!(
        detail.depends_on,
        vec![
            link("TASK-1", true, false),
            link("TASK-3", true, true),
            link("TASK-9", false, false)
        ]
    );
    assert_eq!(detail.parent, Some(link("TASK-5", true, true)));
    assert_eq!(
        detail.subtasks,
        vec![link("TASK-3", true, true), link("TASK-4", true, true)]
    );
    assert!(detail.loading);

    let mut text = answer("TASK-2");
    text.description = Some("Do **it**.\n\n![shot](/tmp/shot.png)".into());
    text.criteria = vec![
        BacklogCriterion {
            text: "Works".into(),
            checked: true,
        },
        BacklogCriterion {
            text: "Tested".into(),
            checked: false,
        },
    ];
    text.plan = Some("```mermaid\ngraph TD\n```".into());
    text.notes = Some("Noted".into());
    text.summary = Some("Done".into());
    text.comments = vec![BacklogComment {
        body: "Fine".into(),
        author: Some("pi".into()),
        created: Some("2026-12-10T10:00:00Z".into()),
    }];
    text.references = vec!["src/a.ts".into()];
    shell.deliver(&mut desktop, &Message::BacklogTaskDetail(text));
    let detail = detail_view(&shell);
    assert!(!detail.loading);
    assert!(
        detail
            .description
            .iter()
            .all(|b| !matches!(b, BlockView::Image { .. }))
    );
    assert!(detail.description.iter().any(|b| matches!(
        b,
        BlockView::Paragraph { spans } if spans.iter().any(|s| s.bold && s.text == "it")
    )));
    assert!(matches!(
        detail.plan.as_slice(),
        [BlockView::Code { language, .. }] if language == "mermaid"
    ));
    assert_eq!(
        detail
            .criteria
            .iter()
            .map(|c| (c.text.as_str(), c.checked))
            .collect::<Vec<_>>(),
        vec![("Works", true), ("Tested", false)]
    );
    assert!(matches!(
        detail.notes.as_slice(),
        [BlockView::Paragraph { .. }]
    ));
    assert!(matches!(
        detail.summary.as_slice(),
        [BlockView::Paragraph { .. }]
    ));
    assert_eq!(detail.comments.len(), 1);
    assert_eq!(detail.comments[0].author.as_deref(), Some("pi"));
    assert_eq!(
        detail.comments[0].created.as_deref(),
        Some("2026-12-10T10:00:00Z")
    );
    assert!(matches!(
        detail.comments[0].blocks.as_slice(),
        [BlockView::Paragraph { spans }] if spans.len() == 1 && spans[0].text == "Fine"
    ));
    assert_eq!(detail.references, ["src/a.ts"]);

    shell.deliver(&mut desktop, &Message::BacklogTaskDetail(answer("TASK-1")));
    assert_eq!(detail_view(&shell), detail);

    shell.deliver(&mut desktop, &list_of_five("Done", 2));
    assert_eq!(
        requests(&desktop.read(&shell)),
        vec![("P1".to_owned(), "TASK-2".to_owned())]
    );
    assert_eq!(detail_view(&shell).status, "Done");

    shell.send(Event::OpenBacklogTask {
        project: "P1".into(),
        task: "TASK-1".into(),
    });
    let mut failed = answer("TASK-1");
    failed.problem = Some(BacklogProblem {
        kind: BacklogProblemKind::CliError,
        message: "boom".into(),
    });
    shell.deliver(&mut desktop, &Message::BacklogTaskDetail(failed));
    let sent = desktop.read(&shell);
    assert_eq!(
        requests(&sent),
        vec![("P1".to_owned(), "TASK-1".to_owned())]
    );
    assert!(
        !sent
            .iter()
            .any(|m| matches!(m, Message::BacklogWatch { .. }))
    );
    let detail = detail_view(&shell);
    assert_eq!(detail.id, "TASK-1");
    assert_eq!(detail.problem.as_deref(), Some("boom"));
    assert!(!detail.loading);

    shell.send(Event::OpenBacklogTask {
        project: "P1".into(),
        task: "TASK-99".into(),
    });
    assert!(requests(&desktop.read(&shell)).is_empty());
    assert_eq!(
        detail_view(&shell).notice.as_deref(),
        Some("TASK-99 was not found in One.")
    );

    shell.send(Event::CloseBacklogTask);
    let view = backlog(&shell);
    assert!(view.detail.is_none());
}

#[derive(serde::Deserialize)]
struct Fixture {
    cases: Vec<Case>,
    generated: Generated,
}

#[derive(serde::Deserialize)]
struct Case {
    name: String,
    query: String,
    sort: String,
    grouping: String,
    show_done: bool,
    filters: Vec<String>,
}

#[derive(serde::Deserialize)]
struct Generated {
    tasks: Vec<BacklogTask>,
    results: Vec<Expected>,
}

#[derive(serde::Deserialize)]
struct Expected {
    groups: Vec<ExpectedGroup>,
    choices: Vec<ExpectedChoice>,
    blocked: Vec<String>,
}

#[derive(serde::Deserialize, PartialEq, Debug)]
struct ExpectedGroup {
    key: String,
    label: String,
    ids: Vec<String>,
}

#[derive(serde::Deserialize, PartialEq, Debug)]
struct ExpectedChoice {
    key: String,
    group: String,
    label: String,
    active: bool,
}

fn sort_of(name: &str) -> BacklogSort {
    match name {
        "manual" => BacklogSort::Manual,
        "priority" => BacklogSort::Priority,
        "updated" => BacklogSort::Updated,
        "newest" => BacklogSort::Newest,
        "id" => BacklogSort::Id,
        other => panic!("unknown sort {other}"),
    }
}

fn grouping_of(name: &str) -> BacklogGrouping {
    match name {
        "status" => BacklogGrouping::Status,
        "priority" => BacklogGrouping::Priority,
        "milestone" => BacklogGrouping::Milestone,
        "type" => BacklogGrouping::Type,
        "epic" => BacklogGrouping::Epic,
        "none" => BacklogGrouping::Ungrouped,
        other => panic!("unknown grouping {other}"),
    }
}

#[test]
fn backlog_view_matches_the_desktop_fixture() {
    let text = std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/tests/fixtures/backlog-view.json"
    ))
    .expect("the fixture is readable");
    let fixture: Fixture = serde_json::from_str(&text).expect("the fixture parses");
    assert_eq!(fixture.cases.len(), fixture.generated.results.len());
    for (case, expected) in fixture.cases.iter().zip(&fixture.generated.results) {
        let mut desktop = FakeDesktop::new();
        let mut shell = open_backlog(&mut desktop);
        shell.send(Event::OpenBacklog);
        shell.deliver(&mut desktop, &projects(&[("P1", "One")]));
        shell.deliver(
            &mut desktop,
            &Message::BacklogList(BacklogList {
                project: "P1".into(),
                revision: 1,
                start: 0,
                total: u32::try_from(fixture.generated.tasks.len()).unwrap(),
                statuses: vec!["To Do".into(), "In Progress".into(), "Done".into()],
                tasks: fixture.generated.tasks.clone(),
                problem: None,
            }),
        );
        shell.send(Event::SearchBacklog {
            query: case.query.clone(),
        });
        shell.send(Event::SortBacklog {
            sort: sort_of(&case.sort),
        });
        shell.send(Event::GroupBacklog {
            grouping: grouping_of(&case.grouping),
        });
        if case.show_done {
            shell.send(Event::ToggleBacklogDone);
        }
        for key in &case.filters {
            shell.send(Event::ToggleBacklogFilter { key: key.clone() });
        }
        let view = backlog(&shell);
        let groups: Vec<ExpectedGroup> = view
            .groups
            .iter()
            .map(|g| ExpectedGroup {
                key: g.key.clone(),
                label: g.label.clone(),
                ids: g.tasks.iter().map(|t| t.id.clone()).collect(),
            })
            .collect();
        let want: Vec<&ExpectedGroup> = expected.groups.iter().collect();
        assert_eq!(
            groups.iter().collect::<Vec<_>>(),
            want,
            "groups of {}",
            case.name
        );
        let choices: Vec<ExpectedChoice> = view
            .filters
            .iter()
            .map(|c| ExpectedChoice {
                key: c.key.clone(),
                group: c.group.clone(),
                label: c.label.clone(),
                active: c.active,
            })
            .collect();
        let want: Vec<&ExpectedChoice> = expected.choices.iter().collect();
        assert_eq!(
            choices.iter().collect::<Vec<_>>(),
            want,
            "choices of {}",
            case.name
        );
        for row in view.groups.iter().flat_map(|g| &g.tasks) {
            assert_eq!(
                row.blocked,
                expected.blocked.contains(&row.id),
                "blocked mark of {} in {}",
                row.id,
                case.name
            );
        }
    }
}
