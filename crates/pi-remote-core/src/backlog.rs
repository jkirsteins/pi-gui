//! The backlog screen: the shown project's list, the open task and the view of both.

use crate::app::{Cmd, Model};
use crate::backlog_view::{
    Filters, active_filters, apply_filters, compare_id_numbers, done_status, filter_choices,
    filter_options, filter_tasks, group_tasks, hide_done, is_blocked, title_case,
};
use crate::markdown::render_text;
use crate::view::{
    BacklogCommentView, BacklogCriterionView, BacklogDetailView, BacklogFilterChoice,
    BacklogGroupView, BacklogGrouping, BacklogGroupingChoice, BacklogLinkView, BacklogMessageView,
    BacklogProjectView, BacklogRowView, BacklogSort, BacklogSortChoice, BacklogView, BlockView,
};
use crux_core::Command;
use pi_remote_protocol::{
    BACKLOG_SINCE_VERSION, BacklogList, BacklogProblemKind, BacklogProject, BacklogTask,
    BacklogTaskDetail, Message,
};

const SORTS: [(BacklogSort, &str); 5] = [
    (BacklogSort::Manual, "Manual order"),
    (BacklogSort::Priority, "Priority"),
    (BacklogSort::Updated, "Recently updated"),
    (BacklogSort::Newest, "Newest"),
    (BacklogSort::Id, "ID"),
];

const GROUPINGS: [(BacklogGrouping, &str); 6] = [
    (BacklogGrouping::Status, "Status"),
    (BacklogGrouping::Priority, "Priority"),
    (BacklogGrouping::Milestone, "Milestone"),
    (BacklogGrouping::Type, "Type"),
    (BacklogGrouping::Epic, "Epic"),
    (BacklogGrouping::Ungrouped, "No grouping"),
];

/// The sort, grouping and filters; they outlive the screen, not the app.
pub(crate) struct BacklogPrefs {
    pub sort: BacklogSort,
    pub grouping: BacklogGrouping,
    pub show_done: bool,
    pub filters: Filters,
}

impl Default for BacklogPrefs {
    fn default() -> Self {
        Self {
            sort: BacklogSort::Manual,
            grouping: BacklogGrouping::Status,
            show_done: false,
            filters: Filters::default(),
        }
    }
}

/// The open backlog screen.
pub(crate) struct OpenBacklog {
    /// None until the desktop answers.
    pub projects: Option<Vec<BacklogProject>>,
    pub project: Option<String>,
    /// The last complete list of `project`; its tasks are all pages.
    pub list: Option<BacklogList>,
    /// The revision of the newest complete list; 0 after a new session.
    pub revision: u32,
    /// The pages of a newer revision being collected.
    pub incoming: Option<BacklogList>,
    pub query: String,
    pub task: Option<OpenTask>,
}

pub(crate) struct OpenTask {
    /// As asked; the list's spelling once found.
    pub id: String,
    /// The revision of the last request.
    pub asked: Option<u32>,
    pub text: Option<TaskText>,
    pub problem: Option<String>,
}

pub(crate) struct TaskText {
    created: Option<String>,
    updated: Option<String>,
    description: Vec<BlockView>,
    criteria: Vec<BacklogCriterionView>,
    plan: Vec<BlockView>,
    notes: Vec<BlockView>,
    summary: Vec<BlockView>,
    comments: Vec<BacklogCommentView>,
    references: Vec<String>,
}

fn rendered(text: Option<&String>) -> Vec<BlockView> {
    text.map(|t| render_text(t)).unwrap_or_default()
}

impl TaskText {
    fn of(detail: BacklogTaskDetail) -> Self {
        Self {
            created: detail.created,
            updated: detail.updated,
            description: rendered(detail.description.as_ref()),
            criteria: detail
                .criteria
                .into_iter()
                .map(|c| BacklogCriterionView {
                    text: c.text,
                    checked: c.checked,
                })
                .collect(),
            plan: rendered(detail.plan.as_ref()),
            notes: rendered(detail.notes.as_ref()),
            summary: rendered(detail.summary.as_ref()),
            comments: detail
                .comments
                .into_iter()
                .map(|c| BacklogCommentView {
                    author: c.author,
                    created: c.created,
                    blocks: render_text(&c.body),
                })
                .collect(),
            references: detail.references,
        }
    }
}

impl Model {
    /// Whether the thread list offers the backlog: the demo, or a desktop that has it.
    pub(crate) fn offers_backlog(&self) -> bool {
        self.demo.is_some() || self.peer_version >= Some(BACKLOG_SINCE_VERSION)
    }

    fn send_backlog(&mut self, message: Message) -> Cmd {
        if !self.offers_backlog() {
            return Command::done();
        }
        self.transmit(message).unwrap_or_else(|_| Command::done())
    }

