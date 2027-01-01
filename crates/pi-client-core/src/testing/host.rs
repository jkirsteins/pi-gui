//! The fake desktop host: it answers a surface's requests at once, after a delay, never until released, or with a failure.

use std::collections::HashMap;

/// What the host does with the next requests of a kind.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Plan {
    /// Answer at once.
    Answer,
    /// Answer after this many milliseconds of the fake clock.
    Delay(u64),
    /// Answer only when the test releases the request.
    Hold,
    /// Fail with this text at once.
    Fail(String),
}

/// The kind of a request.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum RequestKind {
    /// A message to send.
    Send,
    /// A draft to save.
    SaveDraft,
    /// The host's answer to the opening of a thread: its rows and its draft.
    Open,
    /// The whole transcript of a thread.
    FullTranscript,
    /// An older page of a transcript.
    OlderPage,
    /// A picked value, such as a thinking level.
    Pick,
    /// A thread to archive.
    Archive,
    /// A project's new name.
    Rename,
    /// A run to stop.
    Stop,
    /// A queued message to steer.
    Steer,
    /// A queued message to delete.
    Delete,
    /// The new text of a queued message.
    QueuedEdit,
    /// An answer of a card.
    CardAnswer,
}

/// A request from a surface to the host.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Request {
    /// The id of the request, unique per surface.
    pub id: u64,
    /// What is asked.
    pub kind: RequestKind,
    /// The thread it concerns.
    pub thread: String,
    /// The text of a send, a draft, a queued edit or a card answer.
    pub text: Option<String>,
    /// The card an answer is for.
    pub card: Option<String>,
}

/// The host's reply to a request.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Reply {
    /// The request succeeded.
    Answer(Request),
    /// The request failed with this text.
    Failure(Request, String),
}

/// A host with a fake clock.
#[derive(Debug, Default)]
pub struct FakeHost {
    now: u64,
    plans: HashMap<RequestKind, Plan>,
    due: Vec<(u64, Reply)>,
    held: Vec<Request>,
}

impl FakeHost {
    /// A host that answers everything at once.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Sets the plan for the next requests of `kind`.
    pub fn plan(&mut self, kind: RequestKind, plan: Plan) {
        self.plans.insert(kind, plan);
    }

    /// Takes in a request and applies the plan of its kind.
    pub fn receive(&mut self, request: Request) {
        match self
            .plans
            .get(&request.kind)
            .cloned()
            .unwrap_or(Plan::Answer)
        {
            Plan::Answer => self.due.push((self.now, Reply::Answer(request))),
            Plan::Delay(ms) => self.due.push((self.now + ms, Reply::Answer(request))),
            Plan::Hold => self.held.push(request),
            Plan::Fail(text) => self.due.push((self.now, Reply::Failure(request, text))),
        }
    }

    /// Moves the clock on and returns the replies due now, in request order.
    pub fn advance(&mut self, ms: u64) -> Vec<Reply> {
        self.now += ms;
        let now = self.now;
        let (ready, waiting): (Vec<_>, Vec<_>) = std::mem::take(&mut self.due)
            .into_iter()
            .partition(|(at, _)| *at <= now);
        self.due = waiting;
        ready.into_iter().map(|(_, reply)| reply).collect()
    }

    /// The ids of the held requests.
    #[must_use]
    pub fn held(&self) -> Vec<u64> {
        self.held.iter().map(|r| r.id).collect()
    }

    /// Releases a held request: its failure with `text`.
    pub fn refuse(&mut self, id: u64, text: &str) -> Option<Reply> {
        let at = self.held.iter().position(|r| r.id == id)?;
        Some(Reply::Failure(self.held.remove(at), text.to_owned()))
    }

    /// Releases a held request: its answer.
    pub fn release(&mut self, id: u64) -> Option<Reply> {
        let at = self.held.iter().position(|r| r.id == id)?;
        Some(Reply::Answer(self.held.remove(at)))
    }
}
