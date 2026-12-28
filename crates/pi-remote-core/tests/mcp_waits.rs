//! Tests for the card of an MCP server that a run waits for, and for its sign-in page.

mod common;
use common::*;
use pi_remote_core::*;
use pi_remote_protocol::*;

const REDIRECT: &str = "http://127.0.0.1:8123/callback";
const CAUGHT: &str = "http://127.0.0.1:8123/callback?code=SECRETCODE&state=s1";

fn link(state: &str) -> McpSignInLink {
    McpSignInLink {
        url: format!("https://auth.test/authorize?state={state}"),
        redirect: REDIRECT.into(),
    }
}

fn wait(state: McpWaitState, error: Option<&str>) -> McpWait {
    McpWait {
        id: "m1".into(),
        server: "github".into(),
        state,
        error: error.map(str::to_owned),
        sign_in: (state == McpWaitState::SignInOpen).then(|| link("s1")),
    }
}

fn open_page() -> SignInPageOperation {
    SignInPageOperation::Open {
        url: link("s1").url,
        redirect: REDIRECT.into(),
    }
}

fn threads() -> Vec<ThreadSummary> {
    let mut helper = thread("h", "p", "Helper", ThreadStatus::Running);
    helper.task_lead = Some("x".into());
    vec![helper, thread("x", "p", "Lead", ThreadStatus::Idle)]
}

fn helper_snapshot(seq: u32, waits: Vec<McpWait>, cards: Vec<Card>) -> Message {
    let entries = vec![entry(0, EntryKind::User, "go", false)];
    Message::StateSnapshot(StateSnapshot {
        seq,
        projects: vec![project("p", "P")],
        threads: threads(),
        transcript: Some(page("h", 0, entries)),
        cards,
        mcp_waits: waits,
        queue: Vec::new(),
        merge_queue: Vec::new(),
        limits: Vec::new(),
        intent: None,
        workflow: None,
    })
}

/// A paired phone with the helper's thread open.
struct Phone {
    shell: Shell,
    desktop: FakeDesktop,
    seq: u32,
}

impl Phone {
    fn with(waits: Vec<McpWait>, cards: Vec<Card>) -> Self {
        let mut desktop = FakeDesktop::new();
        let mut shell = paired_online(&mut desktop);
        shell.send(Event::OpenThread { thread: "h".into() });
        desktop.read(&shell);
        shell.deliver(&mut desktop, &helper_snapshot(1, waits, cards));
        Self {
            shell,
            desktop,
            seq: 1,
        }
    }

    /// A phone whose sign-in page for the wait is open.
    fn with_open_page() -> Self {
        let mut phone = Self::with(vec![wait(McpWaitState::NeedsSignIn, None)], Vec::new());
        phone.shell.send(Event::McpSignIn);
        let id = phone.command(&McpWaitAction::SignIn);
        phone.result(&id, None);
        phone.waits(vec![wait(McpWaitState::SignInOpen, None)]);
        assert_eq!(phone.shell.log.pages, vec![open_page()]);
        phone
    }

    fn change(&mut self, change_of: impl FnOnce(&mut StateChange)) {
        self.seq += 1;
        let mut next = change(self.seq, self.seq - 1);
        change_of(&mut next);
        self.shell
            .deliver(&mut self.desktop, &Message::StateChange(next));
    }

    fn waits(&mut self, waits: Vec<McpWait>) {
        self.change(|c| c.mcp_waits = Some(waits));
    }

    /// The actions for the wait that the desktop got since the last read, with their command ids.
    fn actions(&mut self) -> Vec<(String, McpWaitAction)> {
        self.desktop
            .read(&self.shell)
            .into_iter()
            .filter_map(|message| match message {
                Message::Command {
                    id,
                    thread,
                    action: ThreadAction::Mcp { wait, action },
                } => {
                    assert_eq!((thread.as_str(), wait.as_str()), ("h", "m1"));
                    Some((id, action))
                }
                Message::Command { action, .. } => panic!("unexpected command {action:?}"),
                _ => None,
            })
            .collect()
    }

    /// The id of the one command the desktop got, which must be `action`.
    fn command(&mut self, action: &McpWaitAction) -> String {
        let mut actions = self.actions();
        assert_eq!(actions.len(), 1, "{actions:?}");
        let (id, got) = actions.remove(0);
        assert_eq!(&got, action);
        id
    }

