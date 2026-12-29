//! The card of an MCP server that the open thread's run waits for, and its sign-in page.

use crate::app::{Cmd, Model, PendingCommand};
use crate::effects::{Event, SignInPageOperation, SignInPageOutput};
use crate::view::McpCardView;
use crux_core::Command;
use pi_remote_protocol::{
    McpSignInLink, McpWait, McpWaitAction, McpWaitState, RedirectUrl, ThreadAction,
};

const PAGE_CLOSED: &str = "You closed the sign-in page.";
const PAGE_FAILED: &str = "The sign-in page could not open.";

/// What the phone holds about the card, beside the waits the desktop sends.
#[derive(Default)]
pub(crate) struct McpCard {
    /// The sign-in button the user tapped whose page has not opened yet.
    wanted: Option<Wanted>,
    /// The page the app shows.
    page: Option<Page>,
    /// How many pages the core opened; names the open one.
    pages: u32,
    /// A page answer the desktop has not got yet. Kept in memory only.
    held: Option<Held>,
    /// The sign-in whose redirect the desktop got.
    sent: Option<Sent>,
    /// What last went wrong on this phone: the wait and the text.
    message: Option<(String, String)>,
    /// The wait as it was at the last tap; its error is no longer shown.
    hidden: Option<McpWait>,
    /// The newest error of the shown wait.
    seen_error: Option<(String, String)>,
}

struct Wanted {
    wait: String,
    /// The desktop has begun the sign-in.
    starting: bool,
}

struct Page {
    number: u32,
    thread: String,
    wait: String,
    link: McpSignInLink,
}

struct Held {
    thread: String,
    wait: String,
    link: McpSignInLink,
    answer: PageAnswer,
}

/// What the page answered: the redirect it caught, or that the sign-in is to be cancelled.
enum PageAnswer {
    Redirect(String),
    Cancel,
}

struct Sent {
    command: String,
    wait: String,
    link: McpSignInLink,
}

impl McpCard {
    pub(crate) fn on_session_end(&mut self, unanswered: &[PendingCommand]) {
        // The redirect may not have arrived, so the user may sign in again.
        if let Some(sent) = &self.sent
            && unanswered.iter().any(|c| c.id == sent.command)
        {
            self.sent = None;
        }
    }

    pub(crate) fn forget(&mut self) {
        self.wanted = None;
        self.held = None;
        self.sent = None;
        self.message = None;
    }
}

/// The link of a wait whose sign-in page is open on the desktop.
fn link_of(wait: &McpWait) -> Option<&McpSignInLink> {
    wait.sign_in
        .as_ref()
        .filter(|_| wait.state == McpWaitState::SignInOpen)
}

impl Model {
    pub(crate) fn mcp_card_view(&self) -> Option<McpCardView> {
        let wait = self.shown_wait()?;
        let redirected = self.mcp_redirected(wait);
        let (status, sign_in) = match wait.state {
            McpWaitState::NeedsSignIn => (None, Some("Sign in")),
            McpWaitState::Starting => (Some("Starting sign-in..."), None),
            McpWaitState::SignInOpen if redirected => {
                (Some("Finishing sign-in on the Mac..."), None)
            }
            McpWaitState::SignInOpen => (Some("Finish signing in on the page."), Some("Sign in")),
            McpWaitState::OnMac => (Some("Sign-in is open on the Mac."), Some("Sign in here")),
            McpWaitState::Failed => (None, None),
            McpWaitState::Checking => (Some("Connecting..."), None),
        };
        let own = self
            .mcp
            .message
            .as_ref()
            .filter(|(id, _)| *id == wait.id)
            .map(|(_, text)| text.clone());
        let message = own.or_else(|| {
            wait.error
                .clone()
                .filter(|_| self.mcp.hidden.as_ref() != Some(wait))
        });
        Some(McpCardView {
            wait: wait.id.clone(),
            heading: format!("Waiting for MCP server \"{}\"", wait.server),
            status: status.map(str::to_owned),
            message,
            sign_in_label: sign_in.map(str::to_owned),
            can_check_again: wait.state == McpWaitState::Failed,
            skip_label: "Continue without it".to_owned(),
            pending: self.mcp_pending(&wait.id),
        })
    }

