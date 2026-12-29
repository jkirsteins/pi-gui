//! The thread list: which rows it has, how they nest and in which order they stand.
//!
//! The caller keeps its own workspaces, threads, runs and starts. It hands in facts about them and
//! gets back places in its own lists. Text order is the platform's: every text that decides an
//! order comes as a rank, and equal texts have equal ranks.

use std::cmp::Reverse;
use std::collections::{HashMap, HashSet};

use crate::thread_cards::{Dialogs, Routing, Settings};
use crate::thread_marks::has_top_row;
use crate::thread_tree::{ThreadRef, ThreadTree, Workflow};
use crate::workflow_order::{self, NodeStatus};

/// How many rows a folder or a section shows before "show all".
pub const HISTORY_PREVIEW_LIMIT: usize = 5;

/// The number of recency sections.
pub const BUCKETS: usize = 4;

/// What decides the order of a row: the newer activity first, then the title.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Stamp {
    /// The rank of the last activity time.
    pub at: u32,
    /// The rank of the title.
    pub title: u32,
}

impl Stamp {
    fn key(self) -> (Reverse<u32>, u32) {
        (Reverse(self.at), self.title)
    }
}

/// List facts of one thread.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
#[allow(
    clippy::struct_excessive_bools,
    reason = "each flag is a separate fact about the thread"
)]
pub struct SessionFacts {
    /// Its order.
    pub stamp: Stamp,
    /// The last activity in milliseconds since the epoch; `None` when the time is unreadable.
    pub at_ms: Option<i64>,
    /// The rank of the time it was pinned, when it is pinned.
    pub pinned_at: Option<u32>,
    /// An archive of it is pending.
    pub archive_pending: bool,
    /// Its title says that it waits on CI.
    pub ci_pending: bool,
    /// A run in it waits for an MCP server.
    pub mcp_waiting: bool,
}

/// List facts of one workspace, in step with the same workspace of the tree.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct WorkspaceFacts {
    /// A project folder.
    pub primary: bool,
    /// A linked worktree.
    pub worktree: bool,
    /// Its worktree was removed.
    pub removed: bool,
    /// The workspace of each linked worktree of a project folder, in order.
    pub linked: Vec<Option<String>>,
    /// The threads, in step with the tree's.
    pub sessions: Vec<SessionFacts>,
}

/// A scheduled task, as far as the list reads it.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Wake {
    /// The task is active.
    pub active: bool,
    /// The thread it runs in, when it runs in an existing one.
    pub thread: Option<ThreadRef>,
    /// The next run, as an ISO 8601 time.
    pub next_run: Option<String>,
}

/// A script run or a thread start, which have rows of their own.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Item {
    /// The folder it belongs to.
    pub folder: String,
    /// Its order.
    pub stamp: Stamp,
    /// The activity in milliseconds since the epoch; `None` when the time is unreadable.
    pub at_ms: Option<i64>,
    /// It was archived.
    pub archived: bool,
}

/// Everything the list reads.
#[derive(Clone, Debug, Default)]
pub struct ListFacts {
    /// The threads, links and workflows.
    pub tree: ThreadTree,
    /// The list facts of the tree's workspaces.
    pub workspaces: Vec<WorkspaceFacts>,
    /// The order the user gave the project folders.
    pub workspace_order: Vec<String>,
    /// The order the user gave pinned threads.
    pub pinned_order: Vec<String>,
    /// The open cards.
    pub dialogs: Dialogs,
    /// The saved decisions.
    pub settings: Settings,
    /// The scheduled tasks.
    pub wakes: Vec<Wake>,
    /// The keys of the threads in the merge queue.
    pub merging: HashSet<String>,
    /// The keys of the threads that are still starting and show only as their start.
    pub starting: HashSet<String>,
    /// The script runs.
    pub runs: Vec<Item>,
    /// The thread starts.
    pub starts: Vec<Item>,
    /// The starts of today, of 7 days ago and of 30 days ago, in milliseconds since the epoch.
    pub days: [i64; 3],
}

/// Where a thread's workspace stands to its folder.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Environment {
    /// The folder is a worktree itself.
    #[default]
    Folder,
    /// The project folder.
    Local,
    /// A linked worktree, by its place among the folder's linked worktrees.
    Linked(usize),
    /// A removed worktree.
    Removed,
}

