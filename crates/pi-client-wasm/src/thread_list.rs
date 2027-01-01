//! The JSON mapping of the thread list, its marks, lookups, cards and workflow order.
//!
//! The window sends facts and gets back places in its own lists. A thread is `[workspace,
//! session]`. A call with input that does not parse throws.

#![allow(
    clippy::missing_errors_doc,
    reason = "every call that reads JSON fails the same way: see the module docs"
)]

use std::collections::{HashMap, HashSet};

use pi_client_core::thread_cards::{
    self, Choices, DECISION_TYPE_NAMES, Dialog, Dialogs, Routing, Settings, Source,
};
use pi_client_core::thread_list::{
    self, Drawn, Environment, Item, List, ListFacts, Pinned, Row, SessionFacts, Shown, Stamp, Wake,
    WorkspaceFacts,
};
use pi_client_core::thread_marks::{self, Facts, Worker};
use pi_client_core::thread_tree::{
    Link, Member, ReadOnlyKind, Session, ThreadRef, ThreadTree as Tree, Workflow, WorkflowNode,
    Workspace,
};
use pi_client_core::workflow_order::{self, Node, NodeKind, NodeStatus};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use wasm_bindgen::JsError;
use wasm_bindgen::prelude::wasm_bindgen;

use crate::json;

fn parse<T: DeserializeOwned>(call: &str, input: &str) -> Result<T, JsError> {
    serde_json::from_str(input)
        .map_err(|error| JsError::new(&format!("{call}: the facts do not parse: {error}")))
}

fn number(value: usize) -> u32 {
    u32::try_from(value).unwrap_or(u32::MAX)
}

type RefInput = (String, String);

fn thread_ref((workspace, session): RefInput) -> ThreadRef {
    ThreadRef { workspace, session }
}

fn pair(thread: &ThreadRef) -> [&str; 2] {
    [&thread.workspace, &thread.session]
}

fn flat(threads: Vec<ThreadRef>) -> Vec<String> {
    threads
        .into_iter()
        .flat_map(|thread| [thread.workspace, thread.session])
        .collect()
}

// ---------------------------------------------------------------- input

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct SessionInput {
    id: String,
    archived: bool,
    at: u32,
    title_rank: u32,
    at_ms: Option<f64>,
    pinned_at: Option<u32>,
    archive_pending: bool,
    ci_pending: bool,
}

#[allow(
    clippy::struct_excessive_bools,
    reason = "each flag is a separate fact"
)]
#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct WorkspaceInput {
    id: String,
    task: bool,
    root: Option<String>,
    primary: bool,
    worktree: bool,
    removed: bool,
    linked: Vec<Option<String>>,
    sessions: Vec<SessionInput>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct LinkInput {
    parent: RefInput,
    child: RefInput,
    role: Option<usize>,
}

