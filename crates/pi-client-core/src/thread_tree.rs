//! Who leads whom: child links, epic workflows and task workspaces, indexed once for many lookups.

use std::collections::{HashMap, HashSet, VecDeque};

use crate::workflow_order::Node;

/// Whether a folder's threads can be tasks: a lifecycle worktree that is not Freeform.
#[must_use]
pub fn is_task_workspace(worktree: bool, uses_open_spec: bool, freeform: bool) -> bool {
    worktree && uses_open_spec && !freeform
}

/// Names one thread.
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct ThreadRef {
    /// The workspace.
    pub workspace: String,
    /// The session in it.
    pub session: String,
}

impl ThreadRef {
    /// Names a thread.
    pub fn new(workspace: impl Into<String>, session: impl Into<String>) -> Self {
        Self {
            workspace: workspace.into(),
            session: session.into(),
        }
    }

    /// The key the window keeps records of a thread under.
    #[must_use]
    pub fn key(&self) -> String {
        format!("{}:{}", self.workspace, self.session)
    }
}

/// The worker roles of a task, in the order pills and texts list them.
pub const WORKER_ROLES: usize = 4;

/// A thread of a workspace, as far as the lookups read it.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Session {
    /// The session ID.
    pub id: String,
    /// The user archived it.
    pub archived: bool,
}

/// A workspace and its threads.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Workspace {
    /// The workspace ID.
    pub id: String,
    /// A task workspace: a worktree that uses `OpenSpec`.
    pub task: bool,
    /// The project of a worktree.
    pub root: Option<String>,
    /// The threads.
    pub sessions: Vec<Session>,
}

/// One "this thread started that one" link.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Link {
    /// The starting thread.
    pub parent: ThreadRef,
    /// The started thread.
    pub child: ThreadRef,
    /// The worker role, when the link names one.
    pub role: Option<usize>,
}

/// A subtask of a workflow and the thread that leads it.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct WorkflowNode {
    /// The subtask.
    pub node: Node,
    /// The lead, once one started.
    pub lead: Option<ThreadRef>,
}

/// An epic workflow.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Workflow {
    /// The workflow thread.
    pub thread: ThreadRef,
    /// The project the epic belongs to.
    pub project: Option<String>,
    /// The subtasks.
    pub nodes: Vec<WorkflowNode>,
}

impl Workflow {
    /// The subtasks without their leads.
    #[must_use]
    pub fn plan(&self) -> Vec<Node> {
        self.nodes.iter().map(|node| node.node.clone()).collect()
    }
}

/// The thread a read-only thread's user chats with instead.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ReadOnlyKind {
    /// A workflow thread.
    Workflow,
    /// The lead of a task.
    Lead,
}

/// One entry of a task's pill list.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Member {
    /// The lead.
    Lead,
    /// A worker, by the place of its link and its role.
    Worker {
        /// The place in the list of links.
        link: usize,
        /// The role.
        role: usize,
    },
    /// A helper, by the place of its link.
    Helper {
        /// The place in the list of links.
        link: usize,
    },
}

/// The indexed links, workflows and workspaces.
#[derive(Clone, Debug, Default)]
pub struct ThreadTree {
    workspaces: Vec<Workspace>,
    links: Vec<Link>,
    workflows: Vec<Workflow>,
    workspace_index: HashMap<String, usize>,
    parent_of: HashMap<ThreadRef, ThreadRef>,
    children_of: HashMap<ThreadRef, Vec<usize>>,
    first_link_of: HashMap<ThreadRef, usize>,
    lead_of: HashMap<ThreadRef, (usize, usize)>,
}

impl ThreadTree {
    /// Indexes the three lists.
    #[must_use]
    pub fn new(workspaces: Vec<Workspace>, links: Vec<Link>, workflows: Vec<Workflow>) -> Self {
        let mut tree = Self::default();
        for (index, workspace) in workspaces.iter().enumerate() {
            tree.workspace_index
                .entry(workspace.id.clone())
                .or_insert(index);
        }
        for (index, link) in links.iter().enumerate() {
            tree.parent_of
                .insert(link.child.clone(), link.parent.clone());
            tree.children_of
                .entry(link.parent.clone())
                .or_default()
                .push(index);
            tree.first_link_of
                .entry(link.child.clone())
                .or_insert(index);
        }
        for (w, workflow) in workflows.iter().enumerate() {
            for (n, node) in workflow.nodes.iter().enumerate() {
                if let Some(lead) = &node.lead {
                    tree.lead_of.entry(lead.clone()).or_insert((w, n));
                }
            }
        }
        tree.workspaces = workspaces;
        tree.links = links;
        tree.workflows = workflows;
        tree
    }