    pub(crate) fn mcp_sign_in(&mut self) -> Cmd {
        let Some(wait) = self.tappable_wait() else {
            return Command::done();
        };
        let offered = matches!(
            wait.state,
            McpWaitState::NeedsSignIn | McpWaitState::SignInOpen | McpWaitState::OnMac
        );
        if !offered || self.mcp_redirected(&wait) || self.mcp.page.is_some() {
            return Command::done();
        }
        self.clear_message(&wait);
        self.mcp.wanted = Some(Wanted {
            wait: wait.id.clone(),
            starting: false,
        });
        // A sign-in that is already open only needs its page, which `sync_mcp` opens.
        if wait.state == McpWaitState::SignInOpen {
            return Command::done();
        }
        self.send_mcp(wait.id, McpWaitAction::SignIn)
    }

    pub(crate) fn mcp_check_again(&mut self) -> Cmd {
        let Some(wait) = self.tappable_wait() else {
            return Command::done();
        };
        if wait.state != McpWaitState::Failed {
            return Command::done();
        }
        self.clear_message(&wait);
        self.send_mcp(wait.id, McpWaitAction::CheckAgain)
    }

    pub(crate) fn mcp_skip(&mut self) -> Cmd {
        let Some(wait) = self.tappable_wait() else {
            return Command::done();
        };
        self.mcp.wanted = None;
        self.send_mcp(wait.id, McpWaitAction::Skip)
    }

    /// Takes the desktop's answer to a command of the card.
    pub(crate) fn on_mcp_result(&mut self, id: &str, wait: String, error: Option<String>) {
        let Some(error) = error else { return };
        if self.mcp.sent.as_ref().is_some_and(|s| s.command == id) {
            self.mcp.sent = None;
        }
        self.mcp.wanted = None;
        self.mcp.message = Some((wait, error));
    }

    pub(crate) fn on_sign_in_page(&mut self, number: u32, output: SignInPageOutput) -> Cmd {
        // A page the core closed also answers; only the open one counts.
        let Some(page) = self.mcp.page.take_if(|p| p.number == number) else {
            return Command::done();
        };
        let answer = match output {
            SignInPageOutput::Caught { redirect } => PageAnswer::Redirect(redirect),
            SignInPageOutput::Closed | SignInPageOutput::Failed => {
                let text = if matches!(output, SignInPageOutput::Closed) {
                    PAGE_CLOSED
                } else {
                    PAGE_FAILED
                };
                self.mcp.message = Some((page.wait.clone(), text.to_owned()));
                PageAnswer::Cancel
            }
        };
        self.mcp.held = Some(Held {
            thread: page.thread,
            wait: page.wait,
            link: page.link,
            answer,
        });
        self.send_held()
    }

    /// Sends the page's held answer when the desktop can get it and still waits for it.
    pub(crate) fn send_held(&mut self) -> Cmd {
        if self.stale() {
            return Command::done();
        }
        // The core does not mirror another thread, and none on the thread list, so a cancel there
        // gets no link check: the desktop refuses it when the wait is gone.
        let open = self.mirror.open().map(str::to_owned);
        if let Some(held) = self.mcp.held.take_if(|h| {
            matches!(h.answer, PageAnswer::Cancel) && open.as_deref() != Some(h.thread.as_str())
        }) {
            return self.send_mcp_to(&held.thread, held.wait, McpWaitAction::CancelSignIn);
        }
        let Some(open) = open else {
            return Command::done();
        };
        let Some(held) = self.mcp.held.take_if(|h| h.thread == open) else {
            return Command::done();
        };
        if self.wait_of(&held.wait).and_then(link_of) != Some(&held.link) {
            return Command::done();
        }
        match held.answer {
            PageAnswer::Redirect(redirect) => {
                self.mcp.sent = Some(Sent {
                    command: format!("c{}", self.command_counter + 1),
                    wait: held.wait.clone(),
                    link: held.link,
                });
                let redirect = RedirectUrl(redirect);
                self.send_mcp(held.wait, McpWaitAction::FinishSignIn { redirect })
            }
            PageAnswer::Cancel => self.send_mcp(held.wait, McpWaitAction::CancelSignIn),
        }
    }

    /// Follows the waits after an event: closes a page whose sign-in ended and opens a wanted one.
    pub(crate) fn sync_mcp(&mut self) -> Cmd {
        self.follow_wait_error();
        self.follow_wanted();
        self.close_page().then(self.open_page())
    }