    /// The desktop's answer to a command; an error refuses it.
    fn result(&mut self, id: &str, error: Option<&str>) {
        self.shell.deliver(
            &mut self.desktop,
            &Message::CommandResult {
                id: id.into(),
                ok: error.is_none(),
                error: error.map(str::to_owned),
                thread: None,
                run: None,
            },
        );
    }

    fn card(&self) -> McpCardView {
        self.mcp_card().expect("an MCP card")
    }

    fn mcp_card(&self) -> Option<McpCardView> {
        self.shell.view().thread.expect("a thread is open").mcp_card
    }

    /// Drops the socket and connects to the desktop again, up to the first snapshot.
    fn reconnect(&mut self) {
        self.shell.send(Event::NetworkChanged);
        self.shell.socket(SocketEvent::Opened);
        self.shell.presence(true);
        let mut desktop = self.desktop.restarted();
        desktop.read_upto = self.shell.log.binaries.len();
        assert_eq!(self.shell.handshake(&mut desktop), Ok(false));
        self.desktop = desktop;
        assert_eq!(self.actions(), vec![], "nothing is sent before a snapshot");
        self.seq = 1;
    }

    fn snapshot(&mut self, waits: Vec<McpWait>) {
        self.shell
            .deliver(&mut self.desktop, &helper_snapshot(1, waits, Vec::new()));
    }

    fn closes(&self) -> usize {
        let pages = &self.shell.log.pages;
        pages
            .iter()
            .filter(|p| **p == SignInPageOperation::Close)
            .count()
    }
}

fn caught() -> SignInPageOutput {
    SignInPageOutput::Caught {
        redirect: CAUGHT.into(),
    }
}

fn finish() -> McpWaitAction {
    McpWaitAction::FinishSignIn {
        redirect: RedirectUrl(CAUGHT.into()),
    }
}

#[test]
fn the_card_follows_the_wait_and_sends_its_actions() {
    use McpWaitState::{Checking, Failed, NeedsSignIn, OnMac, Starting};
    let denied = "The user denied access";
    let mut phone = Phone::with(vec![wait(NeedsSignIn, Some(denied))], Vec::new());
    let rows = [
        (NeedsSignIn, Some(denied), Some("Sign in"), None),
        (Starting, None, None, Some("Starting sign-in...")),
        (
            OnMac,
            None,
            Some("Sign in here"),
            Some("Sign-in is open on the Mac."),
        ),
        (Failed, Some("refused"), None, None),
        (Checking, None, None, Some("Connecting...")),
    ];
    for (state, error, sign_in, status) in rows {
        phone.waits(vec![wait(state, error)]);
        assert_eq!(
            phone.card(),
            McpCardView {
                wait: "m1".into(),
                heading: r#"Waiting for MCP server "github""#.into(),
                status: status.map(str::to_owned),
                message: error.map(str::to_owned),
                sign_in_label: sign_in.map(str::to_owned),
                can_check_again: state == Failed,
                skip_label: "Continue without it".into(),
                pending: false,
            },
            "{state:?}"
        );
    }

    phone.waits(vec![wait(Failed, Some("refused"))]);
    phone.shell.send(Event::McpCheckAgain);
    let id = phone.command(&McpWaitAction::CheckAgain);
    assert!(phone.card().pending);
    let view = phone.shell.view().thread.expect("a thread is open");
    assert!(!view.composer.pending, "the message box stays usable");
    phone.shell.send(Event::McpCheckAgain);
    phone.shell.send(Event::McpSkip);
    assert_eq!(phone.actions(), vec![], "the card waits for the result");
    phone.result(&id, Some("This card is closed."));
    assert_eq!(
        phone.card().message.as_deref(),
        Some("This card is closed.")
    );
    assert!(!phone.card().pending);

    phone.shell.send(Event::McpSkip);
    let id = phone.command(&McpWaitAction::Skip);
    phone.result(&id, None);
    phone.waits(Vec::new());
    assert_eq!(phone.mcp_card(), None);

    let question = Card {
        id: "K".into(),
        thread: "h".into(),
        subtask: None,
        from: None,
        heading: "Which database?".into(),
        options: vec!["Postgres".into()],
        close: CardClose::Dismiss,
    };
    let mut phone = Phone::with(vec![wait(NeedsSignIn, None)], vec![question]);
    assert!(phone.shell.view().thread.expect("open").card.is_some());
    assert_eq!(phone.mcp_card(), None);
    phone.change(|c| c.cards = Some(Vec::new()));
    assert_eq!(phone.card().wait, "m1");

    phone.shell.closed(1006);
    let frames = phone.shell.log.binaries.len();
    phone.shell.send(Event::McpSignIn);
    phone.shell.send(Event::McpSkip);
    assert_eq!(phone.shell.log.binaries.len(), frames, "not connected");
}