/// One thread of the list.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
#[allow(
    clippy::struct_excessive_bools,
    reason = "each flag is a separate fact about the row"
)]
pub struct Entry {
    /// The place of its workspace.
    pub workspace: usize,
    /// The place of the thread in the workspace.
    pub session: usize,
    /// The place of the folder's workspace.
    pub folder: usize,
    /// How its workspace stands to the folder.
    pub environment: Environment,
    /// The entry it is nested under.
    pub parent: Option<usize>,
    /// The entries nested under it, most recent first.
    pub children: Vec<usize>,
    /// A worker or helper of a task: no row of its own at the top.
    pub task_member: bool,
    /// A task member whose lead waits on CI.
    pub task_ci_pending: bool,
    /// The place of the scheduled task that wakes it first.
    pub wake: Option<usize>,
    /// Its row shows its place in the merge queue.
    pub merging: bool,
    /// Its worker role.
    pub role: Option<usize>,
    /// The places of the workflow and subtask it leads.
    pub subtask: Option<(usize, usize)>,
    /// It waits for an answer.
    pub awaiting: bool,
    /// The open cards a quick answer could answer: empty unless all are the thread's own.
    pub own_cards: Vec<(ThreadRef, usize)>,
    /// The progress of the workflow that runs in it.
    pub progress: Option<String>,
}

/// One row of a folder or section.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Row {
    /// An entry.
    Thread(usize),
    /// A script run.
    Run(usize),
    /// A thread start.
    Start(usize),
}

/// The threads and rows of one folder.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Group {
    /// The place of the folder's workspace.
    pub folder: usize,
    /// Its history threads.
    pub threads: Vec<usize>,
    /// Its history threads, live runs and starts, newest first.
    pub rows: Vec<Row>,
}

/// The threads and rows of one recency section.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Section {
    /// Today, last 7 days, last 30 days or older, as 0 to 3.
    pub bucket: usize,
    /// Its history threads.
    pub threads: Vec<usize>,
    /// Its history threads, live runs and starts, newest first.
    pub rows: Vec<Row>,
}

/// The list. Every number is a place in [`List::entries`] unless it says otherwise.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct List {
    /// The entries.
    pub entries: Vec<Entry>,
    /// The folders, as places among the workspaces, each with its threads and rows.
    pub groups: Vec<Group>,
    /// Pinned threads.
    pub pinned: Vec<usize>,
    /// The sections that have rows.
    pub sections: Vec<Section>,
    /// Archived threads.
    pub archived: Vec<usize>,
    /// Archived runs, as places among the runs.
    pub archived_runs: Vec<usize>,
    /// Every unarchived entry, most recent first.
    pub recency: Vec<usize>,
}

/// The folders: project folders in the user's order, then worktrees whose project is missing.
fn folders(facts: &ListFacts) -> Vec<usize> {
    let workspaces = facts.tree.workspaces();
    let place = |index: usize| {
        facts
            .workspace_order
            .iter()
            .position(|id| *id == workspaces[index].id)
    };
    let mut roots: Vec<usize> = (0..workspaces.len())
        .filter(|&index| facts.workspaces[index].primary)
        .collect();
    // A folder the user has not placed comes first.
    roots.sort_by_key(|&index| place(index));
    roots.extend((0..workspaces.len()).filter(|&index| {
        facts.workspaces[index].worktree
            && facts
                .tree
                .workspace(workspaces[index].root.as_deref().unwrap_or(""))
                .is_none()
    }));
    roots
}

/// Where every thread of every folder is, in the order the folders list them.
fn collect(facts: &ListFacts, folders: &[usize]) -> Vec<Entry> {
    let workspaces = facts.tree.workspaces();
    let by_id: HashMap<&str, usize> = workspaces
        .iter()
        .enumerate()
        .map(|(index, workspace)| (workspace.id.as_str(), index))
        .collect();
    let mut entries = Vec::new();
    for &folder in folders {
        let mut add = |workspace: usize, environment: Environment| {
            entries.extend(
                (0..workspaces[workspace].sessions.len()).map(|session| Entry {
                    workspace,
                    session,
                    folder,
                    environment,
                    ..Entry::default()
                }),
            );
        };
        if !facts.workspaces[folder].primary {
            add(folder, Environment::Folder);
            continue;
        }
        add(folder, Environment::Local);
        let mut linked = HashSet::new();
        for (position, id) in facts.workspaces[folder].linked.iter().enumerate() {
            if let Some(&workspace) = id.as_deref().and_then(|id| by_id.get(id)) {
                linked.insert(workspaces[workspace].id.as_str());
                add(workspace, Environment::Linked(position));
            }
        }
        // A removed worktree is gone from git, but its threads stay listed, read-only.
        for (index, workspace) in workspaces.iter().enumerate() {
            if facts.workspaces[index].removed
                && workspace.root.as_deref() == Some(&workspaces[folder].id)
                && !linked.contains(workspace.id.as_str())
            {
                add(index, Environment::Removed);
            }
        }
    }
    entries
}

