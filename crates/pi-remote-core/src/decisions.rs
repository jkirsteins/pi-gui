//! The Decisions sheets: a task lead's or workflow thread's settings, and a project's defaults.

use crate::app::{Cmd, Model};
use crate::header::Origin;
use crate::view::{ConnectionView, DecisionRowView, DecisionValueView, DecisionsView};
use crux_core::Command;
use pi_remote_protocol::{
    DECISIONS_SINCE_VERSION, DecisionPick, DecisionRow, DecisionType, DecisionValue, Message,
    ProjectAction, ThreadAction,
};
use serde::de::DeserializeOwned;

/// What an open sheet is for.
pub(crate) enum Scope {
    Thread(String),
    Project(String),
}

/// The open Decisions sheet.
pub(crate) struct Sheet {
    pub scope: Scope,
    /// The rows, once the desktop answered.
    pub rows: Option<Vec<DecisionRow>>,
    /// The id of the thread command that waits for its answer.
    pub pending: Option<String>,
    pub error: Option<String>,
}

fn parse<T: DeserializeOwned>(text: &str) -> Option<T> {
    serde_json::from_value(serde_json::Value::String(text.to_owned())).ok()
}

impl Model {
    /// Whether decisions are possible: the demo, or an online desktop that has them.
    pub(crate) fn offers_decisions(&self) -> bool {
        self.demo.is_some()
            || (self.state == ConnectionView::Online
                && !self.stale()
                && self.session_version() >= Some(DECISIONS_SINCE_VERSION))
    }

    /// Whether the open thread has a Decisions control: a task lead outside an epic, or a workflow thread.
    pub(crate) fn thread_can_decide(&self) -> bool {
        let Some(summary) = self.mirror.open_summary() else {
            return false;
        };
        let lead = !summary.task_threads.is_empty()
            && summary.task_lead.is_none()
            && summary.workflow_thread.is_none()
            && !summary.workflow_archived;
        let workflow = !summary.workflow_threads.is_empty() || summary.workflow_progress.is_some();
        self.offers_decisions() && (lead || workflow)
    }

    pub(crate) fn open_thread_decisions(&mut self) -> Cmd {
        if !self.thread_can_decide() {
            return Command::done();
        }
        let Some(thread) = self.mirror.open.clone() else {
            return Command::done();
        };
        self.decisions = Some(Sheet {
            scope: Scope::Thread(thread.clone()),
            rows: None,
            pending: None,
            error: None,
        });
        self.transmit(Message::ThreadDecisionsRequest { thread })
            .unwrap_or_else(|_| Command::done())
    }

    pub(crate) fn open_project_decisions(&mut self, project: String) -> Cmd {
        if !self.offers_decisions() || !self.can_header() || self.listed_project(&project).is_none()
        {
            return Command::done();
        }
        self.decisions = Some(Sheet {
            scope: Scope::Project(project.clone()),
            rows: None,
            pending: None,
            error: None,
        });
        self.transmit(Message::ProjectDecisionsRequest { project })
            .unwrap_or_else(|_| Command::done())
    }

    pub(crate) fn on_thread_decisions(&mut self, thread: &str, rows: Vec<DecisionRow>) {
        if let Some(sheet) = self
            .decisions
            .as_mut()
            .filter(|s| matches!(&s.scope, Scope::Thread(t) if t == thread))
        {
            sheet.rows = Some(rows);
        }
    }

    pub(crate) fn on_project_decisions(&mut self, project: &str, rows: Vec<DecisionRow>) {
        if let Some(sheet) = self
            .decisions
            .as_mut()
            .filter(|s| matches!(&s.scope, Scope::Project(p) if p == project))
        {
            sheet.rows = Some(rows);
        }
    }

    /// Asks the desktop again, once a pick was applied.
    fn refresh_decisions(&mut self) -> Cmd {
        let message = match self.decisions.as_ref().map(|s| &s.scope) {
            Some(Scope::Thread(thread)) => Message::ThreadDecisionsRequest {
                thread: thread.clone(),
            },
            Some(Scope::Project(project)) => Message::ProjectDecisionsRequest {
                project: project.clone(),
            },
            None => return Command::done(),
        };
        self.transmit(message).unwrap_or_else(|_| Command::done())
    }