#[test]
fn a_sign_in_opens_the_page_and_sends_the_caught_redirect() {
    use McpWaitState::{NeedsSignIn, SignInOpen};
    let mut phone = Phone::with_open_page();
    phone.waits(vec![wait(SignInOpen, None)]);
    assert_eq!(phone.shell.log.pages, vec![open_page()], "asked once");

    assert!(!format!("{:?}", caught()).contains("SECRETCODE"));
    phone.shell.page_ended(caught());
    let id = phone.command(&finish());
    let finishing = Some("Finishing sign-in on the Mac...");
    assert_eq!(phone.card().status.as_deref(), finishing);
    assert_eq!(phone.card().sign_in_label, None);
    phone.result(&id, None);
    assert_eq!(phone.card().status.as_deref(), finishing);

    phone.waits(vec![wait(NeedsSignIn, Some("denied"))]);
    assert_eq!(phone.card().message.as_deref(), Some("denied"));
    phone.shell.send(Event::McpSignIn);
    assert_eq!(phone.card().message, None);
    phone.command(&McpWaitAction::SignIn);
    assert_eq!(phone.shell.log.pages, vec![open_page()], "no page yet");

    let mut other = Phone::with(vec![wait(SignInOpen, None)], Vec::new());
    assert_eq!(other.shell.log.pages, vec![]);
    other.shell.send(Event::McpSignIn);
    assert_eq!(other.shell.log.pages, vec![open_page()]);
    assert_eq!(other.actions(), vec![]);
}

#[test]
fn a_closed_page_keeps_the_card_and_an_ended_wait_closes_the_page() {
    use McpWaitState::NeedsSignIn;
    for (output, text) in [
        (SignInPageOutput::Closed, "You closed the sign-in page."),
        (SignInPageOutput::Failed, "The sign-in page could not open."),
    ] {
        let mut phone = Phone::with_open_page();
        phone.shell.page_ended(output);
        assert_eq!(phone.card().message.as_deref(), Some(text));
        let id = phone.command(&McpWaitAction::CancelSignIn);
        phone.result(&id, None);
        phone.waits(vec![wait(NeedsSignIn, None)]);
        assert_eq!(phone.card().message.as_deref(), Some(text));
        assert_eq!(phone.card().sign_in_label.as_deref(), Some("Sign in"));
    }

    let mut gone = Phone::with_open_page();
    gone.waits(Vec::new());
    let mut ended = Phone::with_open_page();
    ended.waits(vec![wait(NeedsSignIn, Some("Timed out"))]);
    assert_eq!(ended.card().message.as_deref(), Some("Timed out"));
    let mut left = Phone::with_open_page();
    left.shell.send(Event::OpenThread { thread: "x".into() });
    closed_once(gone, "gone");
    closed_once(ended, "ended");
    closed_once(left, "left");
}

/// The core asked once to close the page and did not cancel the sign-in.
fn closed_once(mut phone: Phone, name: &str) {
    assert_eq!(phone.closes(), 1, "{name}");
    // The app answers the page it closed.
    phone.shell.page_ended(SignInPageOutput::Closed);
    assert_eq!(phone.actions(), vec![], "{name}");
    assert_eq!(phone.closes(), 1, "{name}");
}