/// The thread of an entry.
fn thread_of(tree: &ThreadTree, entry: &Entry) -> ThreadRef {
    let workspace = &tree.workspaces()[entry.workspace];
    ThreadRef::new(&workspace.id, &workspace.sessions[entry.session].id)
}

fn progress(facts: &ListFacts, routing: Routing<'_>, workflow: &Workflow) -> String {
    let nodes = workflow.plan();
    let values = routing.settings.workflow_values(workflow);
    let kinds = workflow.nodes.iter().map(|node| {
        let lead_waits = node.node.status == NodeStatus::Running
            && node.lead.as_ref().is_some_and(|lead| {
                facts.dialogs.get(&lead.key()).is_some_and(|open| {
                    open.iter()
                        .any(|&dialog| !crate::thread_cards::goes_to_entry_agent(dialog, &values))
                })
            });
        workflow_order::node_kind(&node.node, &nodes, lead_waits)
    });
    workflow_order::progress_text(workflow_order::counts(kinds))
}

/// Fills in everything an entry says about its own thread.
fn describe(facts: &ListFacts, entries: &mut [Entry], threads: &[ThreadRef]) {
    let tree = &facts.tree;
    let routing = Routing {
        tree,
        settings: &facts.settings,
    };
    let mut workflows = HashMap::new();
    let mut leads = HashMap::new();
    for (w, workflow) in tree.workflows().iter().enumerate() {
        workflows.insert(&workflow.thread, progress(facts, routing, workflow));
        for (n, node) in workflow.nodes.iter().enumerate() {
            if let Some(lead) = &node.lead {
                leads.insert(lead, (w, n));
            }
        }
    }
    let roles: HashMap<&ThreadRef, usize> = tree
        .links()
        .iter()
        .filter_map(|link| link.role.map(|role| (&link.child, role)))
        .collect();
    let mut wakes: HashMap<&ThreadRef, (usize, &str)> = HashMap::new();
    for (index, wake) in facts.wakes.iter().enumerate() {
        let (true, Some(thread), Some(at)) = (wake.active, &wake.thread, &wake.next_run) else {
            continue;
        };
        if at.is_empty() {
            continue;
        }
        if wakes
            .get(thread)
            .is_none_or(|&(_, known)| at.as_str() < known)
        {
            wakes.insert(thread, (index, at));
        }
    }
    let ci_pending = |thread: &ThreadRef| {
        let workspace = tree
            .workspaces()
            .iter()
            .rposition(|w| w.id == thread.workspace)?;
        let session = tree.workspaces()[workspace]
            .sessions
            .iter()
            .rposition(|s| s.id == thread.session)?;
        Some(facts.workspaces[workspace].sessions[session].ci_pending)
    };
    let mut pending: HashMap<ThreadRef, bool> = HashMap::new();
    for (entry, thread) in entries.iter_mut().zip(threads) {
        let cards = routing.cards(thread, &facts.dialogs);
        entry.awaiting = !cards.is_empty()
            || facts.workspaces[entry.workspace].sessions[entry.session].mcp_waiting;
        if cards
            .iter()
            .all(|card| card.owner.session == thread.session)
        {
            entry.own_cards = cards
                .into_iter()
                .map(|card| (card.owner, card.dialog))
                .collect();
        }
        let lead = tree.task_lead_of(thread);
        entry.task_member = lead.as_ref().is_some_and(|lead| lead != thread);
        if entry.task_member
            && let Some(lead) = lead
        {
            entry.task_ci_pending = *pending
                .entry(lead)
                .or_insert_with_key(|lead| ci_pending(lead) == Some(true));
        }
        entry.wake = wakes.get(thread).map(|&(index, _)| index);
        entry.merging = facts.merging.contains(&thread.key()) && !entry.task_member;
        entry.role = roles.get(thread).copied();
        entry.subtask = leads.get(thread).copied();
        entry.progress = workflows.get(thread).cloned();
    }
}

