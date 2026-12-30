//! The port of the desktop's `backlog-view-model.ts`: sorting, filtering and grouping a backlog list.

use crate::view::{BacklogGrouping, BacklogSort};
use pi_remote_protocol::BacklogTask;
use std::cmp::Ordering;

/// The order of printable ASCII in Node's `localeCompare`, upper case left out.
const ORDER: &str = " _-,;:!?.'\"()[]{}@*/\\&#%`^+<=>|~$0123456789abcdefghijklmnopqrstuvwxyz";

const PRIORITY_LABELS: [&str; 4] = ["High", "Medium", "Low", "No priority"];
const KNOWN_PRIORITIES: [&str; 3] = ["high", "medium", "low"];

fn lower(c: char) -> char {
    c.to_lowercase().next().unwrap_or(c)
}

fn text_rank(c: char) -> (u8, u32) {
    match ORDER.find(lower(c)) {
        Some(index) => (0, u32::try_from(index).unwrap_or(u32::MAX)),
        None => (1, u32::from(lower(c))),
    }
}

/// The port of `localeCompare` for ASCII text.
pub(crate) fn compare_text(left: &str, right: &str) -> Ordering {
    for (a, b) in left.chars().zip(right.chars()) {
        let order = text_rank(a).cmp(&text_rank(b));
        if order != Ordering::Equal {
            return order;
        }
    }
    let order = left.chars().count().cmp(&right.chars().count());
    if order != Ordering::Equal {
        return order;
    }
    for (a, b) in left.chars().zip(right.chars()) {
        if a != b {
            return if a == lower(a) {
                Ordering::Less
            } else {
                Ordering::Greater
            };
        }
    }
    Ordering::Equal
}

fn id_numbers(id: &str) -> Vec<i64> {
    let tail = id.find('-').map_or(id, |at| &id[at + 1..]);
    tail.split('.')
        .map(|part| {
            let digits: String = part.chars().take_while(char::is_ascii_digit).collect();
            digits.parse::<i64>().unwrap_or(0)
        })
        .collect()
}

pub(crate) fn compare_id_numbers(left: &str, right: &str) -> Ordering {
    let a = id_numbers(left);
    let b = id_numbers(right);
    for index in 0..a.len().max(b.len()) {
        let order = a
            .get(index)
            .copied()
            .unwrap_or(-1)
            .cmp(&b.get(index).copied().unwrap_or(-1));
        if order != Ordering::Equal {
            return order;
        }
    }
    compare_text(left, right)
}

fn priority_rank(task: &BacklogTask) -> usize {
    KNOWN_PRIORITIES
        .iter()
        .position(|p| Some(*p) == task.priority.as_deref())
        .unwrap_or(3)
}

fn compare_manual(left: &BacklogTask, right: &BacklogTask) -> Ordering {
    left.rank
        .cmp(&right.rank)
        .then_with(|| compare_id_numbers(&left.id, &right.id))
}

fn newest_first(left: Option<u32>, right: Option<u32>) -> Ordering {
    right.cmp(&left)
}

pub(crate) fn sort_tasks<'a>(tasks: &[&'a BacklogTask], sort: BacklogSort) -> Vec<&'a BacklogTask> {
    let mut sorted = tasks.to_vec();
    sorted.sort_by(|left, right| {
        let order = match sort {
            BacklogSort::Priority => priority_rank(left).cmp(&priority_rank(right)),
            BacklogSort::Updated => newest_first(left.updated, right.updated),
            BacklogSort::Newest => newest_first(left.created, right.created),
            BacklogSort::Id => compare_id_numbers(&left.id, &right.id),
            BacklogSort::Manual => Ordering::Equal,
        };
        order.then_with(|| compare_manual(left, right))
    });
    sorted
}

pub(crate) fn filter_tasks<'a>(tasks: &[&'a BacklogTask], query: &str) -> Vec<&'a BacklogTask> {
    let needle = query.trim().to_lowercase();
    if needle.is_empty() {
        return tasks.to_vec();
    }
    tasks
        .iter()
        .filter(|task| {
            task.id.to_lowercase().contains(&needle)
                || task.title.to_lowercase().contains(&needle)
                || task
                    .labels
                    .iter()
                    .any(|label| label.to_lowercase().contains(&needle))
        })
        .copied()
        .collect()
}

/// The last configured status means done.
pub(crate) fn done_status(statuses: &[String]) -> Option<&str> {
    statuses.last().map(String::as_str)
}

