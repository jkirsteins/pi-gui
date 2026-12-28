//! Which open cards a thread shows, and where a card of another thread goes.

use std::collections::HashMap;

use crate::thread_tree::{ReadOnlyKind, ThreadRef, ThreadTree, Workflow};

/// The number of decision types.
pub const DECISION_TYPES: usize = 10;

/// The decision types, in the order a lead's settings list them.
pub const DECISION_TYPE_NAMES: [&str; DECISION_TYPES] = [
    "question",
    "backlog",
    "understanding",
    "design",
    "amendment",
    "worker_model",
    "task_kind",
    "waive_checks",
    "merge",
    "done",
];

/// The place of "Other questions" among the decision types.
pub const QUESTION_TYPE: usize = 0;

/// The place of "Design and plan approval" among the decision types.
pub const DESIGN_TYPE: usize = 3;

/// One saved choice per decision type: `Some(true)` lets the lead decide, `Some(false)` asks the
/// user, `None` saves nothing.
pub type Choices = [Option<bool>; DECISION_TYPES];

/// The decision settings a user saved.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Settings {
    /// Defaults by project.
    pub defaults: HashMap<String, Choices>,
    /// Pins by thread key.
    pub pins: HashMap<String, Choices>,
}

/// The value of one decision type for a thread.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Resolved {
    /// The lead decides.
    pub lead: bool,
    /// The thread has its own pin.
    pub pinned: bool,
}

/// The pin, else the project default, else "ask".
#[must_use]
pub fn resolve(pins: Option<&Choices>, defaults: Option<&Choices>) -> [Resolved; DECISION_TYPES] {
    std::array::from_fn(|index| {
        let pin = pins.and_then(|choices| choices[index]);
        Resolved {
            lead: pin
                .or_else(|| defaults.and_then(|choices| choices[index]))
                .unwrap_or(false),
            pinned: pin.is_some(),
        }
    })
}

impl Settings {
    /// The values for a thread of a project.
    #[must_use]
    pub fn values(&self, project: &str, thread: Option<&ThreadRef>) -> [Resolved; DECISION_TYPES] {
        let pins = thread.and_then(|thread| self.pins.get(&thread.key()));
        resolve(pins, self.defaults.get(project))
    }

    /// The values of a workflow thread.
    #[must_use]
    pub fn workflow_values(&self, workflow: &Workflow) -> [Resolved; DECISION_TYPES] {
        let project = workflow
            .project
            .as_deref()
            .unwrap_or(&workflow.thread.workspace);
        self.values(project, Some(&workflow.thread))
    }
}

/// An open card, as far as routing reads it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Dialog {
    /// A choice or a confirmation, which an agent can answer. A text prompt is not.
    pub answerable: bool,
    /// The place of its decision type.
    pub decision_type: usize,
}

/// The open cards of every thread that has one, by thread key.
pub type Dialogs = HashMap<String, Vec<Dialog>>;

/// Whether the entry point's agent answers a card, not the user.
#[must_use]
pub fn goes_to_entry_agent(dialog: Dialog, values: &[Resolved; DECISION_TYPES]) -> bool {
    dialog.answerable
        && values
            .get(dialog.decision_type)
            .is_some_and(|value| value.lead)
}

/// Where a card of a worker or helper comes from.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Source {
    /// A worker role, as a place in the list of role labels.
    Role(usize),
    /// A thread title, which may be empty.
    Title(String),
}

/// Where an open card goes besides its own thread.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Route {
    /// The thread that shows the copy, or whose agent answers.
    pub entry: ThreadRef,
    /// The entry point's agent answers it; the user sees no copy.
    pub to_agent: bool,
    /// The places of the workflow and subtask, set in an epic.
    pub subtask: Option<(usize, usize)>,
    /// The raising thread, set for a card of a thread under a lead.
    pub from: Option<Source>,
    /// The entry point's own `ask_user` still shows a card.
    pub entry_asks_user: bool,
}

/// One card drawn in a thread's view.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Card {
    /// The thread whose card it is.
    pub owner: ThreadRef,
    /// The place of the card among the owner's open cards.
    pub dialog: usize,
    /// The places of the workflow and subtask of a card drawn in its workflow thread.
    pub subtask: Option<(usize, usize)>,
    /// The raising thread of a card of a worker or helper.
    pub from: Option<Source>,
}

/// What the routing reads.
#[derive(Clone, Copy)]
pub struct Routing<'a> {
    /// The threads.
    pub tree: &'a ThreadTree,
    /// The saved decisions.
    pub settings: &'a Settings,
}