    pub(crate) fn open_backlog(&mut self) -> Cmd {
        if !self.offers_backlog() || self.backlog.is_some() {
            return Command::done();
        }
        self.backlog = Some(OpenBacklog {
            projects: None,
            project: None,
            list: None,
            revision: 0,
            incoming: None,
            query: String::new(),
            task: None,
        });
        self.send_backlog(Message::BacklogProjectsRequest)
    }

    pub(crate) fn open_backlog_task(&mut self, project: String, task: String) -> Cmd {
        if !self.offers_backlog() {
            return Command::done();
        }
        let mut cmd = self.open_backlog();
        let shown = self.backlog.as_ref().and_then(|b| b.project.clone());
        if shown.as_deref() != Some(project.as_str()) {
            cmd = cmd.and(self.pick_backlog_project(project));
        }
        if let Some(open) = self.backlog.as_mut() {
            open.task = Some(OpenTask {
                id: task,
                asked: None,
                text: None,
                problem: None,
            });
        }
        cmd.and(self.check_open_task())
    }

    pub(crate) fn pick_backlog_project(&mut self, project: String) -> Cmd {
        let Some(open) = self.backlog.as_mut() else {
            return Command::done();
        };
        if open.project.as_deref() == Some(project.as_str()) {
            return Command::done();
        }
        open.project = Some(project.clone());
        open.list = None;
        open.revision = 0;
        open.incoming = None;
        open.query.clear();
        open.task = None;
        self.backlog_last = Some(project.clone());
        self.send_backlog(Message::BacklogWatch {
            project: Some(project),
        })
    }

    pub(crate) fn close_backlog(&mut self) -> Cmd {
        self.backlog = None;
        if self.offers_backlog() {
            return self.send_backlog(Message::BacklogWatch { project: None });
        }
        Command::done()
    }

    pub(crate) fn on_backlog_projects(&mut self, projects: Vec<BacklogProject>) -> Cmd {
        let Some(open) = self.backlog.as_mut() else {
            return Command::done();
        };
        let pick = if open.project.is_none() {
            self.backlog_last
                .as_ref()
                .filter(|last| projects.iter().any(|p| &p.id == *last))
                .cloned()
                .or_else(|| projects.first().map(|p| p.id.clone()))
        } else {
            None
        };
        open.projects = Some(projects);
        pick.map_or_else(Command::done, |project| self.pick_backlog_project(project))
    }

    pub(crate) fn on_backlog_list(&mut self, page: BacklogList) -> Cmd {
        let Some(open) = self.backlog.as_mut() else {
            return Command::done();
        };
        if open.project.as_deref() != Some(page.project.as_str()) {
            return Command::done();
        }
        if page.start == 0 {
            if open.list.is_some() && page.revision <= open.revision {
                return Command::done();
            }
            open.incoming = Some(page);
        } else {
            match open.incoming.as_mut() {
                Some(incoming)
                    if incoming.revision == page.revision
                        && usize::try_from(page.start).is_ok_and(|s| s == incoming.tasks.len()) =>
                {
                    incoming.tasks.extend(page.tasks);
                }
                _ => return Command::done(),
            }
        }
        let complete = open
            .incoming
            .as_ref()
            .is_some_and(|i| i.tasks.len() >= i.total as usize);
        if !complete {
            return Command::done();
        }
        let list = open.incoming.take();
        open.revision = list.as_ref().map_or(0, |l| l.revision);
        open.list = list;
        self.check_open_task()
    }

    fn check_open_task(&mut self) -> Cmd {
        let Some(open) = self.backlog.as_mut() else {
            return Command::done();
        };
        let (Some(list), Some(project), Some(task)) =
            (open.list.as_ref(), open.project.clone(), open.task.as_mut())
        else {
            return Command::done();
        };
        let found = list
            .tasks
            .iter()
            .find(|t| t.id.to_lowercase() == task.id.to_lowercase())
            .map(|t| t.id.clone());
        let Some(id) = found else {
            task.text = None;
            task.problem = None;
            return Command::done();
        };
        task.id.clone_from(&id);
        if task.asked == Some(list.revision) {
            return Command::done();
        }
        task.asked = Some(list.revision);
        self.send_backlog(Message::BacklogTaskRequest { project, task: id })
    }

    pub(crate) fn on_backlog_task_detail(&mut self, detail: BacklogTaskDetail) {
        let Some(open) = self.backlog.as_mut() else {
            return;
        };
        if open.project.as_deref() != Some(detail.project.as_str()) {
            return;
        }
        let Some(task) = open
            .task
            .as_mut()
            .filter(|t| t.id.to_lowercase() == detail.task.to_lowercase())
        else {
            return;
        };
        if let Some(problem) = detail.problem {
            task.problem = Some(problem.message);
            task.text = None;
        } else {
            task.problem = None;
            task.text = Some(TaskText::of(detail));
        }
    }

