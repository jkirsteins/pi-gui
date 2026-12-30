//! The order of an epic's subtasks: steps, blockers, milestones and progress.

use std::collections::{HashMap, HashSet};

/// The state of a subtask.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum NodeStatus {
    /// Not started.
    #[default]
    Waiting,
    /// A lead works on it.
    Running,
    /// Its pull request is merged.
    Merged,
    /// It ended without a merge.
    Failed,
    /// Left out of this run.
    Skipped,
}

/// One subtask of a workflow.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Node {
    /// The backlog ID.
    pub task_id: String,
    /// The place of the ID among the IDs in numeric text order; equal IDs share a place.
    pub rank: u32,
    /// The place in the plan.
    pub ordinal: i64,
    /// The subtasks that must merge or be skipped before this one starts.
    pub waits_on: Vec<String>,
    /// The state.
    pub status: NodeStatus,
}

fn by_id(nodes: &[Node]) -> HashMap<&str, usize> {
    nodes
        .iter()
        .enumerate()
        .map(|(index, node)| (node.task_id.as_str(), index))
        .collect()
}

/// The order of two subtasks in a plan: the place, then the ID in numeric text order.
#[must_use]
pub fn compare_nodes(left: (i64, u32), right: (i64, u32)) -> std::cmp::Ordering {
    left.cmp(&right)
}

/// The places of the nodes in plan order.
#[must_use]
pub fn sorted(nodes: &[Node]) -> Vec<usize> {
    let mut order: Vec<usize> = (0..nodes.len()).collect();
    order.sort_by(|&a, &b| {
        compare_nodes(
            (nodes[a].ordinal, nodes[a].rank),
            (nodes[b].ordinal, nodes[b].rank),
        )
    });
    order
}

/// Step `i + 1` is index `i`: depth 0 waits on nothing, else 1 + the deepest dependency. Holds
/// places in `nodes`.
#[must_use]
pub fn steps(nodes: &[Node]) -> Vec<Vec<usize>> {
    fn depth_of<'a>(
        node: &'a Node,
        nodes: &'a [Node],
        ids: &HashMap<&str, usize>,
        depths: &mut HashMap<&'a str, usize>,
        visiting: &mut HashSet<&'a str>,
    ) -> usize {
        if let Some(&known) = depths.get(node.task_id.as_str()) {
            return known;
        }
        visiting.insert(&node.task_id);
        let mut deepest = None;
        for id in &node.waits_on {
            let Some(&dependency) = ids.get(id.as_str()) else {
                continue;
            };
            if !visiting.contains(id.as_str()) {
                let depth = depth_of(&nodes[dependency], nodes, ids, depths, visiting);
                deepest = Some(deepest.map_or(depth, |known: usize| known.max(depth)));
            }
        }
        visiting.remove(node.task_id.as_str());
        let depth = deepest.map_or(0, |d| d + 1);
        depths.insert(&node.task_id, depth);
        depth
    }
    let ids = by_id(nodes);
    let mut depths = HashMap::new();
    let mut visiting = HashSet::new();
    let mut steps: Vec<Vec<usize>> = Vec::new();
    for index in sorted(nodes) {
        let depth = depth_of(&nodes[index], nodes, &ids, &mut depths, &mut visiting);
        if steps.len() <= depth {
            steps.resize_with(depth + 1, Vec::new);
        }
        steps[depth].push(index);
    }
    steps
}

/// Every subtask that `task_id` waits on, directly or not.
fn transitive<'a>(
    task_id: &str,
    nodes: &'a [Node],
    ids: &HashMap<&str, usize>,
) -> HashSet<&'a str> {
    let mut seen: HashSet<&'a str> = HashSet::new();
    let mut pending = vec![task_id.to_owned()];
    while let Some(id) = pending.pop() {
        let Some(&index) = ids.get(id.as_str()) else {
            continue;
        };
        for dependency in &nodes[index].waits_on {
            if seen.insert(dependency) {
                pending.push(dependency.clone());
            }
        }
    }
    seen
}