pub(crate) fn hide_done<'a>(
    tasks: &[&'a BacklogTask],
    statuses: &[String],
    show_done: bool,
) -> Vec<&'a BacklogTask> {
    match done_status(statuses) {
        Some(done) if !show_done => tasks
            .iter()
            .filter(|task| task.status != done)
            .copied()
            .collect(),
        _ => tasks.to_vec(),
    }
}

fn ordered_statuses(tasks: &[&BacklogTask], statuses: &[String]) -> Vec<String> {
    let mut result = statuses.to_vec();
    for task in tasks {
        if !result.contains(&task.status) {
            result.push(task.status.clone());
        }
    }
    result
}

pub(crate) fn title_case(value: &str) -> String {
    let mut chars = value.chars();
    chars.next().map_or_else(String::new, |first| {
        first.to_uppercase().chain(chars).collect()
    })
}

fn type_choice_labels(types: &[String]) -> Vec<String> {
    let mut used = vec!["Epic".to_owned()];
    types
        .iter()
        .map(|kind| {
            let mut label = title_case(kind);
            while used.contains(&label) {
                label.push_str(" (type)");
            }
            used.push(label.clone());
            label
        })
        .collect()
}

fn same_id(left: &str, right: &str) -> bool {
    left.to_lowercase() == right.to_lowercase()
}

/// An epic is a task that another task names as its parent.
pub(crate) fn is_epic(task: &BacklogTask, all: &[BacklogTask]) -> bool {
    all.iter().any(|entry| {
        entry
            .parent
            .as_deref()
            .is_some_and(|p| same_id(p, &task.id))
    })
}

/// A task is blocked while a dependency that exists in the list is not done.
pub(crate) fn is_blocked(task: &BacklogTask, all: &[BacklogTask], statuses: &[String]) -> bool {
    let done = done_status(statuses);
    task.dependencies.iter().any(|dependency| {
        all.iter()
            .find(|entry| same_id(&entry.id, dependency))
            .is_some_and(|found| Some(found.status.as_str()) != done)
    })
}

/// The choices of the type, priority, label, milestone and readiness filters.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct Filters {
    pub epics: bool,
    pub types: Vec<String>,
    pub priorities: Vec<String>,
    pub labels: Vec<String>,
    pub milestones: Vec<String>,
    pub readiness: Vec<String>,
}

#[derive(Clone, Debug, Default)]
pub(crate) struct FilterOptions {
    pub types: Vec<String>,
    pub priorities: Vec<String>,
    pub labels: Vec<String>,
    pub milestones: Vec<String>,
}

pub(crate) fn apply_filters<'a>(
    tasks: &[&'a BacklogTask],
    filters: &Filters,
    all: &[BacklogTask],
    statuses: &[String],
) -> Vec<&'a BacklogTask> {
    let type_active = filters.epics || !filters.types.is_empty();
    tasks
        .iter()
        .filter(|task| {
            if type_active
                && !(filters.epics && is_epic(task, all))
                && !task
                    .task_type
                    .as_ref()
                    .is_some_and(|kind| filters.types.contains(kind))
            {
                return false;
            }
            if !filters.priorities.is_empty()
                && !filters
                    .priorities
                    .iter()
                    .any(|p| p == task.priority.as_deref().unwrap_or(""))
            {
                return false;
            }
            if !filters.labels.is_empty() && !task.labels.iter().any(|l| filters.labels.contains(l))
            {
                return false;
            }
            if !filters.milestones.is_empty()
                && !filters
                    .milestones
                    .iter()
                    .any(|m| m == task.milestone.as_deref().unwrap_or(""))
            {
                return false;
            }
            if !filters.readiness.is_empty() {
                let ready = filters.readiness.iter().any(|r| r == "ready") && task.ready;
                let blocked = filters.readiness.iter().any(|r| r == "blocked")
                    && is_blocked(task, all, statuses);
                if !ready && !blocked {
                    return false;
                }
            }
            true
        })
        .copied()
        .collect()
}

fn distinct_sorted<'a>(values: impl Iterator<Item = Option<&'a str>>) -> Vec<String> {
    let mut seen: Vec<String> = Vec::new();
    for value in values.flatten() {
        if !value.is_empty() && !seen.iter().any(|s| s == value) {
            seen.push(value.to_owned());
        }
    }
    seen.sort_by(|a, b| compare_text(a, b));
    seen
}