    fn follow_wait_error(&mut self) {
        let Some(wait) = self.mirror.mcp_waits.first() else {
            return;
        };
        let error = wait.error.clone().map(|e| (wait.id.clone(), e));
        if error != self.mcp.seen_error {
            if error.is_some() {
                self.mcp.message = None;
            }
            self.mcp.seen_error = error;
        }
        if self
            .mcp
            .hidden
            .as_ref()
            .is_some_and(|hidden| hidden != wait)
        {
            self.mcp.hidden = None;
        }
    }

    /// Drops the tap when its sign-in ended without a page.
    fn follow_wanted(&mut self) {
        let Some(wanted) = self.mcp.wanted.as_mut() else {
            return;
        };
        let state = self
            .mirror
            .mcp_waits
            .iter()
            .find(|w| w.id == wanted.wait)
            .map(|w| w.state);
        match state {
            Some(McpWaitState::Starting) => wanted.starting = true,
            Some(McpWaitState::SignInOpen) => {}
            Some(_) if !wanted.starting => {}
            _ => self.mcp.wanted = None,
        }
    }

    fn close_page(&mut self) -> Cmd {
        let Some(page) = &self.mcp.page else {
            return Command::done();
        };
        if self.mirror.open() == Some(page.thread.as_str())
            && self.wait_of(&page.wait).and_then(link_of) == Some(&page.link)
        {
            return Command::done();
        }
        self.mcp.page = None;
        Command::notify_shell(SignInPageOperation::Close).into()
    }

    fn open_page(&mut self) -> Cmd {
        if self.mcp.page.is_some() {
            return Command::done();
        }
        let Some(wanted) = &self.mcp.wanted else {
            return Command::done();
        };
        let Some(thread) = self.mirror.open() else {
            return Command::done();
        };
        let Some(link) = self.wait_of(&wanted.wait).and_then(link_of) else {
            return Command::done();
        };
        let number = self.mcp.pages + 1;
        let page = Page {
            number,
            thread: thread.to_owned(),
            wait: wanted.wait.clone(),
            link: link.clone(),
        };
        let operation = SignInPageOperation::Open {
            url: link.url.clone(),
            redirect: link.redirect.clone(),
        };
        self.mcp.pages = number;
        self.mcp.page = Some(page);
        self.mcp.wanted = None;
        Command::request_from_shell(operation).then_send(move |output| Event::SignInPageDone {
            page: number,
            output,
        })
    }

    /// The first wait of the open thread, while no question card shows.
    fn shown_wait(&self) -> Option<&McpWait> {
        if !self.mirror.cards.is_empty() {
            return None;
        }
        self.mirror.mcp_waits.first()
    }

    /// The shown wait, when its buttons do something now.
    fn tappable_wait(&self) -> Option<McpWait> {
        self.shown_wait()
            .filter(|w| !self.stale() && !self.mcp_pending(&w.id))
            .cloned()
    }

    fn wait_of(&self, id: &str) -> Option<&McpWait> {
        self.mirror.mcp_waits.iter().find(|w| w.id == id)
    }

    fn mcp_pending(&self, wait: &str) -> bool {
        self.commands.iter().any(|c| c.mcp.as_deref() == Some(wait))
    }

    /// Whether the phone already has the redirect of the wait's open sign-in.
    fn mcp_redirected(&self, wait: &McpWait) -> bool {
        let Some(link) = link_of(wait) else {
            return false;
        };
        let held = self.mcp.held.as_ref();
        let sent = self.mcp.sent.as_ref();
        held.is_some_and(|h| {
            matches!(h.answer, PageAnswer::Redirect(_)) && h.wait == wait.id && &h.link == link
        }) || sent.is_some_and(|s| s.wait == wait.id && &s.link == link)
    }

    fn clear_message(&mut self, wait: &McpWait) {
        self.mcp.message = None;
        self.mcp.hidden = Some(wait.clone());
    }

    fn send_mcp(&mut self, wait: String, action: McpWaitAction) -> Cmd {
        let Some(thread) = self.mirror.open().map(str::to_owned) else {
            return Command::done();
        };
        self.send_mcp_to(&thread, wait, action)
    }

    fn send_mcp_to(&mut self, thread: &str, wait: String, action: McpWaitAction) -> Cmd {
        if self.stale() {
            return Command::done();
        }
        // An MCP command's result goes only to `on_mcp_result`, so its `open` may be a thread that
        // is not open now.
        let id = format!("c{}", self.command_counter + 1);
        let action = ThreadAction::Mcp { wait, action };
        let (frame, accepted) = self.send_command_as(&id, thread, thread.to_owned(), None, action);
        if accepted {
            self.command_counter += 1;
        }
        frame
    }
}