    /// The workspaces.
    #[must_use]
    pub fn workspaces(&self) -> &[Workspace] {
        &self.workspaces
    }

    /// The links.
    #[must_use]
    pub fn links(&self) -> &[Link] {
        &self.links
    }

    /// The workflows.
    #[must_use]
    pub fn workflows(&self) -> &[Workflow] {
        &self.workflows
    }

    /// The first workspace with this ID.
    #[must_use]
    pub fn workspace(&self, id: &str) -> Option<&Workspace> {
        self.workspace_index
            .get(id)
            .map(|&index| &self.workspaces[index])
    }

    /// The thread.
    #[must_use]
    pub fn session(&self, thread: &ThreadRef) -> Option<&Session> {
        self.workspace(&thread.workspace)?
            .sessions
            .iter()
            .find(|session| session.id == thread.session)
    }

    /// The first link that started this thread.
    #[must_use]
    pub fn link_to(&self, thread: &ThreadRef) -> Option<&Link> {
        self.first_link_of
            .get(thread)
            .map(|&index| &self.links[index])
    }

    /// Where the thread's title stands: its place among the sessions of all workspaces in order,
    /// else the number of sessions plus the place of the link that started it.
    #[must_use]
    pub fn title_place(&self, thread: &ThreadRef) -> Option<usize> {
        let sessions = |workspaces: &[Workspace]| -> usize {
            workspaces.iter().map(|one| one.sessions.len()).sum()
        };
        let own = self
            .workspace_index
            .get(&thread.workspace)
            .and_then(|&index| {
                self.workspaces[index]
                    .sessions
                    .iter()
                    .position(|session| session.id == thread.session)
                    .map(|place| sessions(&self.workspaces[..index]) + place)
            });
        own.or_else(|| {
            self.first_link_of
                .get(thread)
                .map(|&link| sessions(&self.workspaces) + link)
        })
    }

    /// The places of the workflow and subtask that `thread` leads, whatever the subtask's status.
    #[must_use]
    pub fn workflow_lead_of(&self, thread: &ThreadRef) -> Option<(usize, usize)> {
        self.lead_of.get(thread).copied()
    }

    /// The place of the first workflow that runs in this thread.
    #[must_use]
    pub fn workflow_in(&self, thread: &ThreadRef) -> Option<usize> {
        self.workflows
            .iter()
            .position(|workflow| workflow.thread == *thread)
    }

    /// The thread at the top of the links of `thread`: itself when it has no parent.
    #[must_use]
    pub fn top_thread_of(&self, thread: &ThreadRef) -> ThreadRef {
        let mut seen = HashSet::from([thread]);
        let mut current = thread;
        while let Some(parent) = self.parent_of.get(current) {
            if !seen.insert(parent) {
                break;
            }
            current = parent;
        }
        current.clone()
    }

    /// The lead of the task, or `None` when the thread is no task thread.
    #[must_use]
    pub fn task_lead_of(&self, thread: &ThreadRef) -> Option<ThreadRef> {
        self.workspace(&thread.workspace)?
            .task
            .then(|| self.top_thread_of(thread))
    }

    /// Why a task or workflow thread is read-only, and the thread to chat with instead. `None`
    /// means it is writable.
    #[must_use]
    pub fn read_only_entry_of(&self, thread: &ThreadRef) -> Option<(ReadOnlyKind, ThreadRef)> {
        if let Some((workflow, _)) = self.workflow_lead_of(&self.top_thread_of(thread)) {
            return Some((
                ReadOnlyKind::Workflow,
                self.workflows[workflow].thread.clone(),
            ));
        }
        let lead = self.task_lead_of(thread)?;
        (lead != *thread && self.session(&lead).is_some()).then_some((ReadOnlyKind::Lead, lead))
    }

    fn child_links(&self, parent: &ThreadRef) -> &[usize] {
        self.children_of.get(parent).map_or(&[], Vec::as_slice)
    }