pub(crate) fn filter_options(tasks: &[BacklogTask]) -> FilterOptions {
    let priorities = distinct_sorted(tasks.iter().map(|t| t.priority.as_deref()));
    let mut ordered: Vec<String> = KNOWN_PRIORITIES
        .iter()
        .filter(|known| priorities.iter().any(|p| p == *known))
        .map(|known| (*known).to_owned())
        .collect();
    ordered.extend(
        priorities
            .iter()
            .filter(|p| !KNOWN_PRIORITIES.contains(&p.as_str()))
            .cloned(),
    );
    FilterOptions {
        types: distinct_sorted(tasks.iter().map(|t| t.task_type.as_deref())),
        priorities: ordered,
        labels: distinct_sorted(
            tasks
                .iter()
                .flat_map(|t| t.labels.iter().map(|l| Some(l.as_str()))),
        ),
        milestones: distinct_sorted(tasks.iter().map(|t| t.milestone.as_deref())),
    }
}

/// Drops saved choices the shown list does not offer, so nothing hides tasks without a chip.
pub(crate) fn active_filters(filters: &Filters, options: &FilterOptions) -> Filters {
    let keep = |values: &[String], offered: &[String]| {
        values
            .iter()
            .filter(|v| offered.contains(v))
            .cloned()
            .collect::<Vec<_>>()
    };
    Filters {
        epics: filters.epics,
        types: keep(&filters.types, &options.types),
        priorities: keep(&filters.priorities, &options.priorities),
        labels: keep(&filters.labels, &options.labels),
        milestones: keep(&filters.milestones, &options.milestones),
        readiness: filters.readiness.clone(),
    }
}

#[derive(Clone, Debug)]
enum ChoiceKind {
    Epic,
    Type(String),
    Priority(String),
    Label(String),
    Milestone(String),
    Readiness(String),
}

/// One choice of the filter menu.
#[derive(Clone, Debug)]
pub(crate) struct FilterChoice {
    pub key: String,
    pub group: &'static str,
    pub label: String,
    pub active: bool,
    kind: ChoiceKind,
}

fn toggled(list: &[String], value: &str) -> Vec<String> {
    if list.iter().any(|v| v == value) {
        list.iter().filter(|v| *v != value).cloned().collect()
    } else {
        let mut next = list.to_vec();
        next.push(value.to_owned());
        next
    }
}

impl FilterChoice {
    pub(crate) fn toggle(&self, current: &Filters) -> Filters {
        let mut next = current.clone();
        match &self.kind {
            ChoiceKind::Epic => next.epics = !current.epics,
            ChoiceKind::Type(v) => next.types = toggled(&current.types, v),
            ChoiceKind::Priority(v) => next.priorities = toggled(&current.priorities, v),
            ChoiceKind::Label(v) => next.labels = toggled(&current.labels, v),
            ChoiceKind::Milestone(v) => next.milestones = toggled(&current.milestones, v),
            ChoiceKind::Readiness(v) => next.readiness = toggled(&current.readiness, v),
        }
        next
    }
}

pub(crate) fn filter_choices(filters: &Filters, options: &FilterOptions) -> Vec<FilterChoice> {
    let type_labels = type_choice_labels(&options.types);
    let mut choices = vec![FilterChoice {
        key: "type-flag:epic".to_owned(),
        group: "Type",
        label: "Epic".to_owned(),
        active: filters.epics,
        kind: ChoiceKind::Epic,
    }];
    for (value, label) in options.types.iter().zip(type_labels) {
        choices.push(FilterChoice {
            key: format!("Type:{value}"),
            group: "Type",
            label,
            active: filters.types.contains(value),
            kind: ChoiceKind::Type(value.clone()),
        });
    }
    for value in &options.priorities {
        choices.push(FilterChoice {
            key: format!("Priority:{value}"),
            group: "Priority",
            label: title_case(value),
            active: filters.priorities.contains(value),
            kind: ChoiceKind::Priority(value.clone()),
        });
    }
    for value in &options.labels {
        choices.push(FilterChoice {
            key: format!("Label:{value}"),
            group: "Label",
            label: value.clone(),
            active: filters.labels.contains(value),
            kind: ChoiceKind::Label(value.clone()),
        });
    }
    for value in &options.milestones {
        choices.push(FilterChoice {
            key: format!("Milestone:{value}"),
            group: "Milestone",
            label: value.clone(),
            active: filters.milestones.contains(value),
            kind: ChoiceKind::Milestone(value.clone()),
        });
    }
    for (value, label) in [("ready", "Ready"), ("blocked", "Blocked")] {
        choices.push(FilterChoice {
            key: format!("Readiness:{value}"),
            group: "Readiness",
            label: label.to_owned(),
            active: filters.readiness.iter().any(|r| r == value),
            kind: ChoiceKind::Readiness(value.to_owned()),
        });
    }
    choices
}

/// A group of tasks with its key and header.
pub(crate) struct Group<'a> {
    pub key: String,
    pub label: String,
    pub tasks: Vec<&'a BacklogTask>,
}