impl Routing<'_> {
    /// The values of the thread itself, by its workspace's project.
    fn thread_values(&self, thread: &ThreadRef) -> [Resolved; DECISION_TYPES] {
        let project = self
            .tree
            .workspace(&thread.workspace)
            .and_then(|workspace| workspace.root.as_deref())
            .unwrap_or(&thread.workspace);
        self.settings.values(project, Some(thread))
    }

    /// The label of a worker or helper.
    fn source_of(&self, thread: &ThreadRef) -> Source {
        let link = self.tree.link_to(thread);
        if let Some(role) = link.and_then(|link| link.role) {
            return Source::Role(role);
        }
        Source::Title(
            self.tree
                .session(thread)
                .map(|session| session.title.clone())
                .or_else(|| link.map(|link| link.title.clone()))
                .unwrap_or_default(),
        )
    }

    /// Whether the thread changes its own workflow's plan by itself: "Design and plan approval"
    /// is the lead's for it, and it leads no subtask.
    #[must_use]
    pub fn decides_plan_changes(&self, thread: &ThreadRef) -> bool {
        self.tree.workflow_lead_of(thread).is_none() && self.thread_values(thread)[DESIGN_TYPE].lead
    }

    /// The open cards of a subtask lead that wait for the user. Holds places among its cards.
    #[must_use]
    pub fn lead_cards_for_user(&self, lead: &ThreadRef, dialogs: &Dialogs) -> Vec<usize> {
        let values = self.tree.workflow_lead_of(lead).map(|(workflow, _)| {
            self.settings
                .workflow_values(&self.tree.workflows()[workflow])
        });
        dialogs.get(&lead.key()).map_or_else(Vec::new, |open| {
            open.iter()
                .enumerate()
                .filter(|&(_, &dialog)| {
                    values
                        .as_ref()
                        .is_none_or(|values| !goes_to_entry_agent(dialog, values))
                })
                .map(|(index, _)| index)
                .collect()
        })
    }

    /// Where an open card of `owner` goes besides its own thread, or `None` when it stays there.
    /// A subtask lead's card goes to the workflow thread; a card of any other thread under a
    /// task lead goes to that thread's entry point.
    #[must_use]
    pub fn route(&self, owner: &ThreadRef, dialog: Dialog) -> Option<Route> {
        if let Some((workflow, node)) = self.tree.workflow_lead_of(owner) {
            let found = &self.tree.workflows()[workflow];
            let values = self.settings.workflow_values(found);
            return Some(Route {
                entry: found.thread.clone(),
                to_agent: goes_to_entry_agent(dialog, &values),
                subtask: Some((workflow, node)),
                from: None,
                entry_asks_user: !values[QUESTION_TYPE].lead,
            });
        }
        let (kind, entry) = self.tree.read_only_entry_of(owner)?;
        let workflow = match kind {
            ReadOnlyKind::Workflow => self.tree.workflow_in(&entry),
            ReadOnlyKind::Lead => None,
        };
        let top = self.tree.top_thread_of(owner);
        let subtask = workflow.and(self.tree.workflow_lead_of(&top));
        let values = workflow.map_or_else(
            || self.thread_values(&entry),
            |workflow| {
                self.settings
                    .workflow_values(&self.tree.workflows()[workflow])
            },
        );
        Some(Route {
            entry,
            to_agent: goes_to_entry_agent(dialog, &values),
            subtask,
            from: Some(self.source_of(owner)),
            entry_asks_user: !values[QUESTION_TYPE].lead,
        })
    }

    /// The cards drawn in a thread's view, in order.
    #[must_use]
    pub fn cards(&self, thread: &ThreadRef, dialogs: &Dialogs) -> Vec<Card> {
        if self.tree.workflow_lead_of(thread).is_some() {
            return Vec::new();
        }
        let mut cards: Vec<Card> = dialogs.get(&thread.key()).map_or_else(Vec::new, |open| {
            (0..open.len())
                .map(|dialog| Card {
                    owner: thread.clone(),
                    dialog,
                    subtask: None,
                    from: None,
                })
                .collect()
        });
        if dialogs.is_empty() {
            return cards;
        }
        let runs_workflow = self.tree.workflow_in(thread).is_some();
        if !runs_workflow && self.tree.task_lead_of(thread).as_ref() != Some(thread) {
            return cards;
        }
        let others = if runs_workflow {
            self.tree.workflow_tree_of(thread)
        } else {
            self.tree.descendants(thread)
        };
        for owner in others {
            let Some(open) = dialogs.get(&owner.key()) else {
                continue;
            };
            for (index, &dialog) in open.iter().enumerate() {
                let Some(route) = self.route(&owner, dialog) else {
                    continue;
                };
                if route.to_agent || route.entry != *thread {
                    continue;
                }
                cards.push(Card {
                    owner: owner.clone(),
                    dialog: index,
                    subtask: route.subtask,
                    from: route.from,
                });
            }
        }
        cards
    }

    /// The thread a desktop notification for a card of `thread` names and opens, or `None` for no
    /// notification.
    #[must_use]
    pub fn notification_target(&self, thread: &ThreadRef, dialog: Dialog) -> Option<ThreadRef> {
        let Some((workflow, _)) = self.tree.workflow_lead_of(thread) else {
            return Some(thread.clone());
        };
        let workflow = &self.tree.workflows()[workflow];
        (!goes_to_entry_agent(dialog, &self.settings.workflow_values(workflow)))
            .then(|| workflow.thread.clone())
    }
}