    /// Watches the shown project again on a new session.
    pub(crate) fn rewatch_backlog(&mut self) -> Vec<Cmd> {
        if self.peer_version < Some(BACKLOG_SINCE_VERSION) {
            self.backlog = None;
            return Vec::new();
        }
        let Some(open) = self.backlog.as_mut() else {
            return Vec::new();
        };
        open.incoming = None;
        open.revision = 0;
        if let Some(task) = open.task.as_mut() {
            task.asked = None;
        }
        let project = open.project.clone();
        let mut cmds = Vec::new();
        if open.projects.is_none() {
            cmds.push(self.send_backlog(Message::BacklogProjectsRequest));
        }
        if let Some(project) = project {
            cmds.push(self.send_backlog(Message::BacklogWatch {
                project: Some(project),
            }));
        }
        cmds
    }

    pub(crate) fn backlog_event(&mut self, update: impl FnOnce(&mut Self)) -> Cmd {
        if self.backlog.is_some() {
            update(self);
        }
        Command::done()
    }

    pub(crate) fn toggle_backlog_filter(&mut self, key: &str) {
        let Some(list) = self.backlog.as_ref().and_then(|b| b.list.as_ref()) else {
            return;
        };
        let options = filter_options(&list.tasks);
        let active = active_filters(&self.backlog_prefs.filters, &options);
        if let Some(choice) = filter_choices(&active, &options)
            .into_iter()
            .find(|c| c.key == key)
        {
            self.backlog_prefs.filters = choice.toggle(&active);
        }
    }

    pub(crate) fn backlog_view(&self) -> Option<BacklogView> {
        let open = self.backlog.as_ref()?;
        let prefs = &self.backlog_prefs;
        let name = open.project.as_ref().and_then(|id| {
            open.projects
                .as_ref()?
                .iter()
                .find(|p| &p.id == id)
                .map(|p| p.name.clone())
        });
        let mut view = BacklogView {
            projects: open
                .projects
                .iter()
                .flatten()
                .map(|p| BacklogProjectView {
                    id: p.id.clone(),
                    name: p.name.clone(),
                    selected: open.project.as_ref() == Some(&p.id),
                })
                .collect(),
            project: open.project.clone(),
            title: name.unwrap_or_else(|| "Backlog".to_owned()),
            query: open.query.clone(),
            sorts: SORTS
                .iter()
                .map(|(sort, label)| BacklogSortChoice {
                    sort: *sort,
                    label: (*label).to_owned(),
                    selected: *sort == prefs.sort,
                })
                .collect(),
            groupings: GROUPINGS
                .iter()
                .map(|(grouping, label)| BacklogGroupingChoice {
                    grouping: *grouping,
                    label: (*label).to_owned(),
                    selected: *grouping == prefs.grouping,
                })
                .collect(),
            show_done: prefs.show_done,
            filters: Vec::new(),
            headers: prefs.grouping != BacklogGrouping::Ungrouped,
            groups: Vec::new(),
            message: None,
            detail: None,
        };
        let list = open.list.as_ref();
        if let Some(list) = list.filter(|l| l.problem.is_none()) {
            self.fill_backlog_list(&mut view, list, &open.query);
        }
        view.message = backlog_message(open, &view);
        view.detail = open
            .task
            .as_ref()
            .map(|task| detail_view(task, open, &view.title));
        Some(view)
    }

    fn fill_backlog_list(&self, view: &mut BacklogView, list: &BacklogList, query: &str) {
        let prefs = &self.backlog_prefs;
        let options = filter_options(&list.tasks);
        let active = active_filters(&prefs.filters, &options);
        view.filters = filter_choices(&active, &options)
            .into_iter()
            .map(|c| BacklogFilterChoice {
                key: c.key,
                group: c.group.to_owned(),
                label: c.label,
                active: c.active,
            })
            .collect();
        let everything: Vec<&BacklogTask> = list.tasks.iter().collect();
        let searched = filter_tasks(&everything, query);
        let filtered = apply_filters(&searched, &active, &list.tasks, &list.statuses);
        let shown = hide_done(&filtered, &list.statuses, prefs.show_done);
        let done = done_status(&list.statuses);
        view.groups = group_tasks(
            &shown,
            prefs.grouping,
            &list.statuses,
            prefs.sort,
            &list.tasks,
        )
        .into_iter()
        .map(|group| BacklogGroupView {
            key: group.key,
            label: group.label,
            tasks: group
                .tasks
                .into_iter()
                .map(|task| BacklogRowView {
                    id: task.id.clone(),
                    title: task.title.clone(),
                    status: task.status.clone(),
                    done: Some(task.status.as_str()) == done,
                    priority: task.priority.clone(),
                    blocked: is_blocked(task, &list.tasks, &list.statuses),
                    labels: task.labels.clone(),
                })
                .collect(),
        })
        .collect();
    }
}