#[derive(Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase", default)]
struct NodeInput {
    task_id: String,
    rank: u32,
    ordinal: f64,
    waits_on: Vec<String>,
    status: String,
    lead: Option<RefInput>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct WorkflowInput {
    thread: RefInput,
    project: Option<String>,
    nodes: Vec<NodeInput>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct TreeInput {
    workspaces: Vec<WorkspaceInput>,
    links: Vec<LinkInput>,
    workflows: Vec<WorkflowInput>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct DialogInput {
    kind: String,
    decision_type: String,
    /// The thread a card of an entry point's agent is about.
    about_thread: Option<RefInput>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct SettingsInput {
    defaults_by_workspace: HashMap<String, HashMap<String, String>>,
    pins_by_session: HashMap<String, HashMap<String, String>>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct CardsInput {
    dialogs: HashMap<String, Vec<DialogInput>>,
    settings: SettingsInput,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct WakeInput {
    active: bool,
    thread: Option<RefInput>,
    next_run: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct ItemInput {
    folder: String,
    at: u32,
    title_rank: u32,
    at_ms: Option<f64>,
    archived: bool,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct ListInput {
    #[serde(flatten)]
    tree: TreeInput,
    #[serde(flatten)]
    cards: CardsInput,
    workspace_order: Vec<String>,
    pinned_order: Vec<String>,
    wakes: Vec<WakeInput>,
    merging: HashSet<String>,
    mcp_waiting: HashSet<String>,
    starting: HashSet<String>,
    runs: Vec<ItemInput>,
    starts: Vec<ItemInput>,
    days: [f64; 3],
}

#[allow(
    clippy::cast_possible_truncation,
    reason = "a millisecond clock and a plan place fit an i64 and JavaScript numbers are whole there"
)]
fn whole(value: f64) -> i64 {
    value as i64
}

fn status(name: &str) -> NodeStatus {
    match name {
        "running" => NodeStatus::Running,
        "merged" => NodeStatus::Merged,
        "failed" => NodeStatus::Failed,
        "skipped" => NodeStatus::Skipped,
        _ => NodeStatus::Waiting,
    }
}

fn node(input: NodeInput) -> WorkflowNode {
    WorkflowNode {
        node: Node {
            task_id: input.task_id,
            rank: input.rank,
            ordinal: whole(input.ordinal),
            waits_on: input.waits_on,
            status: status(&input.status),
        },
        lead: input.lead.map(thread_ref),
    }
}

fn nodes(input: Vec<NodeInput>) -> Vec<Node> {
    input.into_iter().map(|input| node(input).node).collect()
}

fn tree(input: TreeInput) -> Tree {
    let workspaces = input
        .workspaces
        .into_iter()
        .map(|workspace| Workspace {
            id: workspace.id,
            task: workspace.task,
            root: workspace.root,
            sessions: workspace
                .sessions
                .into_iter()
                .map(|session| Session {
                    id: session.id,
                    archived: session.archived,
                })
                .collect(),
        })
        .collect();
    let links = input
        .links
        .into_iter()
        .map(|link| Link {
            parent: thread_ref(link.parent),
            child: thread_ref(link.child),
            role: link.role,
        })
        .collect();
    let workflows = input
        .workflows
        .into_iter()
        .map(|workflow| Workflow {
            thread: thread_ref(workflow.thread),
            project: workflow.project,
            nodes: workflow.nodes.into_iter().map(node).collect(),
        })
        .collect();
    Tree::new(workspaces, links, workflows)
}

fn choices(saved: &HashMap<String, String>) -> Choices {
    let mut choices = Choices::default();
    for (choice, name) in choices.iter_mut().zip(DECISION_TYPE_NAMES) {
        *choice = match saved.get(name).map(String::as_str) {
            Some("lead") => Some(true),
            Some("ask") => Some(false),
            _ => None,
        };
    }
    choices
}

fn settings(input: SettingsInput) -> Settings {
    let map = |saved: HashMap<String, HashMap<String, String>>| {
        saved
            .into_iter()
            .map(|(key, value)| (key, choices(&value)))
            .collect()
    };
    Settings {
        defaults: map(input.defaults_by_workspace),
        pins: map(input.pins_by_session),
    }
}

fn dialog(input: &DialogInput) -> Dialog {
    Dialog {
        answerable: input.kind == "select" || input.kind == "confirm",
        decision_type: DECISION_TYPE_NAMES
            .iter()
            .position(|name| *name == input.decision_type)
            .unwrap_or(thread_cards::QUESTION_TYPE),
    }
}

fn cards_input(input: CardsInput) -> (Dialogs, Settings) {
    let dialogs = input
        .dialogs
        .into_iter()
        .map(|(key, open)| (key, open.iter().map(dialog).collect()))
        .collect();
    (dialogs, settings(input.settings))
}

/// The thread each open card names as the one it is about, by thread key and place.
fn about_threads(input: &CardsInput) -> HashMap<String, Vec<Option<ThreadRef>>> {
    input
        .dialogs
        .iter()
        .map(|(key, open)| {
            let about = open
                .iter()
                .map(|dialog| dialog.about_thread.clone().map(thread_ref))
                .collect();
            (key.clone(), about)
        })
        .collect()
}

// ---------------------------------------------------------------- marks

/// The mark of a row: its number, plus 256 when it comes only from threads under the row.
#[wasm_bindgen(js_name = threadMark)]
#[must_use]
pub fn thread_mark(own: u32, nested: u32) -> u32 {
    let found = thread_marks::thread_mark(Facts(own), Facts(nested));
    found.mark.number() + if found.rolled_up { 256 } else { 0 }
}

/// The facts of one thread as they count for the rows above it.
#[wasm_bindgen(js_name = markFacts)]
#[must_use]
pub fn mark_facts(bits: u32) -> u32 {
    Facts(bits).settled().0
}

/// Whether a folder's threads can be tasks.
#[wasm_bindgen(js_name = isTaskWorkspace)]
#[must_use]
pub fn is_task_workspace(worktree: bool, uses_open_spec: bool, freeform: bool) -> bool {
    pi_client_core::thread_tree::is_task_workspace(worktree, uses_open_spec, freeform)
}

/// Whether a stage label names a finished task.
#[wasm_bindgen(js_name = isFinishedStage)]
#[must_use]
pub fn is_finished_stage(stage: &str) -> bool {
    thread_marks::is_finished_stage(stage)
}

/// The stage a thread's row shows, if any.
#[wasm_bindgen(js_name = shownStage)]
#[must_use]
pub fn shown_stage(stage: &str, merged: bool, queued: bool, workflow: bool) -> Option<String> {
    thread_marks::shown_stage(stage, merged, queued, workflow).map(str::to_owned)
}

/// The activity of rows with these marks, as `[waiting, running, count]`.
#[wasm_bindgen(js_name = folderActivity)]
#[must_use]
pub fn folder_activity(marks: &[u8]) -> Vec<u32> {
    let activity = thread_marks::folder_activity(
        marks
            .iter()
            .filter_map(|&mark| thread_marks::Mark::ALL.get(usize::from(mark)).copied()),
    );
    vec![
        u32::from(activity.waiting),
        u32::from(activity.running),
        activity.count,
    ]
}

/// The earliest of some times, given as a JSON list.
#[wasm_bindgen(js_name = earliestTime)]
pub fn earliest_time(times: &str) -> Result<Option<String>, JsError> {
    let times: Vec<String> = parse("earliestTime", times)?;
    Ok(thread_marks::earliest(times.iter().map(String::as_str)).map(str::to_owned))
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct WorkerInput {
    running: bool,
    task: Option<(u32, String)>,
    role: Option<usize>,
    children: Vec<WorkerInput>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct WorkersInput {
    workers: Vec<WorkerInput>,
    role_labels: Vec<String>,
}

fn worker(input: WorkerInput) -> Worker {
    Worker {
        running: input.running,
        task: input.task,
        role: input.role,
        children: input.children.into_iter().map(worker).collect(),
    }
}

/// Names who works under a row.
#[wasm_bindgen(js_name = rolledUpWorkers)]
pub fn rolled_up_workers(input: &str) -> Result<Option<String>, JsError> {
    let input: WorkersInput = parse("rolledUpWorkers", input)?;
    let workers: Vec<Worker> = input.workers.into_iter().map(worker).collect();
    Ok(thread_marks::rolled_up_workers(
        &workers,
        &input.role_labels,
    ))
}

// ---------------------------------------------------------------- decisions

/// The decision types the lead decides, as bits: the pin, else the project default, else none.
/// Each argument is a bit per type: saved, and saved as "lead".
#[wasm_bindgen(js_name = resolveDecisions)]
#[must_use]
pub fn resolve_decisions(pin_set: u32, pin_lead: u32, default_set: u32, default_lead: u32) -> u32 {
    let of = |set: u32, lead: u32| -> Choices {
        std::array::from_fn(|index| (set & (1 << index) != 0).then_some(lead & (1 << index) != 0))
    };
    thread_cards::resolve(
        Some(&of(pin_set, pin_lead)),
        Some(&of(default_set, default_lead)),
    )
    .iter()
    .enumerate()
    .filter(|(_, value)| value.lead)
    .fold(0, |bits, (index, _)| bits | (1 << index))
}

// ---------------------------------------------------------------- thread tree

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SubtaskOut {
    workflow: usize,
    node: usize,
}

fn subtask((workflow, node): (usize, usize)) -> SubtaskOut {
    SubtaskOut { workflow, node }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SourceOut {
    #[serde(skip_serializing_if = "Option::is_none")]
    role: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    title: Option<usize>,
}

fn source(source: &Source) -> SourceOut {
    match *source {
        Source::Role(role) => SourceOut {
            role: Some(role),
            title: None,
        },
        Source::Title(title) => SourceOut {
            role: None,
            title: Some(title),
        },
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RouteOut<'a> {
    entry: [&'a str; 2],
    to_agent: bool,
    agent_decides: bool,
    subtask: Option<SubtaskOut>,
    from: Option<SourceOut>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CardOut<'a> {
    owner: [&'a str; 2],
    dialog: usize,
    subtask: Option<SubtaskOut>,
    from: Option<SourceOut>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MemberOut {
    /// The place of the link; none for the lead.
    link: Option<usize>,
    role: Option<usize>,
}

/// The indexed links, workflows and workspaces of one app state.
#[wasm_bindgen]
pub struct ThreadTree {
    tree: Tree,
}

#[wasm_bindgen]
impl ThreadTree {
    /// Indexes the workspaces, links and workflows of `input`.
    #[wasm_bindgen(constructor)]
    pub fn new(input: &str) -> Result<ThreadTree, JsError> {
        Ok(ThreadTree {
            tree: tree(parse("ThreadTree", input)?),
        })
    }

    /// The places of the workflow and subtask a thread leads.
    #[wasm_bindgen(js_name = workflowLeadOf)]
    #[must_use]
    pub fn workflow_lead_of(&self, workspace: &str, session: &str) -> Option<Vec<u32>> {
        self.tree
            .workflow_lead_of(&ThreadRef::new(workspace, session))
            .map(|(workflow, node)| vec![number(workflow), number(node)])
    }

    /// The thread at the top of a thread's links.
    #[wasm_bindgen(js_name = topThreadOf)]
    #[must_use]
    pub fn top_thread_of(&self, workspace: &str, session: &str) -> Vec<String> {
        flat(vec![
            self.tree.top_thread_of(&ThreadRef::new(workspace, session)),
        ])
    }

    /// The lead of a task thread.
    #[wasm_bindgen(js_name = taskLeadOf)]
    #[must_use]
    pub fn task_lead_of(&self, workspace: &str, session: &str) -> Option<Vec<String>> {
        self.tree
            .task_lead_of(&ThreadRef::new(workspace, session))
            .map(|lead| flat(vec![lead]))
    }

    /// `["workflow" | "lead", workspace, session]` of the thread to chat with instead.
    #[wasm_bindgen(js_name = readOnlyEntryOf)]
    #[must_use]
    pub fn read_only_entry_of(&self, workspace: &str, session: &str) -> Option<Vec<String>> {
        self.tree
            .read_only_entry_of(&ThreadRef::new(workspace, session))
            .map(|(kind, thread)| {
                let kind = match kind {
                    ReadOnlyKind::Workflow => "workflow",
                    ReadOnlyKind::Lead => "lead",
                };
                vec![kind.to_owned(), thread.workspace, thread.session]
            })
    }

    /// The pill list of a task as JSON, or undefined outside a task.
    #[wasm_bindgen(js_name = taskThreadsOf)]
    #[must_use]
    pub fn task_threads_of(&self, workspace: &str, session: &str) -> Option<String> {
        self.tree
            .task_threads_of(&ThreadRef::new(workspace, session))
            .map(|members| {
                let members: Vec<MemberOut> = members
                    .into_iter()
                    .map(|member| match member {
                        Member::Lead => MemberOut {
                            link: None,
                            role: None,
                        },
                        Member::Worker { link, role } => MemberOut {
                            link: Some(link),
                            role: Some(role),
                        },
                        Member::Helper { link } => MemberOut {
                            link: Some(link),
                            role: None,
                        },
                    })
                    .collect();
                json(&members)
            })
    }

    /// Every thread under a thread: `[workspace, session, ...]`.
    #[must_use]
    pub fn descendants(&self, workspace: &str, session: &str) -> Vec<String> {
        flat(self.tree.descendants(&ThreadRef::new(workspace, session)))
    }

    /// The subtask leads of a workflow thread and their descendants.
    #[wasm_bindgen(js_name = workflowTreeOf)]
    #[must_use]
    pub fn workflow_tree_of(&self, workspace: &str, session: &str) -> Vec<String> {
        flat(
            self.tree
                .workflow_tree_of(&ThreadRef::new(workspace, session)),
        )
    }

    /// The open threads archived with a thread.
    #[wasm_bindgen(js_name = archiveFamily)]
    #[must_use]
    pub fn archive_family(&self, workspace: &str, session: &str) -> Vec<String> {
        flat(
            self.tree
                .archive_family(&ThreadRef::new(workspace, session)),
        )
    }

    /// Every thread under a thread, each after the threads under it.
    #[wasm_bindgen(js_name = archiveOrderUnder)]
    #[must_use]
    pub fn archive_order_under(&self, workspace: &str, session: &str) -> Vec<String> {
        flat(
            self.tree
                .archive_order_under(&ThreadRef::new(workspace, session)),
        )
    }

    /// The cards drawn in a thread's view, as JSON.
    pub fn cards(&self, workspace: &str, session: &str, input: &str) -> Result<String, JsError> {
        let input: CardsInput = parse("cards", input)?;
        let about = about_threads(&input);
        let (dialogs, settings) = cards_input(input);
        let routing = Routing {
            tree: &self.tree,
            settings: &settings,
        };
        let cards = routing.cards(&ThreadRef::new(workspace, session), &dialogs);
        let cards: Vec<CardOut<'_>> = cards
            .iter()
            .map(|card| {
                // A card with labels is a copy. Any other card may name the thread it is about.
                let named = about
                    .get(&card.owner.key())
                    .and_then(|open| open.get(card.dialog))
                    .and_then(Option::as_ref)
                    .filter(|_| card.subtask.is_none() && card.from.is_none())
                    .map(|thread| routing.labels_about(thread));
                let (subtask_place, from) = named.unwrap_or((card.subtask, card.from.clone()));
                CardOut {
                    owner: pair(&card.owner),
                    dialog: card.dialog,
                    subtask: subtask_place.map(subtask),
                    from: from.as_ref().map(source),
                }
            })
            .collect();
        Ok(json(&cards))
    }

    /// Where an open card goes besides its own thread, as JSON, or undefined.
    pub fn route(
        &self,
        workspace: &str,
        session: &str,
        card: &str,
        settings_input: &str,
    ) -> Result<Option<String>, JsError> {
        let settings = settings(parse("route", settings_input)?);
        let routing = Routing {
            tree: &self.tree,
            settings: &settings,
        };
        let owner = ThreadRef::new(workspace, session);
        let card = dialog(&parse("route", card)?);
        Ok(routing.route(&owner, card).map(|route| {
            json(&RouteOut {
                entry: pair(&route.entry),
                to_agent: route.to_agent,
                agent_decides: route.agent_decides,
                subtask: route.subtask.map(subtask),
                from: route.from.as_ref().map(source),
            })
        }))
    }

    /// The thread a notification for a card names and opens.
    #[wasm_bindgen(js_name = notificationTarget)]
    pub fn notification_target(
        &self,
        workspace: &str,
        session: &str,
        card: &str,
        settings_input: &str,
    ) -> Result<Option<Vec<String>>, JsError> {
        let settings = settings(parse("notificationTarget", settings_input)?);
        let routing = Routing {
            tree: &self.tree,
            settings: &settings,
        };
        let card = dialog(&parse("notificationTarget", card)?);
        Ok(routing
            .notification_target(&ThreadRef::new(workspace, session), card)
            .map(|thread| flat(vec![thread])))
    }

    /// Whether the thread changes its own workflow's plan by itself.
    #[wasm_bindgen(js_name = decidesPlanChanges)]
    pub fn decides_plan_changes(
        &self,
        workspace: &str,
        session: &str,
        settings_input: &str,
    ) -> Result<bool, JsError> {
        let settings = settings(parse("decidesPlanChanges", settings_input)?);
        Ok(Routing {
            tree: &self.tree,
            settings: &settings,
        }
        .decides_plan_changes(&ThreadRef::new(workspace, session)))
    }
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct LeadCardsInput {
    #[serde(flatten)]
    cards: CardsInput,
    workflows: Vec<WorkflowInput>,
    lead: RefInput,
}

/// The places of a lead's open cards that wait for the user.
#[wasm_bindgen(js_name = leadCardsForUser)]
pub fn lead_cards_for_user(input: &str) -> Result<Vec<u32>, JsError> {
    let input: LeadCardsInput = parse("leadCardsForUser", input)?;
    let tree = tree(TreeInput {
        workflows: input.workflows,
        ..TreeInput::default()
    });
    let (dialogs, settings) = cards_input(input.cards);
    Ok(Routing {
        tree: &tree,
        settings: &settings,
    }
    .lead_cards_for_user(&thread_ref(input.lead), &dialogs)
    .into_iter()
    .map(number)
    .collect())
}

// ---------------------------------------------------------------- workflow order

fn indices(places: Vec<usize>) -> Vec<u32> {
    places.into_iter().map(number).collect()
}

/// The order of two subtasks, from their places and the order of their IDs.
#[wasm_bindgen(js_name = compareWorkflowNodes)]
#[must_use]
pub fn compare_workflow_nodes(left: f64, right: f64, by_id: i32) -> i32 {
    let ids = match by_id.signum() {
        -1 => (0, 1),
        1 => (1, 0),
        _ => (0, 0),
    };
    workflow_order::compare_nodes((whole(left), ids.0), (whole(right), ids.1)) as i32
}

/// The subtasks of one plan, parsed once. A call names its subtask as JSON.
#[wasm_bindgen]
pub struct Plan {
    nodes: Vec<Node>,
}

fn one(call: &str, input: &str) -> Result<Node, JsError> {
    Ok(node(parse(call, input)?).node)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RelatedOut {
    upstream: Vec<String>,
    downstream: Vec<String>,
}

#[wasm_bindgen]
impl Plan {
    /// Reads the subtasks, a JSON list.
    #[wasm_bindgen(constructor)]
    pub fn new(input: &str) -> Result<Plan, JsError> {
        Ok(Plan {
            nodes: nodes(parse("Plan", input)?),
        })
    }

    /// The steps of the plan: JSON lists of places.
    #[must_use]
    pub fn steps(&self) -> String {
        json(&workflow_order::steps(&self.nodes))
    }

    /// The places in the subtask's `waitsOn` of the dependencies that are not merged.
    pub fn blocking(&self, subtask: &str) -> Result<Vec<u32>, JsError> {
        Ok(indices(workflow_order::blocking(
            &one("blocking", subtask)?.waits_on,
            &self.nodes,
        )))
    }

    /// The direct blockers of a subtask, as a JSON list of IDs.
    #[wasm_bindgen(js_name = directBlockers)]
    pub fn direct_blockers(&self, subtask: &str) -> Result<String, JsError> {
        let subtask = one("directBlockers", subtask)?;
        Ok(json(&workflow_order::direct_blockers(
            &subtask,
            &self.nodes,
        )))
    }

    /// Whether a subtask is ready to start.
    #[wasm_bindgen(js_name = isQueued)]
    pub fn is_queued(&self, subtask: &str) -> Result<bool, JsError> {
        let subtask = one("isQueued", subtask)?;
        Ok(workflow_order::is_queued(&subtask, &self.nodes))
    }

    /// The blockers that every blocked subtask of `step` has, as a JSON list of IDs.
    #[wasm_bindgen(js_name = sharedBlockers)]
    pub fn shared_blockers(&self, step: &str) -> Result<String, JsError> {
        let step = nodes(parse("sharedBlockers", step)?);
        Ok(json(&workflow_order::shared_blockers(&step, &self.nodes)))
    }

    /// What a subtask waits on and what waits on it, as JSON.
    #[wasm_bindgen(js_name = relatedTasks)]
    #[must_use]
    pub fn related_tasks(&self, task_id: &str) -> String {
        let related = workflow_order::related_tasks(task_id, &self.nodes);
        json(&RelatedOut {
            upstream: related.upstream,
            downstream: related.downstream,
        })
    }

    /// The kind of a subtask, as its place among done, failed, needs you, running, queued,
    /// waiting.
    #[wasm_bindgen(js_name = nodeKind)]
    pub fn node_kind(&self, subtask: &str, lead_waits: bool) -> Result<u32, JsError> {
        let subtask = one("nodeKind", subtask)?;
        let kind = workflow_order::node_kind(&subtask, &self.nodes, lead_waits);
        Ok(number(
            KINDS
                .iter()
                .position(|&known| known == kind)
                .unwrap_or_default(),
        ))
    }
}

/// The name of step `index + 1`, with the saved names as a JSON list or `null`.
#[wasm_bindgen(js_name = milestoneName)]
pub fn milestone_name(milestones: &str, index: u32) -> Result<String, JsError> {
    let milestones: Option<Vec<String>> = parse("milestoneName", milestones)?;
    Ok(workflow_order::milestone_name(
        milestones.as_deref(),
        index as usize,
    ))
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct MilestonesInput {
    before: Vec<NodeInput>,
    after: Vec<NodeInput>,
    stored: Option<Vec<String>>,
    /// Absent when the caller names none.
    given: Option<GivenInput>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct GivenInput {
    /// Absent when the value is not a list; `null` for an entry that is not text.
    names: Option<Vec<Option<String>>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MilestonesOut {
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    names: Option<Vec<String>>,
}

fn milestones_out(result: Result<Option<Vec<String>>, String>) -> String {
    json(&match result {
        Ok(names) => MilestonesOut { error: None, names },
        Err(error) => MilestonesOut {
            error: Some(error),
            names: None,
        },
    })
}

/// The cleaned milestone names of `after`, or why they are refused, as JSON.
#[wasm_bindgen(js_name = checkMilestones)]
pub fn check_milestones(input: &str) -> Result<String, JsError> {
    let input: MilestonesInput = parse("checkMilestones", input)?;
    let given = input.given.unwrap_or_default().names;
    Ok(milestones_out(
        workflow_order::check_milestones(&nodes(input.after), &given).map(Some),
    ))
}

/// The names a plan change would save, or why it is refused, as JSON.
#[wasm_bindgen(js_name = nextMilestones)]
pub fn next_milestones(input: &str) -> Result<String, JsError> {
    let input: MilestonesInput = parse("nextMilestones", input)?;
    let given = input.given.map(|given| given.names);
    Ok(milestones_out(workflow_order::next_milestones(
        &nodes(input.before),
        &nodes(input.after),
        input.stored.as_deref(),
        given.as_ref(),
    )))
}

const KINDS: [NodeKind; 7] = [
    NodeKind::Done,
    NodeKind::Failed,
    NodeKind::NeedsYou,
    NodeKind::Running,
    NodeKind::Queued,
    NodeKind::Waiting,
    NodeKind::Skipped,
];

/// The counts of subtasks of these kinds: `[total, merged, needs you, failed, running, skipped]`.
#[wasm_bindgen(js_name = workflowCounts)]
#[must_use]
pub fn workflow_counts(kinds: &[u8]) -> Vec<u32> {
    let counts = workflow_order::counts(
        kinds
            .iter()
            .filter_map(|&kind| KINDS.get(usize::from(kind)).copied()),
    );
    vec![
        counts.total,
        counts.merged,
        counts.needs_you,
        counts.failed,
        counts.running,
        counts.skipped,
    ]
}

/// The one-line progress of a workflow.
#[wasm_bindgen(js_name = workflowProgressText)]
#[must_use]
pub fn workflow_progress_text(
    total: u32,
    merged: u32,
    needs_you: u32,
    failed: u32,
    running: u32,
    skipped: u32,
) -> String {
    workflow_order::progress_text(workflow_order::Counts {
        total,
        merged,
        needs_you,
        failed,
        running,
        skipped,
    })
}

// ---------------------------------------------------------------- the list

/// The order of two threads by recency, from the order of their times (newer first) and titles.
#[wasm_bindgen(js_name = compareByRecency)]
#[must_use]
pub fn compare_by_recency(by_time: i32, by_title: i32) -> i32 {
    thread_list::compare_recency(by_time.cmp(&0), by_title.cmp(&0)) as i32
}

/// The order of two pinned threads. A place below zero is none; `by_pinned_at` puts the newer pin
/// first and `by_recency` is the order of [`compare_by_recency`].
#[wasm_bindgen(js_name = comparePinnedThreads)]
#[must_use]
pub fn compare_pinned_threads(
    left_place: i32,
    right_place: i32,
    by_pinned_at: i32,
    by_recency: i32,
) -> i32 {
    // Ranks that stand in the two given orders.
    let ranks = |order: i32| match order.signum() {
        -1 => (1, 0),
        1 => (0, 1),
        _ => (0, 0),
    };
    let pinned = ranks(by_pinned_at);
    let recency = ranks(by_recency);
    let key = |place: i32, pinned_at: u32, at: u32| {
        Pinned {
            place: usize::try_from(place).ok(),
            pinned_at,
            stamp: Stamp { at, title: 0 },
        }
        .key()
    };
    key(left_place, pinned.0, recency.0).cmp(&key(right_place, pinned.1, recency.1)) as i32
}

/// The recency section of a time, from 0 (today) to 3 (older). NaN is an unreadable time.
#[wasm_bindgen(js_name = recencyBucket)]
#[must_use]
pub fn recency_bucket(today: f64, week: f64, month: f64, at_ms: f64) -> u32 {
    number(thread_list::recency_bucket(
        [whole(today), whole(week), whole(month)],
        (!at_ms.is_nan()).then(|| whole(at_ms)),
    ))
}

/// Whether a folder or section has more rows than its preview shows.
#[wasm_bindgen(js_name = previewOverflows)]
#[must_use]
pub fn preview_overflows(count: u32) -> bool {
    thread_list::preview_overflows(count as usize)
}

/// How many of `count` rows a folder or section shows.
#[wasm_bindgen(js_name = previewLength)]
#[must_use]
pub fn preview_length(count: u32, expanded: bool) -> u32 {
    number(thread_list::preview_len(count as usize, expanded))
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct DrawnInput {
    children: Vec<usize>,
    task_member: bool,
    open: bool,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct ShownInput {
    collapsed: bool,
    expanded: bool,
    rows: Vec<Option<usize>>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct DrawInput {
    rows: Vec<DrawnInput>,
    roots: Vec<usize>,
    /// List every row, hidden or not.
    all: bool,
    pinned: Vec<usize>,
    shown: Vec<ShownInput>,
    archived: Vec<usize>,
}

fn drawn(rows: Vec<DrawnInput>) -> Vec<Drawn> {
    rows.into_iter()
        .map(|row| Drawn {
            children: row.children,
            task_member: row.task_member,
            open: row.open,
        })
        .collect()
}

/// The rows a tree shows from its roots: places in `rows`.
#[wasm_bindgen(js_name = flattenRows)]
pub fn flatten_rows(input: &str) -> Result<Vec<u32>, JsError> {
    let input: DrawInput = parse("flattenRows", input)?;
    Ok(indices(thread_list::flatten(
        &drawn(input.rows),
        &input.roots,
        input.all,
    )))
}

/// The threads on screen, in shortcut order: places in `rows`.
#[wasm_bindgen(js_name = shortcutOrder)]
pub fn shortcut_order(input: &str) -> Result<Vec<u32>, JsError> {
    let input: DrawInput = parse("shortcutOrder", input)?;
    let shown: Vec<Shown> = input
        .shown
        .into_iter()
        .map(|group| Shown {
            collapsed: group.collapsed,
            expanded: group.expanded,
            rows: group.rows,
        })
        .collect();
    Ok(indices(thread_list::shortcut_order(
        &drawn(input.rows),
        &input.pinned,
        &shown,
        &input.archived,
    )))
}

fn stamp(at: u32, title: u32) -> Stamp {
    Stamp { at, title }
}

fn item(input: ItemInput) -> Item {
    Item {
        folder: input.folder,
        stamp: stamp(input.at, input.title_rank),
        at_ms: input.at_ms.map(whole),
        archived: input.archived,
    }
}

fn list_facts(mut input: ListInput) -> ListFacts {
    let workspaces = input
        .tree
        .workspaces
        .iter_mut()
        .map(|workspace| WorkspaceFacts {
            primary: workspace.primary,
            worktree: workspace.worktree,
            removed: workspace.removed,
            linked: std::mem::take(&mut workspace.linked),
            sessions: workspace
                .sessions
                .iter()
                .map(|session| SessionFacts {
                    stamp: stamp(session.at, session.title_rank),
                    at_ms: session.at_ms.map(whole),
                    pinned_at: session.pinned_at,
                    archive_pending: session.archive_pending,
                    ci_pending: session.ci_pending,
                })
                .collect(),
        })
        .collect();
    let (dialogs, settings) = cards_input(input.cards);
    ListFacts {
        tree: tree(input.tree),
        workspaces,
        workspace_order: input.workspace_order,
        pinned_order: input.pinned_order,
        dialogs,
        settings,
        wakes: input
            .wakes
            .into_iter()
            .map(|wake| Wake {
                active: wake.active,
                thread: wake.thread.map(thread_ref),
                next_run: wake.next_run,
            })
            .collect(),
        merging: input.merging,
        mcp_waiting: input.mcp_waiting,
        starting: input.starting,
        runs: input.runs.into_iter().map(item).collect(),
        starts: input.starts.into_iter().map(item).collect(),
        days: input.days.map(whole),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OwnCardOut<'a> {
    owner: [&'a str; 2],
    dialog: usize,
}

#[allow(
    clippy::struct_excessive_bools,
    reason = "each flag is a separate fact"
)]
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EntryOut<'a> {
    workspace: usize,
    session: usize,
    folder: usize,
    /// "folder", "local", "linked" or "removed".
    environment: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    linked: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    parent: Option<usize>,
    children: &'a [usize],
    task_member: bool,
    task_ci_pending: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    wake: Option<usize>,
    merging: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    role: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    subtask: Option<SubtaskOut>,
    awaiting: bool,
    own_cards: Vec<OwnCardOut<'a>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    progress: Option<&'a str>,
}

/// `["thread" | "run" | "start", place]`.
type RowOut = (&'static str, usize);

fn row(row: Row) -> RowOut {
    match row {
        Row::Thread(index) => ("thread", index),
        Row::Run(index) => ("run", index),
        Row::Start(index) => ("start", index),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GroupOut<'a> {
    folder: usize,
    threads: &'a [usize],
    rows: Vec<RowOut>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SectionOut<'a> {
    bucket: usize,
    threads: &'a [usize],
    rows: Vec<RowOut>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ListOut<'a> {
    entries: Vec<EntryOut<'a>>,
    groups: Vec<GroupOut<'a>>,
    pinned: &'a [usize],
    sections: Vec<SectionOut<'a>>,
    archived: &'a [usize],
    archived_runs: &'a [usize],
    recency: &'a [usize],
}

fn list_out(list: &List) -> ListOut<'_> {
    ListOut {
        entries: list
            .entries
            .iter()
            .map(|entry| {
                let (environment, linked) = match entry.environment {
                    Environment::Folder => ("folder", None),
                    Environment::Local => ("local", None),
                    Environment::Linked(position) => ("linked", Some(position)),
                    Environment::Removed => ("removed", None),
                };
                EntryOut {
                    workspace: entry.workspace,
                    session: entry.session,
                    folder: entry.folder,
                    environment,
                    linked,
                    parent: entry.parent,
                    children: &entry.children,
                    task_member: entry.task_member,
                    task_ci_pending: entry.task_ci_pending,
                    wake: entry.wake,
                    merging: entry.merging,
                    role: entry.role,
                    subtask: entry.subtask.map(subtask),
                    awaiting: entry.awaiting,
                    own_cards: entry
                        .own_cards
                        .iter()
                        .map(|(owner, dialog)| OwnCardOut {
                            owner: pair(owner),
                            dialog: *dialog,
                        })
                        .collect(),
                    progress: entry.progress.as_deref(),
                }
            })
            .collect(),
        groups: list
            .groups
            .iter()
            .map(|group| GroupOut {
                folder: group.folder,
                threads: &group.threads,
                rows: group.rows.iter().copied().map(row).collect(),
            })
            .collect(),
        pinned: &list.pinned,
        sections: list
            .sections
            .iter()
            .map(|section| SectionOut {
                bucket: section.bucket,
                threads: &section.threads,
                rows: section.rows.iter().copied().map(row).collect(),
            })
            .collect(),
        archived: &list.archived,
        archived_runs: &list.archived_runs,
        recency: &list.recency,
    }
}

/// The thread list for the facts in `input`, as JSON.
#[wasm_bindgen(js_name = buildThreadList)]
pub fn build_thread_list(input: &str) -> Result<String, JsError> {
    let list = thread_list::build(&list_facts(parse("buildThreadList", input)?));
    Ok(json(&list_out(&list)))
}