/// The places in `waits_on` of the dependencies that are neither merged nor skipped. An unknown
/// ID is neither.
#[must_use]
pub fn blocking(waits_on: &[String], nodes: &[Node]) -> Vec<usize> {
    let ids = by_id(nodes);
    waits_on
        .iter()
        .enumerate()
        .filter(|(_, id)| {
            ids.get(id.as_str()).is_none_or(|&index| {
                !matches!(
                    nodes[index].status,
                    NodeStatus::Merged | NodeStatus::Skipped
                )
            })
        })
        .map(|(position, _)| position)
        .collect()
}

/// Blocking dependencies, minus those another blocking dependency already waits on.
#[must_use]
pub fn direct_blockers<'a>(node: &'a Node, nodes: &[Node]) -> Vec<&'a str> {
    let ids = by_id(nodes);
    let blockers: Vec<&'a str> = blocking(&node.waits_on, nodes)
        .into_iter()
        .map(|position| node.waits_on[position].as_str())
        .collect();
    let below: Vec<HashSet<&str>> = blockers
        .iter()
        .map(|id| transitive(id, nodes, &ids))
        .collect();
    blockers
        .iter()
        .filter(|&&id| {
            !blockers
                .iter()
                .zip(&below)
                .any(|(&other, deps)| other != id && deps.contains(id))
        })
        .copied()
        .collect()
}

/// The scheduler's own start condition: waiting with no blocking dependency.
#[must_use]
pub fn is_queued(node: &Node, nodes: &[Node]) -> bool {
    node.status == NodeStatus::Waiting && blocking(&node.waits_on, nodes).is_empty()
}

/// Direct blockers that every blocked subtask of a step has, when two or more are blocked.
#[must_use]
pub fn shared_blockers<'a>(step: &'a [Node], nodes: &[Node]) -> Vec<&'a str> {
    let blocked: Vec<Vec<&str>> = step
        .iter()
        .filter(|node| node.status == NodeStatus::Waiting)
        .map(|node| direct_blockers(node, nodes))
        .filter(|blockers| !blockers.is_empty())
        .collect();
    if blocked.len() < 2 {
        return Vec::new();
    }
    blocked[0]
        .iter()
        .filter(|&id| blocked.iter().all(|blockers| blockers.contains(id)))
        .copied()
        .collect()
}

/// What a subtask waits on and what waits on it, directly or not.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Related {
    /// The subtasks it waits on.
    pub upstream: Vec<String>,
    /// The subtasks that wait on it.
    pub downstream: Vec<String>,
}

/// The subtasks related to `task_id`.
#[must_use]
pub fn related_tasks(task_id: &str, nodes: &[Node]) -> Related {
    let ids = by_id(nodes);
    Related {
        upstream: transitive(task_id, nodes, &ids)
            .into_iter()
            .map(str::to_owned)
            .collect(),
        downstream: nodes
            .iter()
            .filter(|node| transitive(&node.task_id, nodes, &ids).contains(task_id))
            .map(|node| node.task_id.clone())
            .collect(),
    }
}

/// The name of step `index + 1`.
#[must_use]
pub fn milestone_name(milestones: Option<&[String]>, index: usize) -> String {
    milestones
        .and_then(|names| names.get(index))
        .cloned()
        .unwrap_or_else(|| format!("Step {}", index + 1))
}

fn step_lines(nodes: &[Node]) -> impl Iterator<Item = String> {
    steps(nodes).into_iter().enumerate().map(|(index, step)| {
        let ids: Vec<&str> = step.iter().map(|&n| nodes[n].task_id.as_str()).collect();
        format!("- Step {}: {}", index + 1, ids.join(", "))
    })
}

/// White space as the window's text functions count it.
pub(crate) fn is_space(c: char) -> bool {
    (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}'
}

/// Milestone names a caller gave: `None` when it is not a list, and `None` for an entry that is
/// not text.
pub type GivenNames = Option<Vec<Option<String>>>;

/// The cleaned names, or why they are refused.
///
/// # Errors
///
/// Fails unless there is one non-blank name per step.
pub fn check_milestones(nodes: &[Node], given: &GivenNames) -> Result<Vec<String>, String> {
    let count = steps(nodes).len();
    let cleaned = given
        .as_ref()
        .filter(|names| names.len() == count)
        .and_then(|names| {
            names
                .iter()
                .map(|name| {
                    let words: Vec<&str> = name
                        .as_deref()?
                        .split(is_space)
                        .filter(|word| !word.is_empty())
                        .collect();
                    (!words.is_empty()).then(|| words.join(" "))
                })
                .collect::<Option<Vec<_>>>()
        });
    cleaned.ok_or_else(|| {
        let mut lines = vec![format!(
            "milestones must give one name per step, in step order, named by what the step delivers. The plan has {count} steps:"
        )];
        lines.extend(step_lines(nodes));
        lines.join("\n")
    })
}

