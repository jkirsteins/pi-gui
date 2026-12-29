//! Tests for the backlog messages of protocol version 10.
#![allow(
    clippy::unreadable_literal,
    clippy::too_many_lines,
    clippy::unnecessary_wraps,
    reason = "a test of documented JSON"
)]

use pi_remote_protocol::*;

fn round_trip<T>(value: &T, json: &str)
where
    T: serde::Serialize + serde::de::DeserializeOwned + PartialEq + std::fmt::Debug,
{
    assert_eq!(serde_json::to_string(value).unwrap(), json);
    assert_eq!(&serde_json::from_str::<T>(json).unwrap(), value);
}

fn text(value: &str) -> Option<String> {
    Some(value.to_string())
}

#[test]
fn backlog_messages_have_the_documented_json() {
    round_trip(
        &Message::BacklogProjectsRequest,
        r#"{"type":"backlog_projects_request"}"#,
    );
    round_trip(
        &Message::BacklogProjects {
            projects: vec![BacklogProject {
                id: "W1".into(),
                name: "pi-gui".into(),
            }],
        },
        r#"{"type":"backlog_projects","content":{"projects":[{"id":"W1","name":"pi-gui"}]}}"#,
    );
    round_trip(
        &Message::BacklogProjects { projects: vec![] },
        r#"{"type":"backlog_projects","content":{}}"#,
    );
    round_trip(
        &Message::BacklogWatch {
            project: text("W1"),
        },
        r#"{"type":"backlog_watch","content":{"project":"W1"}}"#,
    );
    round_trip(
        &Message::BacklogWatch { project: None },
        r#"{"type":"backlog_watch","content":{}}"#,
    );
    round_trip(
        &Message::BacklogList(BacklogList {
            project: "W1".into(),
            revision: 2,
            start: 0,
            total: 2,
            statuses: vec!["To Do".into(), "Done".into()],
            tasks: vec![
                BacklogTask {
                    id: "TASK-1".into(),
                    title: "One".into(),
                    status: "To Do".into(),
                    priority: text("high"),
                    task_type: text("bug"),
                    labels: vec!["ios".into()],
                    milestone: text("v1"),
                    dependencies: vec!["TASK-2".into()],
                    parent: text("TASK-9"),
                    ready: true,
                    rank: 1,
                    created: Some(1765000000),
                    updated: Some(1765000100),
                },
                BacklogTask {
                    id: "TASK-2".into(),
                    title: "Two".into(),
                    status: "Done".into(),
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
                },
            ],
            problem: None,
        }),
        r#"{"type":"backlog_list","content":{"project":"W1","revision":2,"start":0,"total":2,"statuses":["To Do","Done"],"tasks":[{"id":"TASK-1","title":"One","status":"To Do","priority":"high","task_type":"bug","labels":["ios"],"milestone":"v1","dependencies":["TASK-2"],"parent":"TASK-9","ready":true,"rank":1,"created":1765000000,"updated":1765000100},{"id":"TASK-2","title":"Two","status":"Done","rank":0}]}}"#,
    );
    round_trip(
        &Message::BacklogList(BacklogList {
            project: "W1".into(),
            revision: 3,
            start: 0,
            total: 0,
            statuses: vec![],
            tasks: vec![],
            problem: Some(BacklogProblem {
                kind: BacklogProblemKind::CliMissing,
                message: "Backlog.md CLI not found.".into(),
            }),
        }),
        r#"{"type":"backlog_list","content":{"project":"W1","revision":3,"start":0,"total":0,"problem":{"kind":"cli_missing","message":"Backlog.md CLI not found."}}}"#,
    );
    round_trip(
        &Message::BacklogTaskRequest {
            project: "W1".into(),
            task: "TASK-1".into(),
        },
        r#"{"type":"backlog_task_request","content":{"project":"W1","task":"TASK-1"}}"#,
    );
    round_trip(
        &Message::BacklogTaskDetail(BacklogTaskDetail {
            project: "W1".into(),
            task: "TASK-1".into(),
            created: text("2026-12-09T17:21:04Z"),
            updated: text("2026-12-10T10:04:52Z"),
            description: text("Do **it**."),
            criteria: vec![
                BacklogCriterion {
                    text: "Works".into(),
                    checked: true,
                },
                BacklogCriterion {
                    text: "Tested".into(),
                    checked: false,
                },
            ],
            plan: text("1. Step"),
            notes: text("Noted"),
            summary: text("Done"),
            comments: vec![BacklogComment {
                body: "Looks good".into(),
                author: text("pi"),
                created: text("2026-12-10T10:00:00Z"),
            }],
            references: vec!["src/a.ts".into()],
            problem: None,
        }),
        r#"{"type":"backlog_task_detail","content":{"project":"W1","task":"TASK-1","created":"2026-12-09T17:21:04Z","updated":"2026-12-10T10:04:52Z","description":"Do **it**.","criteria":[{"text":"Works","checked":true},{"text":"Tested"}],"plan":"1. Step","notes":"Noted","summary":"Done","comments":[{"body":"Looks good","author":"pi","created":"2026-12-10T10:00:00Z"}],"references":["src/a.ts"]}}"#,
    );
    round_trip(
        &Message::BacklogTaskDetail(BacklogTaskDetail {
            project: "W1".into(),
            task: "TASK-1".into(),
            created: None,
            updated: None,
            description: None,
            criteria: vec![],
            plan: None,
            notes: None,
            summary: None,
            comments: vec![],
            references: vec![],
            problem: Some(BacklogProblem {
                kind: BacklogProblemKind::NotFound,
                message: "Task TASK-1 not found.".into(),
            }),
        }),
        r#"{"type":"backlog_task_detail","content":{"project":"W1","task":"TASK-1","problem":{"kind":"not_found","message":"Task TASK-1 not found."}}}"#,
    );
}