    /// The pill list: the lead, then unarchived workers in role order, then unarchived helpers,
    /// oldest first (the links list the newest child first). The open thread stays when archived.
    /// `None` outside a task, empty when the lead's thread is missing.
    #[must_use]
    pub fn task_threads_of(&self, thread: &ThreadRef) -> Option<Vec<Member>> {
        let lead = self.task_lead_of(thread)?;
        let mut members = Vec::new();
        let mut visited = HashSet::from([lead.clone()]);
        let mut queue = VecDeque::from([lead.clone()]);
        while let Some(parent) = queue.pop_front() {
            for &index in self.child_links(&parent) {
                let child = &self.links[index].child;
                if visited.insert(child.clone()) {
                    members.push(index);
                    queue.push_back(child.clone());
                }
            }
        }
        if self.session(&lead).is_none() {
            return Some(Vec::new());
        }
        members.sort_by(|a, b| b.cmp(a));
        members.retain(|&index| {
            let child = &self.links[index].child;
            self.session(child)
                .is_some_and(|session| !session.archived || child == thread)
        });
        let mut list = vec![Member::Lead];
        for role in 0..WORKER_ROLES {
            list.extend(
                members
                    .iter()
                    .filter(|&&link| self.links[link].role == Some(role))
                    .map(|&link| Member::Worker { link, role }),
            );
        }
        list.extend(
            members
                .iter()
                .filter(|&&link| self.links[link].role.is_none())
                .map(|&link| Member::Helper { link }),
        );
        Some(list)
    }

    /// Every thread started by `target`, directly or through its children: breadth first, each
    /// once.
    #[must_use]
    pub fn descendants(&self, target: &ThreadRef) -> Vec<ThreadRef> {
        let mut seen = HashSet::from([target.clone()]);
        let mut found = Vec::new();
        let mut queue = VecDeque::from([target.clone()]);
        while let Some(parent) = queue.pop_front() {
            for &index in self.child_links(&parent) {
                let child = &self.links[index].child;
                if seen.insert(child.clone()) {
                    found.push(child.clone());
                    queue.push_back(child.clone());
                }
            }
        }
        found
    }

    fn leads_run_by<'a>(
        &'a self,
        thread: &'a ThreadRef,
    ) -> impl Iterator<Item = &'a ThreadRef> + 'a {
        self.workflows
            .iter()
            .filter(move |workflow| workflow.thread == *thread)
            .flat_map(|workflow| workflow.nodes.iter().filter_map(|node| node.lead.as_ref()))
    }

    /// The subtask leads of a workflow thread, each followed by its descendants. Empty when
    /// `target` runs no workflow.
    #[must_use]
    pub fn workflow_tree_of(&self, target: &ThreadRef) -> Vec<ThreadRef> {
        let mut tree = Vec::new();
        for lead in self.leads_run_by(target) {
            tree.push(lead.clone());
            tree.extend(self.descendants(lead));
        }
        tree
    }

    /// The open threads archived with `target`: its descendants, then a workflow's leads and their
    /// workers. A thread in both is listed twice.
    #[must_use]
    pub fn archive_family(&self, target: &ThreadRef) -> Vec<ThreadRef> {
        let open = |thread: &ThreadRef| {
            self.workspace(&thread.workspace).is_some_and(|workspace| {
                workspace
                    .sessions
                    .iter()
                    .any(|session| session.id == thread.session && !session.archived)
            })
        };
        let mut family = self.descendants(target);
        family.extend(self.workflow_tree_of(target));
        family.retain(open);
        family
    }

    /// Every thread under `target`, each after the threads under it; `target` is left out.
    #[must_use]
    pub fn archive_order_under(&self, target: &ThreadRef) -> Vec<ThreadRef> {
        fn visit(
            tree: &ThreadTree,
            parent: &ThreadRef,
            seen: &mut HashSet<ThreadRef>,
            ordered: &mut Vec<ThreadRef>,
        ) {
            let linked = tree
                .child_links(parent)
                .iter()
                .rev()
                .map(|&index| &tree.links[index].child);
            for child in linked.chain(tree.leads_run_by(parent)) {
                if seen.insert(child.clone()) {
                    visit(tree, child, seen, ordered);
                    ordered.push(child.clone());
                }
            }
        }
        let mut seen = HashSet::from([target.clone()]);
        let mut ordered = Vec::new();
        visit(self, target, &mut seen, &mut ordered);
        ordered
    }
}