fn step_ids(nodes: &[Node]) -> Vec<Vec<&str>> {
    steps(nodes)
        .iter()
        .map(|step| step.iter().map(|&n| nodes[n].task_id.as_str()).collect())
        .collect()
}

/// The names a plan change would save, or why it is refused. `given` is `None` when the change
/// names none.
///
/// # Errors
///
/// Fails when the given names do not fit, or when subtasks moved between steps without names.
pub fn next_milestones(
    before: &[Node],
    after: &[Node],
    stored: Option<&[String]>,
    given: Option<&GivenNames>,
) -> Result<Option<Vec<String>>, String> {
    if let Some(given) = given {
        return check_milestones(after, given).map(Some);
    }
    let Some(stored) = stored else {
        return Ok(None);
    };
    if step_ids(before) == step_ids(after) {
        return Ok(Some(stored.to_vec()));
    }
    let mut lines = vec![format!(
        "This change moves subtasks between steps, so give milestones again, one per step. The new plan has {} steps:",
        steps(after).len()
    )];
    lines.extend(step_lines(after));
    Err(lines.join("\n"))
}

/// How a subtask shows on the board.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NodeKind {
    /// Merged.
    Done,
    /// Ended without a merge.
    Failed,
    /// Its lead has a card open for the user.
    NeedsYou,
    /// Its lead works.
    Running,
    /// Ready to start.
    Queued,
    /// Blocked by another subtask.
    Waiting,
    /// Left out of this run.
    Skipped,
}

/// The kind of a subtask. `lead_waits` says that its lead has a card open for the user.
#[must_use]
pub fn node_kind(node: &Node, nodes: &[Node], lead_waits: bool) -> NodeKind {
    match node.status {
        NodeStatus::Merged => NodeKind::Done,
        NodeStatus::Failed => NodeKind::Failed,
        NodeStatus::Skipped => NodeKind::Skipped,
        NodeStatus::Running if lead_waits => NodeKind::NeedsYou,
        NodeStatus::Running => NodeKind::Running,
        NodeStatus::Waiting if is_queued(node, nodes) => NodeKind::Queued,
        NodeStatus::Waiting => NodeKind::Waiting,
    }
}

/// How many subtasks a workflow has of each kind the progress names.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Counts {
    /// All subtasks.
    pub total: u32,
    /// Merged ones.
    pub merged: u32,
    /// Ones that wait for the user.
    pub needs_you: u32,
    /// Failed ones.
    pub failed: u32,
    /// Running ones.
    pub running: u32,
    /// Skipped ones.
    pub skipped: u32,
}

/// Counts subtasks of these kinds.
#[must_use]
pub fn counts(kinds: impl IntoIterator<Item = NodeKind>) -> Counts {
    let mut counts = Counts::default();
    for kind in kinds {
        counts.total += 1;
        match kind {
            NodeKind::Done => counts.merged += 1,
            NodeKind::NeedsYou => counts.needs_you += 1,
            NodeKind::Failed => counts.failed += 1,
            NodeKind::Running => counts.running += 1,
            NodeKind::Skipped => counts.skipped += 1,
            NodeKind::Queued | NodeKind::Waiting => {}
        }
    }
    counts
}

/// The one-line progress of a workflow.
#[must_use]
pub fn progress_text(counts: Counts) -> String {
    let mut parts = vec![format!("{} of {} merged", counts.merged, counts.total)];
    if counts.needs_you > 0 {
        parts.push(format!("{} needs you", counts.needs_you));
    }
    if counts.failed > 0 {
        parts.push(format!("{} failed", counts.failed));
    }
    if counts.running > 0 {
        parts.push(format!("{} running", counts.running));
    }
    if counts.skipped > 0 {
        parts.push(format!("{} skipped", counts.skipped));
    }
    parts.join(" - ")
}