struct Order<'a> {
    facts: &'a ListFacts,
    entries: &'a [Entry],
}

impl Order<'_> {
    fn session(&self, index: usize) -> SessionFacts {
        let entry = &self.entries[index];
        self.facts.workspaces[entry.workspace].sessions[entry.session]
    }

    fn archived(&self, index: usize) -> bool {
        let entry = &self.entries[index];
        self.facts.tree.workspaces()[entry.workspace].sessions[entry.session].archived
    }

    fn by_recency(&self, list: &mut [usize]) {
        list.sort_by_key(|&index| self.session(index).stamp.key());
    }

    fn stamp(&self, row: Row) -> Stamp {
        match row {
            Row::Thread(index) => self.session(index).stamp,
            Row::Run(index) => self.facts.runs[index].stamp,
            Row::Start(index) => self.facts.starts[index].stamp,
        }
    }

    fn rows(&self, threads: &[usize], others: impl Iterator<Item = Row>) -> Vec<Row> {
        let mut rows: Vec<Row> = threads
            .iter()
            .map(|&index| Row::Thread(index))
            .chain(others)
            .collect();
        rows.sort_by_key(|&row| self.stamp(row).key());
        rows
    }
}

/// Where a pinned thread stands.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Pinned {
    /// Its place in the order the user gave.
    pub place: Option<usize>,
    /// The rank of the time it was pinned.
    pub pinned_at: u32,
    /// Its recency.
    pub stamp: Stamp,
}

impl Pinned {
    /// The order of pinned threads: the user's order, then the newest pin, then recency.
    #[must_use]
    pub fn key(self) -> (bool, usize, Reverse<u32>, Reverse<u32>, u32) {
        (
            self.place.is_none(),
            self.place.unwrap_or(0),
            Reverse(self.pinned_at),
            Reverse(self.stamp.at),
            self.stamp.title,
        )
    }
}

/// Nests each child thread under its parent's row. A child stays a top-level row when it is
/// pinned or archived, its parent is archived or missing, or the saved links form a cycle, so
/// every thread stays reachable.
fn nest(facts: &ListFacts, entries: &mut [Entry], threads: &[ThreadRef], listed: &[usize]) {
    let by_thread: HashMap<&ThreadRef, usize> = listed
        .iter()
        .map(|&index| (&threads[index], index))
        .collect();
    let order = Order {
        facts,
        entries: &*entries,
    };
    let subtasks = facts.tree.workflows().iter().flat_map(|workflow| {
        workflow
            .nodes
            .iter()
            .filter_map(|node| Some((&workflow.thread, node.lead.as_ref()?)))
    });
    // Leads are top-level threads; a workflow only nests them in this view.
    let links = facts
        .tree
        .links()
        .iter()
        .map(|link| (&link.parent, &link.child))
        .chain(subtasks);
    let mut parent_of: HashMap<usize, usize> = HashMap::new();
    let mut nested = Vec::new();
    for (parent, child) in links {
        let (Some(&child), Some(&parent)) = (by_thread.get(child), by_thread.get(parent)) else {
            continue;
        };
        if child == parent || parent_of.contains_key(&child) || order.archived(child) {
            continue;
        }
        if order.session(child).pinned_at.is_some() && !entries[child].task_member {
            continue;
        }
        if order.archived(parent) {
            continue;
        }
        parent_of.insert(child, parent);
        nested.push(child);
    }
    for &start in &nested {
        if !parent_of.contains_key(&start) {
            continue;
        }
        let mut path = HashSet::new();
        let mut cursor = Some(start);
        while let Some(index) = cursor {
            if !path.insert(index) {
                parent_of.remove(&index);
                break;
            }
            cursor = parent_of.get(&index).copied();
        }
    }
    let mut children: HashMap<usize, Vec<usize>> = HashMap::new();
    for &child in &nested {
        if let Some(&parent) = parent_of.get(&child) {
            children.entry(parent).or_default().push(child);
        }
    }
    for list in children.values_mut() {
        order.by_recency(list);
    }
    for (parent, list) in children {
        entries[parent].children = list;
    }
    for (child, parent) in parent_of {
        entries[child].parent = Some(parent);
    }
}