fn message(title: &str, detail: Option<&str>, command: Option<&str>) -> BacklogMessageView {
    BacklogMessageView {
        title: title.to_owned(),
        detail: detail.map(str::to_owned),
        command: command.map(str::to_owned),
    }
}

fn backlog_message(open: &OpenBacklog, view: &BacklogView) -> Option<BacklogMessageView> {
    if open.project.is_none() && open.projects.as_ref().is_some_and(Vec::is_empty) {
        return Some(message(
            "No backlog yet",
            Some("None of your folders has a Backlog.md backlog."),
            None,
        ));
    }
    let Some(list) = open.list.as_ref() else {
        return Some(message("Loading tasks...", None, None));
    };
    if let Some(problem) = &list.problem {
        return Some(if problem.kind == BacklogProblemKind::CliMissing {
            message(
                "Backlog.md CLI not found",
                Some("The Backlog view reads tasks through the backlog command. Install it with:"),
                Some("npm i -g backlog.md"),
            )
        } else {
            message("Could not read the backlog", Some(&problem.message), None)
        });
    }
    if list.tasks.is_empty() {
        return Some(message("No tasks yet", None, None));
    }
    view.groups
        .is_empty()
        .then(|| message("No tasks match", None, None))
}

fn link(id: &str, list: &BacklogList) -> BacklogLinkView {
    let found = list
        .tasks
        .iter()
        .find(|t| t.id.to_lowercase() == id.to_lowercase());
    BacklogLinkView {
        id: id.to_owned(),
        found: found.is_some(),
        open: found.is_some_and(|t| Some(t.status.as_str()) != done_status(&list.statuses)),
    }
}

fn detail_view(task: &OpenTask, open: &OpenBacklog, title: &str) -> BacklogDetailView {
    let mut detail = BacklogDetailView {
        id: task.id.clone(),
        title: String::new(),
        notice: None,
        loading: false,
        problem: None,
        status: String::new(),
        priority: String::new(),
        task_type: String::new(),
        milestone: String::new(),
        labels: Vec::new(),
        depends_on: Vec::new(),
        parent: None,
        subtasks: Vec::new(),
        created: None,
        updated: None,
        description: Vec::new(),
        criteria: Vec::new(),
        plan: Vec::new(),
        notes: Vec::new(),
        summary: Vec::new(),
        comments: Vec::new(),
        references: Vec::new(),
    };
    let Some(list) = open.list.as_ref() else {
        detail.loading = true;
        return detail;
    };
    let Some(found) = list
        .tasks
        .iter()
        .find(|t| t.id.to_lowercase() == task.id.to_lowercase())
    else {
        detail.notice = Some(format!("{} was not found in {title}.", task.id));
        return detail;
    };
    let or_none =
        |value: Option<&String>| value.map_or_else(|| "None".to_owned(), |v| title_case(v));
    detail.title.clone_from(&found.title);
    detail.status.clone_from(&found.status);
    detail.priority = or_none(found.priority.as_ref());
    detail.task_type = or_none(found.task_type.as_ref());
    detail.milestone = found.milestone.clone().unwrap_or_else(|| "None".to_owned());
    detail.labels.clone_from(&found.labels);
    detail.depends_on = found.dependencies.iter().map(|d| link(d, list)).collect();
    detail.parent = found.parent.as_ref().map(|p| link(p, list));
    let mut subtasks: Vec<&BacklogTask> = list
        .tasks
        .iter()
        .filter(|t| {
            t.parent
                .as_ref()
                .is_some_and(|p| p.to_lowercase() == found.id.to_lowercase())
        })
        .collect();
    subtasks.sort_by(|a, b| compare_id_numbers(&a.id, &b.id));
    detail.subtasks = subtasks.iter().map(|t| link(&t.id, list)).collect();
    detail.problem.clone_from(&task.problem);
    detail.loading = task.text.is_none() && task.problem.is_none();
    if let Some(text) = &task.text {
        detail.created.clone_from(&text.created);
        detail.updated.clone_from(&text.updated);
        detail.description.clone_from(&text.description);
        detail.criteria.clone_from(&text.criteria);
        detail.plan.clone_from(&text.plan);
        detail.notes.clone_from(&text.notes);
        detail.summary.clone_from(&text.summary);
        detail.comments.clone_from(&text.comments);
        detail.references.clone_from(&text.references);
    }
    detail
}