    pub(crate) fn set_decision(&mut self, decision_type: &str, value: &str) -> Cmd {
        let (Some(decision_type), Some(value)) = (
            parse::<DecisionType>(decision_type),
            parse::<DecisionPick>(value),
        ) else {
            return Command::done();
        };
        let Some(thread) = self
            .decisions
            .as_ref()
            .and_then(|sheet| match &sheet.scope {
                Scope::Thread(thread) if sheet.pending.is_none() && sheet.rows.is_some() => {
                    Some(thread.clone())
                }
                _ => None,
            })
        else {
            return Command::done();
        };
        if !self.thread_can_decide() || self.mirror.open.as_deref() != Some(thread.as_str()) {
            return Command::done();
        }
        // The demo answers inside `send_command`, so the sheet waits for the id before the send.
        let next = self.command_counter + 1;
        let id = format!("c{next}");
        if let Some(sheet) = self.decisions.as_mut() {
            sheet.pending = Some(id);
            sheet.error = None;
        }
        let send = self.send_command(
            thread,
            None,
            ThreadAction::SetDecision {
                decision_type,
                value,
            },
        );
        if self.command_counter < next
            && let Some(sheet) = self.decisions.as_mut()
        {
            sheet.pending = None;
        }
        send
    }

    pub(crate) fn set_decision_default(&mut self, decision_type: &str, value: &str) -> Cmd {
        let (Some(decision_type), Some(value)) = (
            parse::<DecisionType>(decision_type),
            parse::<DecisionValue>(value),
        ) else {
            return Command::done();
        };
        let Some(project) = self
            .decisions
            .as_ref()
            .and_then(|sheet| match &sheet.scope {
                Scope::Project(project) if sheet.rows.is_some() => Some(project.clone()),
                _ => None,
            })
        else {
            return Command::done();
        };
        if !self.offers_decisions() {
            return Command::done();
        }
        self.send_project_command(
            &project,
            ProjectAction::SetDecisionDefault {
                decision_type,
                value,
            },
            Origin::Decisions,
        )
    }

    /// Takes the answer of a thread pick; `None` when the id is not one.
    pub(crate) fn on_decision_result(
        &mut self,
        id: &str,
        ok: bool,
        error: Option<String>,
    ) -> Option<Cmd> {
        let sheet = self
            .decisions
            .as_mut()
            .filter(|s| s.pending.as_deref() == Some(id))?;
        sheet.pending = None;
        self.commands.retain(|c| c.id != id);
        if ok {
            return Some(self.refresh_decisions());
        }
        sheet.error = Some(error.unwrap_or_else(|| "The desktop refused the change.".to_owned()));
        Some(Command::done())
    }

    /// Takes the answer of a project pick that came from the sheet.
    pub(crate) fn on_project_decision_result(
        &mut self,
        project: &str,
        ok: bool,
        error: Option<String>,
    ) -> Cmd {
        if let Some(sheet) = self
            .decisions
            .as_mut()
            .filter(|s| matches!(&s.scope, Scope::Project(p) if p == project))
        {
            if !ok {
                sheet.error =
                    Some(error.unwrap_or_else(|| "The desktop refused the change.".to_owned()));
                return Command::done();
            }
            sheet.error = None;
        }
        self.refresh_decisions()
    }

    /// Shows a failed project pick in the sheet; `false` when the sheet is gone.
    pub(crate) fn show_decision_error(&mut self, project: &str, error: String) -> bool {
        match self
            .decisions
            .as_mut()
            .filter(|s| matches!(&s.scope, Scope::Project(p) if p == project))
        {
            Some(sheet) => {
                sheet.error = Some(error);
                true
            }
            None => false,
        }
    }

    pub(crate) fn decisions_view(&self) -> Option<DecisionsView> {
        let sheet = self.decisions.as_ref()?;
        let project = matches!(sheet.scope, Scope::Project(_));
        let pending = sheet.pending.is_some()
            || matches!(&sheet.scope, Scope::Project(p) if self.header.is_pending(p));
        Some(DecisionsView {
            project,
            rows: sheet
                .rows
                .iter()
                .flatten()
                .map(|row| DecisionRowView {
                    decision_type: serde_json::to_value(row.decision_type)
                        .ok()
                        .and_then(|v| v.as_str().map(str::to_owned))
                        .unwrap_or_default(),
                    label: row.label.clone(),
                    value: match row.value {
                        DecisionValue::Ask => DecisionValueView::Ask,
                        DecisionValue::Lead => DecisionValueView::Lead,
                    },
                    pinned: row.pinned,
                })
                .collect(),
            loading: sheet.rows.is_none(),
            pending,
            error: sheet.error.clone(),
        })
    }
}