fn group_by_epic<'a>(
    tasks: &[&'a BacklogTask],
    sorted: &[&'a BacklogTask],
    all: &[BacklogTask],
) -> Vec<Group<'a>> {
    let epic_key = |task: &BacklogTask| -> Option<String> {
        match &task.parent {
            Some(parent) => Some(parent.to_lowercase()),
            None => is_epic(task, all).then(|| task.id.to_lowercase()),
        }
    };
    let mut keys: Vec<(String, String)> = Vec::new();
    for task in tasks {
        if let Some(key) = epic_key(task)
            && !keys.iter().any(|(k, _)| *k == key)
        {
            keys.push((key, task.parent.clone().unwrap_or_else(|| task.id.clone())));
        }
    }
    keys.sort_by(|(_, left), (_, right)| compare_id_numbers(left, right));
    let mut groups: Vec<Group> = keys
        .into_iter()
        .map(|(key, raw)| {
            let epic = all.iter().find(|entry| entry.id.to_lowercase() == key);
            let members: Vec<&BacklogTask> = sorted
                .iter()
                .filter(|task| epic_key(task).as_deref() == Some(key.as_str()))
                .copied()
                .collect();
            let (epic_row, others): (Vec<_>, Vec<_>) = members
                .into_iter()
                .partition(|task| task.id.to_lowercase() == key);
            Group {
                label: epic.map_or(raw, |e| format!("{}: {}", e.id, e.title)),
                key,
                tasks: epic_row.into_iter().chain(others).collect(),
            }
        })
        .collect();
    let rest: Vec<&BacklogTask> = sorted
        .iter()
        .filter(|task| epic_key(task).is_none())
        .copied()
        .collect();
    if !rest.is_empty() {
        groups.push(Group {
            key: "no-epic".to_owned(),
            label: "No epic".to_owned(),
            tasks: rest,
        });
    }
    groups
}

pub(crate) fn group_tasks<'a>(
    tasks: &[&'a BacklogTask],
    grouping: BacklogGrouping,
    statuses: &[String],
    sort: BacklogSort,
    all: &[BacklogTask],
) -> Vec<Group<'a>> {
    let sorted = sort_tasks(tasks, sort);
    let build = |labels: Vec<String>, key_of: &dyn Fn(&BacklogTask) -> String| {
        labels
            .into_iter()
            .map(|label| Group {
                tasks: sorted
                    .iter()
                    .filter(|task| key_of(task) == label)
                    .copied()
                    .collect(),
                key: label.clone(),
                label,
            })
            .filter(|group| !group.tasks.is_empty())
            .collect::<Vec<_>>()
    };
    match grouping {
        BacklogGrouping::Status => build(ordered_statuses(tasks, statuses), &|t| t.status.clone()),
        BacklogGrouping::Priority => build(
            PRIORITY_LABELS.iter().map(|l| (*l).to_owned()).collect(),
            &|t| PRIORITY_LABELS[priority_rank(t)].to_owned(),
        ),
        BacklogGrouping::Milestone => {
            let mut labels: Vec<String> = Vec::new();
            for milestone in tasks.iter().filter_map(|t| t.milestone.as_deref()) {
                if !milestone.is_empty() && !labels.iter().any(|l| l == milestone) {
                    labels.push(milestone.to_owned());
                }
            }
            labels.push("No milestone".to_owned());
            build(labels, &|t| {
                t.milestone
                    .clone()
                    .unwrap_or_else(|| "No milestone".to_owned())
            })
        }
        BacklogGrouping::Type => {
            let types = distinct_sorted(tasks.iter().map(|t| t.task_type.as_deref()));
            let mut groups: Vec<Group> = types
                .iter()
                .map(|kind| Group {
                    key: format!("type:{kind}"),
                    label: title_case(kind),
                    tasks: sorted
                        .iter()
                        .filter(|t| t.task_type.as_deref() == Some(kind.as_str()))
                        .copied()
                        .collect(),
                })
                .collect();
            groups.push(Group {
                key: "no-type".to_owned(),
                label: "No type".to_owned(),
                tasks: sorted
                    .iter()
                    .filter(|t| t.task_type.as_deref().is_none_or(str::is_empty))
                    .copied()
                    .collect(),
            });
            groups.retain(|group| !group.tasks.is_empty());
            groups
        }
        BacklogGrouping::Epic => group_by_epic(tasks, &sorted, all),
        BacklogGrouping::Ungrouped => {
            if sorted.is_empty() {
                Vec::new()
            } else {
                vec![Group {
                    key: "all".to_owned(),
                    label: "All tasks".to_owned(),
                    tasks: sorted,
                }]
            }
        }
    }
}