fn bucket(days: [i64; 3], at_ms: Option<i64>) -> usize {
    at_ms.map_or(BUCKETS - 1, |at| {
        days.iter()
            .position(|&start| at >= start)
            .unwrap_or(BUCKETS - 1)
    })
}

/// The starts, and the runs that are not archived, whose folder is listed.
struct Others<'a> {
    facts: &'a ListFacts,
    rows: Vec<Row>,
}

impl<'a> Others<'a> {
    fn item(&self, row: Row) -> Option<&'a Item> {
        match row {
            Row::Run(index) => Some(&self.facts.runs[index]),
            Row::Start(index) => Some(&self.facts.starts[index]),
            Row::Thread(_) => None,
        }
    }
}

fn groups(
    order: &Order<'_>,
    folders: &[usize],
    history: &[usize],
    others: &Others<'_>,
) -> Vec<Group> {
    let workspaces = order.facts.tree.workspaces();
    folders
        .iter()
        .map(|&folder| {
            let id = &workspaces[folder].id;
            let threads: Vec<usize> = history
                .iter()
                .copied()
                .filter(|&index| workspaces[order.entries[index].folder].id == *id)
                .collect();
            let rows = order.rows(
                &threads,
                others
                    .rows
                    .iter()
                    .copied()
                    .filter(|&row| others.item(row).is_some_and(|item| item.folder == *id)),
            );
            Group {
                folder,
                threads,
                rows,
            }
        })
        .collect()
}

fn sections(order: &Order<'_>, history: &[usize], others: &Others<'_>) -> Vec<Section> {
    let days = order.facts.days;
    let mut held: [(Vec<usize>, Vec<Row>); BUCKETS] = Default::default();
    for &index in history {
        held[bucket(days, order.session(index).at_ms)].0.push(index);
    }
    for &row in &others.rows {
        if let Some(item) = others.item(row) {
            held[bucket(days, item.at_ms)].1.push(row);
        }
    }
    held.into_iter()
        .enumerate()
        .filter(|(_, (threads, others))| !threads.is_empty() || !others.is_empty())
        .map(|(bucket, (threads, others))| {
            let rows = order.rows(&threads, others.into_iter());
            Section {
                bucket,
                threads,
                rows,
            }
        })
        .collect()
}

fn pinned(order: &Order<'_>, mut list: Vec<usize>) -> Vec<usize> {
    let facts = order.facts;
    let places: HashMap<&str, usize> = facts
        .pinned_order
        .iter()
        .enumerate()
        .map(|(place, key)| (key.as_str(), place))
        .collect();
    list.sort_by_key(|&index| {
        let session = order.session(index);
        Pinned {
            place: places
                .get(thread_of(&facts.tree, &order.entries[index]).key().as_str())
                .copied(),
            pinned_at: session.pinned_at.unwrap_or(0),
            stamp: session.stamp,
        }
        .key()
    });
    list
}

fn arrange(facts: &ListFacts, folders: &[usize], entries: Vec<Entry>, listed: &[usize]) -> List {
    let order = Order {
        facts,
        entries: &entries,
    };
    let entry = |index: usize| &entries[index];
    let select = |keep: &dyn Fn(usize) -> bool| -> Vec<usize> {
        listed
            .iter()
            .copied()
            .filter(|&index| keep(index))
            .collect()
    };
    let pinned = pinned(
        &order,
        select(&|index| {
            !entry(index).task_member
                && !order.archived(index)
                && order.session(index).pinned_at.is_some()
        }),
    );
    let mut history = select(&|index| {
        !order.archived(index)
            && order.session(index).pinned_at.is_none()
            && has_top_row(entry(index).task_member, entry(index).parent.is_some())
    });
    order.by_recency(&mut history);
    let mut archived = select(&|index| !entry(index).task_member && order.archived(index));
    order.by_recency(&mut archived);
    let mut recency = select(&|index| !order.archived(index));
    order.by_recency(&mut recency);

    let workspaces = facts.tree.workspaces();
    let folder_ids: HashSet<&str> = folders.iter().map(|&f| workspaces[f].id.as_str()).collect();
    let in_folders = |item: &Item| folder_ids.contains(item.folder.as_str());
    let runs: Vec<usize> = (0..facts.runs.len())
        .filter(|&index| in_folders(&facts.runs[index]))
        .collect();
    let mut archived_runs: Vec<usize> = runs
        .iter()
        .copied()
        .filter(|&index| facts.runs[index].archived)
        .collect();
    archived_runs.sort_by_key(|&index| facts.runs[index].stamp.key());
    let others = Others {
        facts,
        rows: runs
            .into_iter()
            .filter(|&index| !facts.runs[index].archived)
            .map(Row::Run)
            .chain(
                (0..facts.starts.len())
                    .filter(|&index| in_folders(&facts.starts[index]))
                    .map(Row::Start),
            )
            .collect(),
    };
    let groups = groups(&order, folders, &history, &others);
    let sections = sections(&order, &history, &others);

    List {
        entries,
        groups,
        pinned,
        sections,
        archived,
        archived_runs,
        recency,
    }
}