#[test]
fn a_redirect_caught_while_offline_is_sent_after_the_reconnect() {
    use McpWaitState::{NeedsSignIn, SignInOpen};
    let other_link = McpWait {
        sign_in: Some(link("s2")),
        ..wait(SignInOpen, None)
    };
    for (waits, sent) in [
        (vec![wait(SignInOpen, None)], true),
        (Vec::new(), false),
        (vec![other_link], false),
    ] {
        let mut phone = Phone::with_open_page();
        phone.shell.closed(1006);
        phone.shell.page_ended(caught());
        phone.reconnect();
        phone.snapshot(waits.clone());
        let expected = if sent { vec![finish()] } else { Vec::new() };
        let actions: Vec<_> = phone.actions().into_iter().map(|(_, a)| a).collect();
        assert_eq!(actions, expected, "{waits:?}");
        phone.snapshot(vec![wait(SignInOpen, None)]);
        phone.waits(vec![wait(NeedsSignIn, None)]);
        assert_eq!(phone.actions(), vec![], "sent at most once");

        let stored = phone.shell.log.stores.iter().filter_map(|s| match s {
            StoreOperation::Save { value } => Some(value),
            _ => None,
        });
        let prefs = phone.shell.log.prefs.iter().filter_map(|p| match p {
            PrefsOperation::Save { value } => Some(value),
            PrefsOperation::Load => None,
        });
        for value in stored.chain(prefs) {
            assert!(!String::from_utf8_lossy(value).contains("SECRETCODE"));
        }
    }
}

#[test]
fn a_page_closed_while_offline_cancels_after_the_reconnect() {
    use McpWaitState::SignInOpen;
    let no_link = McpWait {
        sign_in: None,
        ..wait(SignInOpen, None)
    };
    for (waits, cancelled) in [(vec![wait(SignInOpen, None)], true), (vec![no_link], false)] {
        let mut phone = Phone::with_open_page();
        phone.shell.closed(1006);
        phone.shell.page_ended(SignInPageOutput::Closed);
        phone.reconnect();
        phone.snapshot(waits.clone());
        let expected = if cancelled {
            vec![McpWaitAction::CancelSignIn]
        } else {
            Vec::new()
        };
        let actions: Vec<_> = phone.actions().into_iter().map(|(_, a)| a).collect();
        assert_eq!(actions, expected, "{waits:?}");
        if cancelled {
            assert_eq!(
                phone.card().message.as_deref(),
                Some("You closed the sign-in page.")
            );
        }
        phone.snapshot(vec![wait(SignInOpen, None)]);
        assert_eq!(phone.actions(), vec![], "sent at most once");
    }
}

#[test]
fn a_page_closed_while_offline_cancels_after_another_thread_opens() {
    let mut phone = Phone::with_open_page();
    phone.shell.closed(1006);
    phone.shell.page_ended(SignInPageOutput::Closed);
    phone.shell.send(Event::OpenThread { thread: "x".into() });
    phone.reconnect();
    let Message::StateSnapshot(mut snapshot) = helper_snapshot(1, Vec::new(), Vec::new()) else {
        unreachable!()
    };
    snapshot.transcript = Some(page("x", 0, vec![entry(0, EntryKind::User, "lead", false)]));
    phone
        .shell
        .deliver(&mut phone.desktop, &Message::StateSnapshot(snapshot));
    let commands: Vec<_> = phone
        .desktop
        .read(&phone.shell)
        .into_iter()
        .filter_map(|message| match message {
            Message::Command { thread, action, .. } => Some((thread, action)),
            _ => None,
        })
        .collect();
    assert_eq!(
        commands,
        vec![(
            "h".to_owned(),
            ThreadAction::Mcp {
                wait: "m1".into(),
                action: McpWaitAction::CancelSignIn,
            },
        )]
    );
}

#[test]
fn a_page_closed_while_offline_cancels_from_the_thread_list() {
    let mut phone = Phone::with_open_page();
    phone.shell.closed(1006);
    phone.shell.page_ended(SignInPageOutput::Closed);
    phone.shell.send(Event::CloseThread);
    phone.reconnect();
    let Message::StateSnapshot(mut snapshot) = helper_snapshot(1, Vec::new(), Vec::new()) else {
        unreachable!()
    };
    snapshot.transcript = None;
    phone
        .shell
        .deliver(&mut phone.desktop, &Message::StateSnapshot(snapshot));
    let commands: Vec<_> = phone
        .desktop
        .read(&phone.shell)
        .into_iter()
        .filter_map(|message| match message {
            Message::Command { thread, action, .. } => Some((thread, action)),
            _ => None,
        })
        .collect();
    assert_eq!(
        commands,
        vec![(
            "h".to_owned(),
            ThreadAction::Mcp {
                wait: "m1".into(),
                action: McpWaitAction::CancelSignIn,
            },
        )]
    );
}