/// The order of two threads by recency, from the order of their times (the newer first) and of
/// their titles.
#[must_use]
pub fn compare_recency(
    by_time: std::cmp::Ordering,
    by_title: std::cmp::Ordering,
) -> std::cmp::Ordering {
    by_time.then(by_title)
}

/// The recency section of a time, as 0 to 3; an unreadable time is the oldest.
#[must_use]
pub fn recency_bucket(days: [i64; 3], at_ms: Option<i64>) -> usize {
    bucket(days, at_ms)
}

/// Builds the list.
#[must_use]
pub fn build(facts: &ListFacts) -> List {
    let folders = folders(facts);
    let mut entries = collect(facts, &folders);
    entries.retain(|entry| {
        let thread = thread_of(&facts.tree, entry);
        !facts.starting.contains(&thread.key())
            && !facts.workspaces[entry.workspace].sessions[entry.session].archive_pending
    });
    let threads: Vec<ThreadRef> = entries
        .iter()
        .map(|entry| thread_of(&facts.tree, entry))
        .collect();
    describe(facts, &mut entries, &threads);
    // A thread listed twice keeps one row, the later one.
    let last: HashMap<&ThreadRef, usize> = threads
        .iter()
        .enumerate()
        .map(|(index, thread)| (thread, index))
        .collect();
    let listed: Vec<usize> = threads.iter().map(|thread| last[thread]).collect();
    nest(facts, &mut entries, &threads, &listed);
    arrange(facts, &folders, entries, &listed)
}

/// A row of the drawn list, as far as opening and closing it reads it.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Drawn {
    /// The rows nested under it.
    pub children: Vec<usize>,
    /// A task member, which an open parent does not draw.
    pub task_member: bool,
    /// Its children show.
    pub open: bool,
}

/// The rows a tree shows from `roots`, in order. When `all` every row is listed, hidden or not.
#[must_use]
pub fn flatten(rows: &[Drawn], roots: &[usize], all: bool) -> Vec<usize> {
    let mut result = Vec::new();
    let mut pending: Vec<usize> = roots.iter().rev().copied().collect();
    while let Some(index) = pending.pop() {
        result.push(index);
        let row = &rows[index];
        if all || row.open {
            pending.extend(
                row.children
                    .iter()
                    .rev()
                    .copied()
                    .filter(|&child| all || !rows[child].task_member),
            );
        }
    }
    result
}

/// Whether a folder or section has more rows than its preview shows.
#[must_use]
pub fn preview_overflows(count: usize) -> bool {
    count > HISTORY_PREVIEW_LIMIT
}

/// How many of `count` rows a folder or section shows.
#[must_use]
pub fn preview_len(count: usize, expanded: bool) -> usize {
    if expanded {
        count
    } else {
        count.min(HISTORY_PREVIEW_LIMIT)
    }
}

/// One folder or section of the drawn list.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Shown {
    /// It is folded shut: none of its rows is on screen.
    pub collapsed: bool,
    /// It shows all rows.
    pub expanded: bool,
    /// Its rows; `None` for a run or a start.
    pub rows: Vec<Option<usize>>,
}

/// The threads on screen, in the order the number shortcuts count them.
#[must_use]
pub fn shortcut_order(
    rows: &[Drawn],
    pinned: &[usize],
    shown: &[Shown],
    archived: &[usize],
) -> Vec<usize> {
    let history = shown
        .iter()
        .filter(|group| !group.collapsed)
        .flat_map(|group| {
            group.rows[..preview_len(group.rows.len(), group.expanded)]
                .iter()
                .flatten()
                .copied()
        });
    let roots: Vec<usize> = pinned
        .iter()
        .copied()
        .chain(history)
        .chain(archived.iter().copied())
        .collect();
    flatten(rows, &roots, false)
}
