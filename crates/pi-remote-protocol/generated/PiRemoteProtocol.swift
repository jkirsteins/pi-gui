import Foundation

/// The address a sign-in page redirected to. It holds an authorization code, so its debug text
/// does not show it.
public typealias RedirectUrl = String

/// One archived task or thread of the archive list. Needs protocol version 20.
public struct ArchivedTask: Codable {
	/// The thread id.
	public let thread: String
	/// The thread's title.
	public let title: String
	/// The name of the project the thread belongs to.
	public let project: String
	/// The epic the task was a subtask of, when it was one.
	public let epic: String?
	/// When the thread was archived, as an ISO 8601 time.
	public let archived_at: String
	/// The task's length and disk space in a few words, for its row, when it has a report.
	public let summary: String?
	/// The lines of the task's closing report, its length first. Empty for a thread without one.
	public let report: [String]?
	/// The thread's own account of what it cleaned up, word for word, when it gave one.
	public let cleanup: String?

	public init(thread: String, title: String, project: String, epic: String?, archived_at: String, summary: String?, report: [String]?, cleanup: String?) {
		self.thread = thread
		self.title = title
		self.project = project
		self.epic = epic
		self.archived_at = archived_at
		self.summary = summary
		self.report = report
		self.cleanup = cleanup
	}
}

/// A comment on a task. Needs protocol version 10.
public struct BacklogComment: Codable {
	/// The comment's markdown.
	public let body: String
	/// The author.
	public let author: String?
	/// The date as the CLI prints it.
	public let created: String?

	public init(body: String, author: String?, created: String?) {
		self.body = body
		self.author = author
		self.created = created
	}
}

/// An acceptance criterion. Needs protocol version 10.
public struct BacklogCriterion: Codable {
	/// The criterion's text.
	public let text: String
	/// Whether it is checked.
	public let checked: Bool?

	public init(text: String, checked: Bool?) {
		self.text = text
		self.checked = checked
	}
}

/// One task of a backlog list. Needs protocol version 10.
public struct BacklogTask: Codable {
	/// The task id, for example TASK-12.
	public let id: String
	/// The title.
	public let title: String
	/// The status.
	public let status: String
	/// The priority in lower case.
	public let priority: String?
	/// The task type.
	public let task_type: String?
	/// The labels.
	public let labels: [String]?
	/// The milestone.
	public let milestone: String?
	/// The ids of the tasks this one depends on.
	public let dependencies: [String]?
	/// The parent task id.
	public let parent: String?
	/// Whether Backlog.md says the task is ready.
	public let ready: Bool?
	/// The index of the task in the desktop's manual order.
	public let rank: UInt32
	/// The creation time in Unix seconds.
	public let created: UInt32?
	/// The update time in Unix seconds, else the creation time.
	public let updated: UInt32?

	public init(id: String, title: String, status: String, priority: String?, task_type: String?, labels: [String]?, milestone: String?, dependencies: [String]?, parent: String?, ready: Bool?, rank: UInt32, created: UInt32?, updated: UInt32?) {
		self.id = id
		self.title = title
		self.status = status
		self.priority = priority
		self.task_type = task_type
		self.labels = labels
		self.milestone = milestone
		self.dependencies = dependencies
		self.parent = parent
		self.ready = ready
		self.rank = rank
		self.created = created
		self.updated = updated
	}
}

/// Why the desktop cannot read a backlog or a task. Needs protocol version 10.
public enum BacklogProblemKind: String, Codable {
	/// The Backlog.md command is not installed.
	case cliMissing = "cli_missing"
	/// The command failed.
	case cliError = "cli_error"
	/// The command's output has an unknown shape.
	case schema
	/// The project has no backlog, or the task does not exist.
	case notFound = "not_found"
}

/// A backlog problem. Needs protocol version 10.
public struct BacklogProblem: Codable {
	/// What went wrong.
	public let kind: BacklogProblemKind
	/// A message for the user.
	public let message: String

	public init(kind: BacklogProblemKind, message: String) {
		self.kind = kind
		self.message = message
	}
}

/// One page of a project's task list. Needs protocol version 10.
public struct BacklogList: Codable {
	/// The project id.
	public let project: String
	/// Counts up per read of the list for this phone.
	public let revision: UInt32
	/// The index of the page's first task.
	public let start: UInt32
	/// The number of tasks in the list.
	public let total: UInt32
	/// The statuses of the backlog, in order.
	public let statuses: [String]?
	/// The tasks of this page.
	public let tasks: [BacklogTask]?
	/// Why the list cannot be read; then there are no tasks.
	public let problem: BacklogProblem?

	public init(project: String, revision: UInt32, start: UInt32, total: UInt32, statuses: [String]?, tasks: [BacklogTask]?, problem: BacklogProblem?) {
		self.project = project
		self.revision = revision
		self.start = start
		self.total = total
		self.statuses = statuses
		self.tasks = tasks
		self.problem = problem
	}
}

/// A project that has a Backlog.md backlog. Needs protocol version 10.
public struct BacklogProject: Codable {
	/// The project id: the backlog repository id.
	public let id: String
	/// The project's name.
	public let name: String

	public init(id: String, name: String) {
		self.id = id
		self.name = name
	}
}

/// The text of one task. Needs protocol version 10.
public struct BacklogTaskDetail: Codable {
	/// The project id.
	public let project: String
	/// The task id.
	public let task: String
	/// The creation date as the CLI prints it.
	public let created: String?
	/// The update date as the CLI prints it.
	public let updated: String?
	/// The description, markdown.
	public let description: String?
	/// The acceptance criteria.
	public let criteria: [BacklogCriterion]?
	/// The implementation plan, markdown.
	public let plan: String?
	/// The implementation notes, markdown.
	public let notes: String?
	/// The final summary, markdown.
	public let summary: String?
	/// The comments.
	public let comments: [BacklogComment]?
	/// The references.
	public let references: [String]?
	/// Why the desktop cannot read the task.
	public let problem: BacklogProblem?

	public init(project: String, task: String, created: String?, updated: String?, description: String?, criteria: [BacklogCriterion]?, plan: String?, notes: String?, summary: String?, comments: [BacklogComment]?, references: [String]?, problem: BacklogProblem?) {
		self.project = project
		self.task = task
		self.created = created
		self.updated = updated
		self.description = description
		self.criteria = criteria
		self.plan = plan
		self.notes = notes
		self.summary = summary
		self.comments = comments
		self.references = references
		self.problem = problem
	}
}

/// A base folder the New project form suggests. Needs protocol version 11.
public struct BaseFolder: Codable {
	/// The absolute path of the folder.
	public let path: String
	/// The names of up to three projects in the folder, in project list order.
	public let projects: [String]?
	/// How many projects the folder holds.
	public let project_count: UInt32?

	public init(path: String, projects: [String]?, project_count: UInt32?) {
		self.path = path
		self.projects = projects
		self.project_count = project_count
	}
}

/// A design that waits for the user's approval.
public struct BoardApproval: Codable {
	/// The lead's thread; the answer goes to it.
	public let thread: String
	/// The request id of the confirm card.
	public let card: String
	/// The task name, without the "Approve design: " prefix.
	public let title: String
	/// Markdown.
	public let message: String

	public init(thread: String, card: String, title: String, message: String) {
		self.thread = thread
		self.card = card
		self.title = title
		self.message = message
	}
}

/// The status of a row of the workflow board.
public enum BoardNodeKind: String, Codable {
	/// The subtask is merged.
	case done
	/// The subtask failed.
	case failed
	/// The subtask's lead waits for the user.
	case needsYou = "needs_you"
	/// The subtask's lead runs.
	case running
	/// The subtask is ready and waits for a free slot.
	case queued
	/// The subtask waits on other subtasks.
	case waiting
}

/// A subtask that needs the user's attention.
public struct BoardAttention: Codable {
	/// The subtask's task id.
	public let task_id: String
	/// The subtask's title.
	public let title: String
	/// `failed` or `needs_you`.
	public let kind: BoardNodeKind
	/// The lead's thread id, when the phone lists it.
	public let lead: String?

	public init(task_id: String, title: String, kind: BoardNodeKind, lead: String?) {
		self.task_id = task_id
		self.title = title
		self.kind = kind
		self.lead = lead
	}
}

/// A subtask row of the workflow board.
public struct BoardRow: Codable {
	/// The subtask's task id.
	public let task_id: String
	/// The subtask's title.
	public let title: String
	/// The status kind.
	public let kind: BoardNodeKind
	/// The status text, worded by the desktop.
	public let label: String
	/// The error of a failed subtask.
	public let error: String?
	/// The lead's thread id, when the phone lists it.
	public let lead: String?

	public init(task_id: String, title: String, kind: BoardNodeKind, label: String, error: String?, lead: String?) {
		self.task_id = task_id
		self.title = title
		self.kind = kind
		self.label = label
		self.error = error
		self.lead = lead
	}
}

/// A step of the workflow board.
public struct BoardStep: Codable {
	/// The step's name.
	public let name: String
	/// Blockers that every blocked row of the step shares.
	public let after: [String]?
	/// The rows of the step.
	public let rows: [BoardRow]

	public init(name: String, after: [String]?, rows: [BoardRow]) {
		self.name = name
		self.after = after
		self.rows = rows
	}
}

/// How a card is closed without picking an option.
public enum CardClose: String, Codable {
	/// Dismiss a choice.
	case dismiss
	/// Cancel a confirmation.
	case cancel
}

/// An open card the user can answer: only what is needed to answer it.
public struct Card: Codable {
	/// The request id of the question.
	public let id: String
	/// The id of the thread that owns the card; answers go to it.
	public let thread: String
	/// The subtask the card belongs to, in a workflow thread.
	public let subtask: String?
	/// The label of the worker or helper thread that raised the card, when it is not the thread itself.
	public let from: String?
	/// The heading of the question.
	public let heading: String
	/// The options, in order; a confirmation has one, "Confirm".
	public let options: [String]
	/// How the card closes without an option.
	public let close: CardClose

	public init(id: String, thread: String, subtask: String?, from: String?, heading: String, options: [String], close: CardClose) {
		self.id = id
		self.thread = thread
		self.subtask = subtask
		self.from = from
		self.heading = heading
		self.options = options
		self.close = close
	}
}

/// The decision types a lead can decide on its own. Needs protocol version 13.
public enum DecisionType: String, Codable {
	/// The lead's own questions.
	case question
	/// Backlog and out-of-scope findings.
	case backlog
	/// The understanding card.
	case understanding
	/// Design and plan approval.
	case design
	/// Contract changes.
	case amendment
	/// Worker model switch.
	case workerModel = "worker_model"
	/// Task kind switch.
	case taskKind = "task_kind"
	/// Skip local tests.
	case waiveChecks = "waive_checks"
	/// Merge.
	case merge
	/// Done.
	case done
	/// A subtask lead's questions, in an epic.
	case subtaskQuestion = "subtask_question"
	/// The cards of a task's workers and helpers. Needs protocol version 15. A desktop no longer
	/// sends it in a decision row: such a card now has the type of its own row. It stays for
	/// decision entries saved under it and for the rows of an older desktop.
	case subthreadCard = "subthread_card"
}

/// Who made a decision. Needs protocol version 13.
public enum DecidedBy: String, Codable {
	/// The task lead.
	case lead
	/// The lead of an epic workflow.
	case workflowLead = "workflow_lead"
}

/// A decision a lead made itself, for an entry of kind `decision`. Needs protocol version 13.
public struct DecisionEntry: Codable {
	/// The decision type.
	public let decision_type: DecisionType
	/// The label of the decision type.
	public let label: String
	/// Who decided.
	public let decided_by: DecidedBy
	/// The subtask the decision is for, in an epic.
	public let subtask: String?
	/// What was decided.
	public let what: String
	/// Why.
	public let why: String
	/// What it costs.
	public let cost: String
	/// What it changes.
	public let impact: String

	public init(decision_type: DecisionType, label: String, decided_by: DecidedBy, subtask: String?, what: String, why: String, cost: String, impact: String) {
		self.decision_type = decision_type
		self.label = label
		self.decided_by = decided_by
		self.subtask = subtask
		self.what = what
		self.why = why
		self.cost = cost
		self.impact = impact
	}
}

/// The setting of a decision type. Needs protocol version 13.
public enum DecisionValue: String, Codable {
	/// The user decides.
	case ask
	/// The lead decides.
	case lead
}

/// One decision type of a thread or a project with its setting. Needs protocol version 13.
public struct DecisionRow: Codable {
	/// The decision type.
	public let decision_type: DecisionType
	/// The label of the decision type.
	public let label: String
	/// The setting.
	public let value: DecisionValue
	/// Whether the thread pinned this type; never set for a project.
	public let pinned: Bool?

	public init(decision_type: DecisionType, label: String, value: DecisionValue, pinned: Bool?) {
		self.decision_type = decision_type
		self.label = label
		self.value = value
		self.pinned = pinned
	}
}

/// An inclusive range of protocol versions a peer supports.
public struct VersionRange: Codable {
	/// The lowest protocol version.
	public let min: UInt16
	/// The highest protocol version.
	public let max: UInt16

	public init(min: UInt16, max: UInt16) {
		self.min = min
		self.max = max
	}
}

/// The payload of the first handshake message, sent by the phone.
public struct Hello: Codable {
	/// The protocol versions the phone supports.
	public let versions: VersionRange
	/// The one-time secret from the pairing code, sent only when pairing.
	public let pairing_secret: String?
	/// The phone's display name, sent only when pairing.
	public let name: String?

	public init(versions: VersionRange, pairing_secret: String?, name: String?) {
		self.versions = versions
		self.pairing_secret = pairing_secret
		self.name = name
	}
}


/// Generated type representing the anonymous struct variant `Attachment` of the `ImageSource` Rust enum
public struct ImageSourceAttachmentInner: Codable {
	/// The index of the entry.
	public let entry: UInt32
	/// The position among the image attachments of the entry.
	public let index: UInt32

	public init(entry: UInt32, index: UInt32) {
		self.entry = entry
		self.index = index
	}
}

/// Generated type representing the anonymous struct variant `File` of the `ImageSource` Rust enum
public struct ImageSourceFileInner: Codable {
	/// The path of the file on the desktop.
	public let path: String

	public init(path: String) {
		self.path = path
	}
}

/// Generated type representing the anonymous struct variant `ProjectIcon` of the `ImageSource` Rust enum
public struct ImageSourceProjectIconInner: Codable {
	/// The project id.
	public let project: String
	/// The id of the icon.
	public let icon: String

	public init(project: String, icon: String) {
		self.project = project
		self.icon = icon
	}
}
/// Where an image of a thread comes from.
public enum ImageSource: Codable {
	/// An image attachment of a user entry.
	case attachment(ImageSourceAttachmentInner)
	/// A local file the transcript refers to.
	case file(ImageSourceFileInner)
	/// A project's icon. Needs protocol version 4.
	case projectIcon(ImageSourceProjectIconInner)

	enum CodingKeys: String, CodingKey, Codable {
		case attachment,
			file,
			projectIcon = "project_icon"
	}

	private enum ContainerCodingKeys: String, CodingKey {
		case type, content
	}

	public init(from decoder: Decoder) throws {
		let container = try decoder.container(keyedBy: ContainerCodingKeys.self)
		if let type = try? container.decode(CodingKeys.self, forKey: .type) {
			switch type {
			case .attachment:
				if let content = try? container.decode(ImageSourceAttachmentInner.self, forKey: .content) {
					self = .attachment(content)
					return
				}
			case .file:
				if let content = try? container.decode(ImageSourceFileInner.self, forKey: .content) {
					self = .file(content)
					return
				}
			case .projectIcon:
				if let content = try? container.decode(ImageSourceProjectIconInner.self, forKey: .content) {
					self = .projectIcon(content)
					return
				}
			}
		}
		throw DecodingError.typeMismatch(ImageSource.self, DecodingError.Context(codingPath: decoder.codingPath, debugDescription: "Wrong type for ImageSource"))
	}

	public func encode(to encoder: Encoder) throws {
		var container = encoder.container(keyedBy: ContainerCodingKeys.self)
		switch self {
		case .attachment(let content):
			try container.encode(CodingKeys.attachment, forKey: .type)
			try container.encode(content, forKey: .content)
		case .file(let content):
			try container.encode(CodingKeys.file, forKey: .type)
			try container.encode(content, forKey: .content)
		case .projectIcon(let content):
			try container.encode(CodingKeys.projectIcon, forKey: .type)
			try container.encode(content, forKey: .content)
		}
	}
}

/// A page of the bytes of an image.
public struct ImagePage: Codable {
	/// The thread of the image.
	public let thread: String
	/// The image the page belongs to.
	public let image: ImageSource
	/// The byte offset of this page.
	public let offset: UInt32
	/// The size of the whole image in bytes.
	public let total: UInt32
	/// The bytes of this page, as standard base64 with padding.
	public let data: String
	/// The attempt of the request; the answer echoes it.
	public let attempt: UInt32

	public init(thread: String, image: ImageSource, offset: UInt32, total: UInt32, data: String, attempt: UInt32) {
		self.thread = thread
		self.image = image
		self.offset = offset
		self.total = total
		self.data = data
		self.attempt = attempt
	}
}

/// The tone of a limit line.
public enum LimitTone: String, Codable {
	/// Requests are refused.
	case error
	/// Work goes on but costs money.
	case warning
}

/// One limit status, as the desktop words it.
public struct LimitLine: Codable {
	/// The tone of the line.
	public let tone: LimitTone
	/// The short title.
	public let title: String
	/// The detail text.
	public let detail: String

	public init(tone: LimitTone, title: String, detail: String) {
		self.tone = tone
		self.title = title
		self.detail = detail
	}
}

/// The sign-in page of an MCP server and the loopback address it redirects to.
public struct McpSignInLink: Codable {
	/// The page to open.
	public let url: String
	/// The address whose request the phone catches.
	public let redirect: String

	public init(url: String, redirect: String) {
		self.url = url
		self.redirect = redirect
	}
}

/// Where a wait for an MCP server stands.
public enum McpWaitState: String, Codable {
	/// The server needs a sign-in.
	case needsSignIn = "needs_sign_in"
	/// A sign-in is starting.
	case starting
	/// A sign-in started on the phone waits for the redirect.
	case signInOpen = "sign_in_open"
	/// A sign-in is open on the desktop.
	case onMac = "on_mac"
	/// The server failed to connect.
	case failed
	/// The desktop is connecting to the server.
	case checking
}

/// An MCP server that a thread's run waits for.
public struct McpWait: Codable {
	/// The id an action names the wait by.
	public let id: String
	/// The name of the server.
	public let server: String
	/// Where the wait stands.
	public let state: McpWaitState
	/// The last thing that went wrong.
	public let error: String?
	/// The sign-in page, while a sign-in started on the phone is open.
	public let sign_in: McpSignInLink?

	public init(id: String, server: String, state: McpWaitState, error: String?, sign_in: McpSignInLink?) {
		self.id = id
		self.server = server
		self.state = state
		self.error = error
		self.sign_in = sign_in
	}
}

/// One task of a merge queue lane. Needs protocol version 14.
public struct MergeEntry: Codable {
	/// The task's lead thread id.
	public let thread: String
	/// The thread title.
	public let title: String
	/// The 1-based place in the lane's order; none for a task that is fixing.
	public let position: UInt32?
	/// Whether the task is the lane's head.
	public let head: Bool
	/// What the task is doing, as the desktop's Merge queue section shows it.
	public let step_text: String
	/// When the step started, as an ISO time.
	public let step_since: String

	public init(thread: String, title: String, position: UInt32?, head: Bool, step_text: String, step_since: String) {
		self.thread = thread
		self.title = title
		self.position = position
		self.head = head
		self.step_text = step_text
		self.step_since = step_since
	}
}

/// What a merge queue lane is doing. Needs protocol version 14.
public enum MergeActivity: String, Codable {
	/// The lane has a head.
	case active
	/// The lane has tasks and no head.
	case waiting
	/// The lane is paused until the user resumes it.
	case paused
}

/// One lane of the merge queue: a repository and a base branch. Needs protocol version 14.
public struct MergeLane: Codable {
	/// The lane id, `<repository>:<base>`.
	public let id: String
	/// The label, `<repository> into <base>`.
	public let label: String
	/// What the lane is doing.
	public let activity: MergeActivity
	/// Why the lane is paused, when it is.
	public let paused_text: String?
	/// The tasks in the lane's order, then the tasks that are fixing.
	public let entries: [MergeEntry]

	public init(id: String, label: String, activity: MergeActivity, paused_text: String?, entries: [MergeEntry]) {
		self.id = id
		self.label = label
		self.activity = activity
		self.paused_text = paused_text
		self.entries = entries
	}
}

/// A model the New thread picker offers.
public struct ModelChoice: Codable {
	/// The provider id.
	public let provider: String
	/// The model id.
	public let model: String
	/// The name shown in the picker.
	public let label: String

	public init(provider: String, model: String, label: String) {
		self.provider = provider
		self.model = model
		self.label = label
	}
}

/// A model, named by its provider and id.
public struct ModelRef: Codable {
	/// The provider id.
	public let provider: String
	/// The model id.
	public let model: String

	public init(provider: String, model: String) {
		self.provider = provider
		self.model = model
	}
}

/// A project that groups threads.
public struct Project: Codable {
	/// The project id.
	public let id: String
	/// The project name.
	public let name: String
	/// Whether the New thread screen offers a worktree for this project.
	public let offers_worktree: Bool?
	/// Whether the New thread screen offers the Lifecycle / Freeform choice for this project.
	public let offers_process: Bool?
	/// The id of the project's stored icon.
	public let icon: String?
	/// Whether the project header has a Run button.
	public let offers_run: Bool?
	/// Whether the project header offers Remove worktree.
	public let offers_remove_worktree: Bool?

	public init(id: String, name: String, offers_worktree: Bool?, offers_process: Bool?, icon: String?, offers_run: Bool?, offers_remove_worktree: Bool?) {
		self.id = id
		self.name = name
		self.offers_worktree = offers_worktree
		self.offers_process = offers_process
		self.icon = icon
		self.offers_run = offers_run
		self.offers_remove_worktree = offers_remove_worktree
	}
}

/// What a question record holds besides its heading, which is the entry text.
public struct QuestionEntry: Codable {
	/// The request id of the question; it is the id of its card while open.
	public let id: String
	/// The subtask the question belongs to, in a workflow thread.
	public let subtask: String?
	/// The label of the worker or helper thread that raised the card, when it is not the thread itself.
	public let from: String?
	/// How the question closed; none while it is open.
	public let outcome: String?
	/// The labels of the sections of the record; an empty label is the unnamed section.
	public let sections: [String]?

	public init(id: String, subtask: String?, from: String?, outcome: String?, sections: [String]?) {
		self.id = id
		self.subtask = subtask
		self.from = from
		self.outcome = outcome
		self.sections = sections
	}
}

/// One message in the open thread's queue. Needs protocol version 12 to act on it.
public struct QueuedMessage: Codable {
	/// The desktop's id of the queued message.
	public let id: String
	/// The text the queue shows.
	public let text: String
	/// How many attachments the message has.
	public let attachments: UInt32?
	/// Whether the message can steer the running turn now.
	public let can_steer: Bool?
	/// Whether the phone can edit the message's text.
	public let can_edit: Bool?

	public init(id: String, text: String, attachments: UInt32?, can_steer: Bool?, can_edit: Bool?) {
		self.id = id
		self.text = text
		self.attachments = attachments
		self.can_steer = can_steer
		self.can_edit = can_edit
	}
}

/// What a quiet mark says about a thread.
public enum QuietKind: String, Codable {
	/// The task waits on CI checks.
	case ci
	/// The thread sleeps until a scheduled wake-up.
	case sleeping
}

/// The mark of a thread that waits quietly: on CI checks or asleep until a scheduled run.
public struct QuietMark: Codable {
	/// Whether the thread waits on CI or sleeps.
	public let kind: QuietKind
	/// Whether the mark comes from threads under this one, not from the thread itself.
	public let rolled_up: Bool?
	/// When the thread wakes, as an ISO 8601 time. Left out when unknown.
	public let wakes_at: String?

	public init(kind: QuietKind, rolled_up: Bool?, wakes_at: String?) {
		self.kind = kind
		self.rolled_up = rolled_up
		self.wakes_at = wakes_at
	}
}

/// The state of a script run.
public enum RunState: String, Codable {
	/// The run is going.
	case running
	/// The run ended with exit code 0.
	case succeeded
	/// The run ended with an error.
	case failed
	/// The run was stopped.
	case stopped
}

/// The header of a watched run and its new output.
public struct RunOutput: Codable {
	/// The run id.
	public let run: String
	/// The script name.
	public let name: String
	/// The command line of the run.
	public let command: String
	/// The state of the run.
	public let state: RunState
	/// The desktop's end label, for example "Exit code 3" or "Stopped (app quit)".
	public let ended: String?
	/// Output text, with its ANSI escape codes.
	public let text: String
	/// True when `text` replaces all output the phone holds; false when it follows it.
	public let replace: Bool

	public init(run: String, name: String, command: String, state: RunState, ended: String?, text: String, replace: Bool) {
		self.run = run
		self.name = name
		self.command = command
		self.state = state
		self.ended = ended
		self.text = text
		self.replace = replace
	}
}

/// One script of a project.
public struct Script: Codable {
	/// The script id.
	public let id: String
	/// The script name.
	public let name: String
	/// The command the script runs.
	public let command: String
	/// The id of the script's active run, when it runs.
	public let run: String?

	public init(id: String, name: String, command: String, run: String?) {
		self.id = id
		self.name = name
		self.command = command
		self.run = run
	}
}

/// The scripts of one source: `package.json`, a package name, or `Makefile`.
public struct ScriptGroup: Codable {
	/// The source of the scripts.
	public let label: String
	/// The scripts of the source.
	public let scripts: [Script]

	public init(label: String, scripts: [Script]) {
		self.label = label
		self.scripts = scripts
	}
}

/// A project's scripts, or why they cannot be listed.
public struct ScriptList: Codable {
	/// The project id.
	public let project: String
	/// The project folder's name; empty with an error.
	public let folder: String
	/// The branch of the folder, when it has one.
	public let branch: String?
	/// The script groups, in order.
	public let groups: [ScriptGroup]?
	/// Why the scripts cannot be listed.
	public let error: String?

	public init(project: String, folder: String, branch: String?, groups: [ScriptGroup]?, error: String?) {
		self.project = project
		self.folder = folder
		self.branch = branch
		self.groups = groups
		self.error = error
	}
}

/// A page of one section of a question record.
public struct SectionPage: Codable {
	/// The thread of the record.
	public let thread: String
	/// The request id of the record.
	public let question: String
	/// The index of the section in the entry's `sections`.
	public let section: UInt32
	/// The UTF-8 byte offset the text starts at.
	public let offset: UInt32
	/// The UTF-8 byte length of the whole section.
	public let total: UInt32
	/// The text of the page, whole characters.
	public let text: String

	public init(thread: String, question: String, section: UInt32, offset: UInt32, total: UInt32, text: String) {
		self.thread = thread
		self.question = question
		self.section = section
		self.offset = offset
		self.total = total
		self.text = text
	}
}

/// The run state of a thread.
public enum ThreadStatus: String, Codable {
	/// The thread is not running.
	case idle
	/// The thread is running.
	case running
	/// The last run of the thread failed.
	case failed
}

/// One thread of a task, as the desktop's pill row shows it.
public struct TaskThread: Codable {
	/// The thread id.
	public let id: String
	/// "Lead", the worker's role label, or the helper's thread title.
	public let label: String
	/// The run state of the thread itself.
	public let status: ThreadStatus
	/// Whether the pill shows the needs-you mark.
	public let needs_you: Bool
	/// Whether the pill shows the grey running mark: threads under it run, the thread itself does not.
	public let rolled_up_running: Bool?
	/// The CI or sleep mark of the pill. Left out when the pill shows none.
	public let quiet_mark: QuietMark?
	/// The provider id of the thread, for example "claude-bridge". Left out when unknown.
	public let provider: String?

	public init(id: String, label: String, status: ThreadStatus, needs_you: Bool, rolled_up_running: Bool?, quiet_mark: QuietMark?, provider: String?) {
		self.id = id
		self.label = label
		self.status = status
		self.needs_you = needs_you
		self.rolled_up_running = rolled_up_running
		self.quiet_mark = quiet_mark
		self.provider = provider
	}
}

/// The pause of a thread. Left out for a thread that no pause holds.
public enum ThreadPause: String, Codable {
	/// The running steps are finishing.
	case pausing
	/// The tree is paused.
	case paused
	/// A full disk paused the tree, and the disk is still full.
	case pausedDisk = "paused_disk"
}

/// The pause action a thread offers.
public enum PauseAction: String, Codable {
	/// The `pause` thread action.
	case pause
	/// The `resume` thread action.
	case resume
	/// The `resume` thread action, although the disk is still full.
	case resumeAnyway = "resume_anyway"
}

/// One row of the thread list.
public struct ThreadSummary: Codable {
	/// The thread id.
	public let id: String
	/// The id of the project the thread belongs to.
	public let project_id: String
	/// The thread title.
	public let title: String
	/// The run state of the thread.
	public let status: ThreadStatus
	/// The lifecycle stage, when the thread has one.
	public let stage: String?
	/// The backlog task the thread works on, when it has one.
	public let backlog_task: String?
	/// The session's model as `provider:model`, when it has one.
	public let model: String?
	/// The session's thinking level, when it has one.
	public let thinking_level: String?
	/// Whether the thread waits for the user.
	public let needs_you: Bool
	/// Whether the row shows the grey running mark: threads under it run, the thread itself does not.
	public let rolled_up_running: Bool?
	/// The CI or sleep mark of the row. Left out when the row shows none.
	public let quiet_mark: QuietMark?
	/// The id of the task's lead, when this thread is a worker or helper of a task.
	public let task_lead: String?
	/// The pills of the task, when this thread is a task's lead: the lead first, in the desktop's order.
	public let task_threads: [TaskThread]?
	/// The id of the workflow thread, when this thread is a subtask lead of an epic workflow or a worker or helper of one.
	public let workflow_thread: String?
	/// True when this thread is a subtask lead of an epic workflow, or a worker or helper of one,
	/// and the workflow thread is not on the phone because it is archived. Never set with `workflow_thread`.
	public let workflow_archived: Bool?
	/// The pills of a workflow thread: its own pill first, then its subtask leads.
	public let workflow_threads: [TaskThread]?
	/// The progress text of an epic workflow thread, as the desktop sidebar shows it.
	public let workflow_progress: String?
	/// The merge status line of a task's lead, "Approved for merge - <what>", as the desktop sidebar shows it. Needs protocol version 14.
	public let merge_status: String?
	/// The disk space of the thread's task, as the desktop shows it, for example "38 GB". Set only
	/// for a task that takes a lot of space. Optional in every protocol version.
	public let disk_size: String?
	/// The thread's pause. Left out when there is none.
	public let pause: ThreadPause?
	/// The pause action the desktop's thread menu offers. Left out when there is none.
	public let pause_action: PauseAction?

	public init(id: String, project_id: String, title: String, status: ThreadStatus, stage: String?, backlog_task: String?, model: String?, thinking_level: String?, needs_you: Bool, rolled_up_running: Bool?, quiet_mark: QuietMark?, task_lead: String?, task_threads: [TaskThread]?, workflow_thread: String?, workflow_archived: Bool?, workflow_threads: [TaskThread]?, workflow_progress: String?, merge_status: String?, disk_size: String?, pause: ThreadPause?, pause_action: PauseAction?) {
		self.id = id
		self.project_id = project_id
		self.title = title
		self.status = status
		self.stage = stage
		self.backlog_task = backlog_task
		self.model = model
		self.thinking_level = thinking_level
		self.needs_you = needs_you
		self.rolled_up_running = rolled_up_running
		self.quiet_mark = quiet_mark
		self.task_lead = task_lead
		self.task_threads = task_threads
		self.workflow_thread = workflow_thread
		self.workflow_archived = workflow_archived
		self.workflow_threads = workflow_threads
		self.workflow_progress = workflow_progress
		self.merge_status = merge_status
		self.disk_size = disk_size
		self.pause = pause
		self.pause_action = pause_action
	}
}

/// Who wrote a transcript entry.
public enum EntryKind: String, Codable {
	/// An entry the user wrote.
	case user
	/// An entry the assistant wrote.
	case assistant
	/// An entry of a tool call.
	case tool
	/// A question record: a card the user was asked, open or closed.
	case question
	/// A decision a lead made itself. Needs protocol version 13.
	case decision
}

/// The tool call of a transcript entry of kind `tool`.
public struct ToolCall: Codable {
	/// The name of the tool.
	public let name: String
	/// Whether the call failed.
	public let failed: Bool
	/// The raw error of a failed setup step, when the desktop has it.
	public let error: String?

	public init(name: String, failed: Bool, error: String?) {
		self.name = name
		self.failed = failed
		self.error = error
	}
}

/// One numbered entry of a thread transcript.
public struct TranscriptEntry: Codable {
	/// The position of the entry in the transcript.
	public let index: UInt32
	/// Who wrote the entry.
	public let kind: EntryKind
	/// The text of the entry.
	public let text: String
	/// Whether the entry is still being written.
	public let streaming: Bool
	/// The question record, for an entry of kind `question`.
	public let question: QuestionEntry?
	/// The names of the image attachments of a user entry.
	public let images: [String]?
	/// The tool call, for an entry of kind `tool`.
	public let tool: ToolCall?
	/// How long the turn that starts here worked, in milliseconds.
	public let worked_ms: UInt32?
	/// The decision, for an entry of kind `decision`. Needs protocol version 13.
	public let decision: DecisionEntry?
	/// The sender's id of a user entry. Needs protocol version 16.
	public let message_id: String?

	public init(index: UInt32, kind: EntryKind, text: String, streaming: Bool, question: QuestionEntry?, images: [String]?, tool: ToolCall?, worked_ms: UInt32?, decision: DecisionEntry?, message_id: String?) {
		self.index = index
		self.kind = kind
		self.text = text
		self.streaming = streaming
		self.question = question
		self.images = images
		self.tool = tool
		self.worked_ms = worked_ms
		self.decision = decision
		self.message_id = message_id
	}
}

/// A run of transcript entries; `entries[i].index == start + i`.
public struct TranscriptPage: Codable {
	/// The id of the thread the page belongs to.
	public let thread: String
	/// The index of the first entry of the page.
	public let start: UInt32
	/// The entries of the page.
	public let entries: [TranscriptEntry]

	public init(thread: String, start: UInt32, entries: [TranscriptEntry]) {
		self.thread = thread
		self.start = start
		self.entries = entries
	}
}

/// How a thread's intent was found.
public enum IntentKind: String, Codable {
	/// The understanding the user confirmed.
	case understanding
	/// The first message of a task whose understanding is not confirmed yet.
	case unconfirmed
	/// The first message of a thread outside a task.
	case message
	/// There is no message yet.
	case empty
}

/// What a thread is trying to achieve.
public struct ThreadIntent: Codable {
	/// How the intent was found.
	public let kind: IntentKind
	/// The markdown text; empty for `empty`.
	public let text: String?

	public init(kind: IntentKind, text: String?) {
		self.kind = kind
		self.text = text
	}
}

/// The board of a workflow thread.
public struct WorkflowBoard: Codable {
	/// The parent task's id.
	public let parent_task: String
	/// The number of subtasks.
	public let total: UInt32
	/// The number of merged subtasks.
	public let merged: UInt32
	/// The number of subtasks that need the user.
	public let needs_you: UInt32
	/// The number of running subtasks that do not need the user.
	public let running: UInt32
	/// The number of failed subtasks.
	public let failed: UInt32
	/// Subtasks with a running lead, whether they need the user or not.
	public let slots: UInt32
	/// The most leads that run at once.
	public let concurrency: UInt32
	/// Failed subtasks, then subtasks that need the user.
	public let attention: [BoardAttention]?
	/// The steps, in order.
	public let steps: [BoardStep]
	/// The designs that wait for approval.
	public let approvals: [BoardApproval]?

	public init(parent_task: String, total: UInt32, merged: UInt32, needs_you: UInt32, running: UInt32, failed: UInt32, slots: UInt32, concurrency: UInt32, attention: [BoardAttention]?, steps: [BoardStep], approvals: [BoardApproval]?) {
		self.parent_task = parent_task
		self.total = total
		self.merged = merged
		self.needs_you = needs_you
		self.running = running
		self.failed = failed
		self.slots = slots
		self.concurrency = concurrency
		self.attention = attention
		self.steps = steps
		self.approvals = approvals
	}
}

/// A numbered change that applies to the push numbered `base`.
public struct StateChange: Codable {
	/// The sequence number of this change.
	public let seq: UInt32
	/// The sequence number of the state this change applies to.
	public let base: UInt32
	/// The new project list, when it changed.
	public let projects: [Project]?
	/// The threads that were added or changed.
	public let threads: [ThreadSummary]?
	/// The ids of the threads that were removed.
	public let removed_threads: [String]?
	/// The new thread order, when it changed.
	public let thread_order: [String]?
	/// A new transcript page, when one is needed.
	public let transcript: TranscriptPage?
	/// The new card list of the subscribed thread, when it changed; empty once the card closed.
	public let cards: [Card]?
	/// The new MCP waits of the subscribed thread, when they changed; empty once none is left.
	/// Needs protocol version 17.
	public let mcp_waits: [McpWait]?
	/// The new queue of the subscribed thread, when it changed; empty once it is empty.
	public let queue: [QueuedMessage]?
	/// The new lanes of the merge queue, when they changed; empty once there are none. Needs protocol version 14.
	public let merge_queue: [MergeLane]?
	/// The new limit lines, when they changed; empty once none shows.
	public let limits: [LimitLine]?
	/// The new intent of the subscribed thread, when it changed.
	public let intent: ThreadIntent?
	/// The new board of the subscribed workflow thread, when it changed.
	public let workflow: WorkflowBoard?

	public init(seq: UInt32, base: UInt32, projects: [Project]?, threads: [ThreadSummary]?, removed_threads: [String]?, thread_order: [String]?, transcript: TranscriptPage?, cards: [Card]?, mcp_waits: [McpWait]?, queue: [QueuedMessage]?, merge_queue: [MergeLane]?, limits: [LimitLine]?, intent: ThreadIntent?, workflow: WorkflowBoard?) {
		self.seq = seq
		self.base = base
		self.projects = projects
		self.threads = threads
		self.removed_threads = removed_threads
		self.thread_order = thread_order
		self.transcript = transcript
		self.cards = cards
		self.mcp_waits = mcp_waits
		self.queue = queue
		self.merge_queue = merge_queue
		self.limits = limits
		self.intent = intent
		self.workflow = workflow
	}
}

/// The full projection, sent for every `subscribe`.
public struct StateSnapshot: Codable {
	/// The sequence number of this snapshot.
	public let seq: UInt32
	/// All projects.
	public let projects: [Project]
	/// All threads.
	public let threads: [ThreadSummary]
	/// The transcript page of the subscribed thread, when there is one.
	public let transcript: TranscriptPage?
	/// The open card of the subscribed thread, if any.
	public let cards: [Card]?
	/// The MCP servers the subscribed thread's run waits for. Needs protocol version 17.
	public let mcp_waits: [McpWait]?
	/// The queued messages of the subscribed thread, in queue order.
	public let queue: [QueuedMessage]?
	/// The lanes of the merge queue. Needs protocol version 14.
	public let merge_queue: [MergeLane]?
	/// The provider limit lines to show, if any.
	public let limits: [LimitLine]?
	/// The intent of the subscribed thread, when there is one.
	public let intent: ThreadIntent?
	/// The board of the subscribed workflow thread, when it is one.
	public let workflow: WorkflowBoard?

	public init(seq: UInt32, projects: [Project], threads: [ThreadSummary], transcript: TranscriptPage?, cards: [Card]?, mcp_waits: [McpWait]?, queue: [QueuedMessage]?, merge_queue: [MergeLane]?, limits: [LimitLine]?, intent: ThreadIntent?, workflow: WorkflowBoard?) {
		self.seq = seq
		self.projects = projects
		self.threads = threads
		self.transcript = transcript
		self.cards = cards
		self.mcp_waits = mcp_waits
		self.queue = queue
		self.merge_queue = merge_queue
		self.limits = limits
		self.intent = intent
		self.workflow = workflow
	}
}

/// What a pick sets a thread's decision type to. Needs protocol version 13.
public enum DecisionPick: String, Codable {
	/// The user decides.
	case ask
	/// The lead decides.
	case lead
	/// Remove the thread's pin and follow the project default.
	case `default`
}


/// Generated type representing the anonymous struct variant `Accepted` of the `HelloReply` Rust enum
public struct HelloReplyAcceptedInner: Codable {
	/// The protocol version both sides will use.
	public let version: UInt16

	public init(version: UInt16) {
		self.version = version
	}
}

/// Generated type representing the anonymous struct variant `Incompatible` of the `HelloReply` Rust enum
public struct HelloReplyIncompatibleInner: Codable {
	/// The versions the desktop supports.
	public let versions: VersionRange

	public init(versions: VersionRange) {
		self.versions = versions
	}
}
/// The payload of the desktop's handshake reply.
public enum HelloReply: Codable {
	/// The desktop accepted the phone.
	case accepted(HelloReplyAcceptedInner)
	/// The two sides share no protocol version.
	case incompatible(HelloReplyIncompatibleInner)
	/// The desktop refused the phone.
	case refused

	enum CodingKeys: String, CodingKey, Codable {
		case accepted,
			incompatible,
			refused
	}

	private enum ContainerCodingKeys: String, CodingKey {
		case type, content
	}

	public init(from decoder: Decoder) throws {
		let container = try decoder.container(keyedBy: ContainerCodingKeys.self)
		if let type = try? container.decode(CodingKeys.self, forKey: .type) {
			switch type {
			case .accepted:
				if let content = try? container.decode(HelloReplyAcceptedInner.self, forKey: .content) {
					self = .accepted(content)
					return
				}
			case .incompatible:
				if let content = try? container.decode(HelloReplyIncompatibleInner.self, forKey: .content) {
					self = .incompatible(content)
					return
				}
			case .refused:
				self = .refused
				return
			}
		}
		throw DecodingError.typeMismatch(HelloReply.self, DecodingError.Context(codingPath: decoder.codingPath, debugDescription: "Wrong type for HelloReply"))
	}

	public func encode(to encoder: Encoder) throws {
		var container = encoder.container(keyedBy: ContainerCodingKeys.self)
		switch self {
		case .accepted(let content):
			try container.encode(CodingKeys.accepted, forKey: .type)
			try container.encode(content, forKey: .content)
		case .incompatible(let content):
			try container.encode(CodingKeys.incompatible, forKey: .type)
			try container.encode(content, forKey: .content)
		case .refused:
			try container.encode(CodingKeys.refused, forKey: .type)
		}
	}
}


/// Generated type representing the anonymous struct variant `FinishSignIn` of the `McpWaitAction` Rust enum
public struct McpWaitActionFinishSignInInner: Codable {
	/// The address, with the authorization code.
	public let redirect: RedirectUrl

	public init(redirect: RedirectUrl) {
		self.redirect = redirect
	}
}
/// What the phone does about a wait for an MCP server.
public enum McpWaitAction: Codable {
	/// Start a sign-in for the phone.
	case signIn
	/// Stop the running sign-in.
	case cancelSignIn
	/// Give the desktop the address the sign-in page redirected to.
	case finishSignIn(McpWaitActionFinishSignInInner)
	/// Connect to the server again.
	case checkAgain
	/// Let the run continue without the server.
	case skip

	enum CodingKeys: String, CodingKey, Codable {
		case signIn = "sign_in",
			cancelSignIn = "cancel_sign_in",
			finishSignIn = "finish_sign_in",
			checkAgain = "check_again",
			skip
	}

	private enum ContainerCodingKeys: String, CodingKey {
		case type, content
	}

	public init(from decoder: Decoder) throws {
		let container = try decoder.container(keyedBy: ContainerCodingKeys.self)
		if let type = try? container.decode(CodingKeys.self, forKey: .type) {
			switch type {
			case .signIn:
				self = .signIn
				return
			case .cancelSignIn:
				self = .cancelSignIn
				return
			case .finishSignIn:
				if let content = try? container.decode(McpWaitActionFinishSignInInner.self, forKey: .content) {
					self = .finishSignIn(content)
					return
				}
			case .checkAgain:
				self = .checkAgain
				return
			case .skip:
				self = .skip
				return
			}
		}
		throw DecodingError.typeMismatch(McpWaitAction.self, DecodingError.Context(codingPath: decoder.codingPath, debugDescription: "Wrong type for McpWaitAction"))
	}

	public func encode(to encoder: Encoder) throws {
		var container = encoder.container(keyedBy: ContainerCodingKeys.self)
		switch self {
		case .signIn:
			try container.encode(CodingKeys.signIn, forKey: .type)
		case .cancelSignIn:
			try container.encode(CodingKeys.cancelSignIn, forKey: .type)
		case .finishSignIn(let content):
			try container.encode(CodingKeys.finishSignIn, forKey: .type)
			try container.encode(content, forKey: .content)
		case .checkAgain:
			try container.encode(CodingKeys.checkAgain, forKey: .type)
		case .skip:
			try container.encode(CodingKeys.skip, forKey: .type)
		}
	}
}


/// Generated type representing the anonymous struct variant `Presence` of the `Message` Rust enum
public struct MessagePresenceInner: Codable {
	/// Whether the sender is online.
	public let online: Bool

	public init(online: Bool) {
		self.online = online
	}
}

/// Generated type representing the anonymous struct variant `Subscribe` of the `Message` Rust enum
public struct MessageSubscribeInner: Codable {
	/// The thread to follow, or none to follow no thread.
	public let thread: String?

	public init(thread: String?) {
		self.thread = thread
	}
}

/// Generated type representing the anonymous struct variant `PageRequest` of the `Message` Rust enum
public struct MessagePageRequestInner: Codable {
	/// The thread whose transcript is requested.
	public let thread: String
	/// The index the requested page must end before.
	public let before: UInt32

	public init(thread: String, before: UInt32) {
		self.thread = thread
		self.before = before
	}
}

/// Generated type representing the anonymous struct variant `SectionRequest` of the `Message` Rust enum
public struct MessageSectionRequestInner: Codable {
	/// The thread of the record.
	public let thread: String
	/// The request id of the record.
	public let question: String
	/// The index of the section.
	public let section: UInt32
	/// The UTF-8 byte offset to start at.
	public let offset: UInt32

	public init(thread: String, question: String, section: UInt32, offset: UInt32) {
		self.thread = thread
		self.question = question
		self.section = section
		self.offset = offset
	}
}

/// Generated type representing the anonymous struct variant `Command` of the `Message` Rust enum
public struct MessageCommandInner: Codable {
	/// The id that ties the result to the command.
	public let id: String
	/// The thread the command is for.
	public let thread: String
	/// What to do with the thread.
	public let action: ThreadAction

	public init(id: String, thread: String, action: ThreadAction) {
		self.id = id
		self.thread = thread
		self.action = action
	}
}

/// Generated type representing the anonymous struct variant `CommandResult` of the `Message` Rust enum
public struct MessageCommandResultInner: Codable {
	/// The id of the command.
	public let id: String
	/// Whether the command worked.
	public let ok: Bool
	/// Why the command failed.
	public let error: String?
	/// The thread a start created.
	public let thread: String?
	/// The run a `run_script` started.
	public let run: String?

	public init(id: String, ok: Bool, error: String?, thread: String?, run: String?) {
		self.id = id
		self.ok = ok
		self.error = error
		self.thread = thread
		self.run = run
	}
}

/// Generated type representing the anonymous struct variant `StartThread` of the `Message` Rust enum
public struct MessageStartThreadInner: Codable {
	/// The id that ties the result to the start.
	public let id: String
	/// The project id.
	public let project: String
	/// Where the thread runs.
	public let environment: StartEnvironment
	/// The process the thread runs.
	public let kind: StartKind
	/// The first message.
	public let text: String
	/// The picked model. Needs protocol version 6.
	public let model: ModelRef?
	/// The picked thinking level. Needs protocol version 6.
	public let thinking_level: String?
	/// The ids of the uploads to attach. Needs protocol version 6.
	public let attachments: [String]?

	public init(id: String, project: String, environment: StartEnvironment, kind: StartKind, text: String, model: ModelRef?, thinking_level: String?, attachments: [String]?) {
		self.id = id
		self.project = project
		self.environment = environment
		self.kind = kind
		self.text = text
		self.model = model
		self.thinking_level = thinking_level
		self.attachments = attachments
	}
}

/// Generated type representing the anonymous struct variant `NewThreadOptionsRequest` of the `Message` Rust enum
public struct MessageNewThreadOptionsRequestInner: Codable {
	/// The project id.
	public let project: String

	public init(project: String) {
		self.project = project
	}
}

/// Generated type representing the anonymous struct variant `NewThreadOptions` of the `Message` Rust enum
public struct MessageNewThreadOptionsInner: Codable {
	/// The project id.
	public let project: String
	/// The models the New thread picker offers.
	public let models: [ModelChoice]?
	/// The model a start without a pick uses.
	public let default_model: ModelRef?
	/// The thinking levels the picker offers.
	public let thinking_levels: [String]?
	/// The thinking level a start without a pick uses.
	public let default_thinking_level: String?

	public init(project: String, models: [ModelChoice]?, default_model: ModelRef?, thinking_levels: [String]?, default_thinking_level: String?) {
		self.project = project
		self.models = models
		self.default_model = default_model
		self.thinking_levels = thinking_levels
		self.default_thinking_level = default_thinking_level
	}
}

/// Generated type representing the anonymous struct variant `ThreadModelOptionsRequest` of the `Message` Rust enum
public struct MessageThreadModelOptionsRequestInner: Codable {
	/// The thread id.
	public let thread: String

	public init(thread: String) {
		self.thread = thread
	}
}

/// Generated type representing the anonymous struct variant `ThreadModelOptions` of the `Message` Rust enum
public struct MessageThreadModelOptionsInner: Codable {
	/// The thread id.
	public let thread: String
	/// The models the picker offers, in order.
	public let models: [ModelChoice]?
	/// The thinking levels the picker offers, in order.
	public let thinking_levels: [String]?

	public init(thread: String, models: [ModelChoice]?, thinking_levels: [String]?) {
		self.thread = thread
		self.models = models
		self.thinking_levels = thinking_levels
	}
}

/// Generated type representing the anonymous struct variant `BacklogProjects` of the `Message` Rust enum
public struct MessageBacklogProjectsInner: Codable {
	/// The projects, in order.
	public let projects: [BacklogProject]?

	public init(projects: [BacklogProject]?) {
		self.projects = projects
	}
}

/// Generated type representing the anonymous struct variant `BacklogWatch` of the `Message` Rust enum
public struct MessageBacklogWatchInner: Codable {
	/// The project id, or none to stop.
	public let project: String?

	public init(project: String?) {
		self.project = project
	}
}

/// Generated type representing the anonymous struct variant `BacklogTaskRequest` of the `Message` Rust enum
public struct MessageBacklogTaskRequestInner: Codable {
	/// The project id.
	public let project: String
	/// The task id.
	public let task: String

	public init(project: String, task: String) {
		self.project = project
		self.task = task
	}
}

/// Generated type representing the anonymous struct variant `NewProjectOptions` of the `Message` Rust enum
public struct MessageNewProjectOptionsInner: Codable {
	/// The folders, default first.
	public let folders: [BaseFolder]?

	public init(folders: [BaseFolder]?) {
		self.folders = folders
	}
}

/// Generated type representing the anonymous struct variant `CreateProject` of the `Message` Rust enum
public struct MessageCreateProjectInner: Codable {
	/// The id that ties the result to the command.
	public let id: String
	/// The base folder.
	public let base_folder: String
	/// The folder name.
	public let name: String
	/// What the user wants to build: the first message of the bootstrap thread.
	public let text: String

	public init(id: String, base_folder: String, name: String, text: String) {
		self.id = id
		self.base_folder = base_folder
		self.name = name
		self.text = text
	}
}

/// Generated type representing the anonymous struct variant `ResumeMergeLane` of the `Message` Rust enum
public struct MessageResumeMergeLaneInner: Codable {
	/// The id that ties the result to the command.
	public let id: String
	/// The lane id, `<repository>:<base>`.
	public let lane: String

	public init(id: String, lane: String) {
		self.id = id
		self.lane = lane
	}
}

/// Generated type representing the anonymous struct variant `ArchiveList` of the `Message` Rust enum
public struct MessageArchiveListInner: Codable {
	/// The tasks; the desktop sends the newest 100 at most.
	public let tasks: [ArchivedTask]?

	public init(tasks: [ArchivedTask]?) {
		self.tasks = tasks
	}
}

/// Generated type representing the anonymous struct variant `ThreadDecisionsRequest` of the `Message` Rust enum
public struct MessageThreadDecisionsRequestInner: Codable {
	/// The thread id.
	public let thread: String

	public init(thread: String) {
		self.thread = thread
	}
}

/// Generated type representing the anonymous struct variant `ThreadDecisions` of the `Message` Rust enum
public struct MessageThreadDecisionsInner: Codable {
	/// The thread id.
	public let thread: String
	/// The rows, in the order of the decision types.
	public let rows: [DecisionRow]?

	public init(thread: String, rows: [DecisionRow]?) {
		self.thread = thread
		self.rows = rows
	}
}

/// Generated type representing the anonymous struct variant `ProjectDecisionsRequest` of the `Message` Rust enum
public struct MessageProjectDecisionsRequestInner: Codable {
	/// The project id.
	public let project: String

	public init(project: String) {
		self.project = project
	}
}

/// Generated type representing the anonymous struct variant `ProjectDecisions` of the `Message` Rust enum
public struct MessageProjectDecisionsInner: Codable {
	/// The project id.
	public let project: String
	/// The rows, in the order of the decision types.
	public let rows: [DecisionRow]?

	public init(project: String, rows: [DecisionRow]?) {
		self.project = project
		self.rows = rows
	}
}

/// Generated type representing the anonymous struct variant `ProjectCommand` of the `Message` Rust enum
public struct MessageProjectCommandInner: Codable {
	/// The id that ties the result to the command.
	public let id: String
	/// The project the command is for.
	public let project: String
	/// What to do.
	public let action: ProjectAction

	public init(id: String, project: String, action: ProjectAction) {
		self.id = id
		self.project = project
		self.action = action
	}
}

/// Generated type representing the anonymous struct variant `ScriptsRequest` of the `Message` Rust enum
public struct MessageScriptsRequestInner: Codable {
	/// The project id.
	public let project: String

	public init(project: String) {
		self.project = project
	}
}

/// Generated type representing the anonymous struct variant `WatchRun` of the `Message` Rust enum
public struct MessageWatchRunInner: Codable {
	/// The run to follow, or none to follow no run.
	public let run: String?

	public init(run: String?) {
		self.run = run
	}
}

/// Generated type representing the anonymous struct variant `RunMissing` of the `Message` Rust enum
public struct MessageRunMissingInner: Codable {
	/// The run id.
	public let run: String

	public init(run: String) {
		self.run = run
	}
}

/// Generated type representing the anonymous struct variant `PushRegistration` of the `Message` Rust enum
public struct MessagePushRegistrationInner: Codable {
	/// The push token of the phone.
	public let token: String

	public init(token: String) {
		self.token = token
	}
}

/// Generated type representing the anonymous struct variant `ImageRequest` of the `Message` Rust enum
public struct MessageImageRequestInner: Codable {
	/// The thread of the image.
	public let thread: String
	/// The image to read.
	public let image: ImageSource
	/// The byte offset to start at.
	public let offset: UInt32
	/// The attempt of the request; the answer echoes it.
	public let attempt: UInt32
	/// Asks for the pages of an image over `MAX_IMAGE_BYTES`. Needs protocol version 18.
	public let large: Bool?

	public init(thread: String, image: ImageSource, offset: UInt32, attempt: UInt32, large: Bool?) {
		self.thread = thread
		self.image = image
		self.offset = offset
		self.attempt = attempt
		self.large = large
	}
}

/// Generated type representing the anonymous struct variant `ImageMissing` of the `Message` Rust enum
public struct MessageImageMissingInner: Codable {
	/// The thread of the image.
	public let thread: String
	/// The image that cannot be read.
	public let image: ImageSource
	/// The offset of the request this answers.
	public let offset: UInt32
	/// The attempt of the request; the answer echoes it.
	public let attempt: UInt32

	public init(thread: String, image: ImageSource, offset: UInt32, attempt: UInt32) {
		self.thread = thread
		self.image = image
		self.offset = offset
		self.attempt = attempt
	}
}

/// Generated type representing the anonymous struct variant `UploadStart` of the `Message` Rust enum
public struct MessageUploadStartInner: Codable {
	/// The id of the upload.
	public let upload: String
	/// The id of the command the attachment belongs to.
	public let command: String
	/// The thread the attachment is for; none for the attachments of a `start_thread`, whose id is the command.
	public let thread: String?
	/// The kind of the attachment.
	public let kind: UploadKind
	/// The name of the attachment.
	public let name: String
	/// The size of the attachment in bytes.
	public let size: UInt32

	public init(upload: String, command: String, thread: String?, kind: UploadKind, name: String, size: UInt32) {
		self.upload = upload
		self.command = command
		self.thread = thread
		self.kind = kind
		self.name = name
		self.size = size
	}
}

/// Generated type representing the anonymous struct variant `UploadChunk` of the `Message` Rust enum
public struct MessageUploadChunkInner: Codable {
	/// The id of the upload.
	public let upload: String
	/// The byte offset of the chunk.
	public let offset: UInt32
	/// The bytes of the chunk, as standard base64 with padding.
	public let data: String

	public init(upload: String, offset: UInt32, data: String) {
		self.upload = upload
		self.offset = offset
		self.data = data
	}
}

/// Generated type representing the anonymous struct variant `UploadAck` of the `Message` Rust enum
public struct MessageUploadAckInner: Codable {
	/// The id of the upload.
	public let upload: String
	/// The bytes received so far.
	public let received: UInt32

	public init(upload: String, received: UInt32) {
		self.upload = upload
		self.received = received
	}
}

/// Generated type representing the anonymous struct variant `UploadResult` of the `Message` Rust enum
public struct MessageUploadResultInner: Codable {
	/// The id of the upload.
	public let upload: String
	/// Whether the upload was accepted.
	public let ok: Bool
	/// Why the upload was refused.
	public let error: String?

	public init(upload: String, ok: Bool, error: String?) {
		self.upload = upload
		self.ok = ok
		self.error = error
	}
}
/// A message sent through an open session.
public enum Message: Codable {
	/// Tells whether the sender is online.
	case presence(MessagePresenceInner)
	/// Chooses the thread whose transcript the phone follows.
	case subscribe(MessageSubscribeInner)
	/// The full state of the desktop.
	case stateSnapshot(StateSnapshot)
	/// A change to the state of the desktop.
	case stateChange(StateChange)
	/// Asks for an earlier page of a transcript.
	case pageRequest(MessagePageRequestInner)
	/// A page of a transcript.
	case transcriptPage(TranscriptPage)
	/// Asks for a page of one section of a question record.
	case sectionRequest(MessageSectionRequestInner)
	/// A page of a section of a question record.
	case sectionPage(SectionPage)
	/// A command the phone sends for a thread.
	case command(MessageCommandInner)
	/// The desktop's answer to a command.
	case commandResult(MessageCommandResultInner)
	/// Starts a new thread. Needs protocol version 4.
	case startThread(MessageStartThreadInner)
	/// Asks for a project's New thread options. Needs protocol version 6.
	case newThreadOptionsRequest(MessageNewThreadOptionsRequestInner)
	/// A project's New thread options. Needs protocol version 6.
	case newThreadOptions(MessageNewThreadOptionsInner)
	/// Asks for the model options of a thread. Needs protocol version 7.
	case threadModelOptionsRequest(MessageThreadModelOptionsRequestInner)
	/// The models and thinking levels the desktop composer picker offers for a thread. Needs protocol version 7.
	case threadModelOptions(MessageThreadModelOptionsInner)
	/// Asks for the projects that have a backlog. Needs protocol version 10.
	case backlogProjectsRequest
	/// The projects that have a backlog, in the desktop Backlog picker's order. Needs protocol version 10.
	case backlogProjects(MessageBacklogProjectsInner)
	/// Watches one project's backlog; no project stops the watch. Needs protocol version 10.
	case backlogWatch(MessageBacklogWatchInner)
	/// One page of the watched project's task list. Needs protocol version 10.
	case backlogList(BacklogList)
	/// Asks for the text of one task. Needs protocol version 10.
	case backlogTaskRequest(MessageBacklogTaskRequestInner)
	/// The text of one task, or why the desktop cannot read it. Needs protocol version 10.
	case backlogTaskDetail(BacklogTaskDetail)
	/// Asks for the New project form's suggested base folders. Needs protocol version 11.
	case newProjectOptionsRequest
	/// The suggested base folders; the first is the default. Needs protocol version 11.
	case newProjectOptions(MessageNewProjectOptionsInner)
	/// Creates a project like the desktop New project form; answered by `command_result`. Needs protocol version 11.
	case createProject(MessageCreateProjectInner)
	/// Resumes a paused merge queue lane, like the desktop's Resume; answered by `command_result`. Needs protocol version 14.
	case resumeMergeLane(MessageResumeMergeLaneInner)
	/// Asks for the archived tasks and threads. Needs protocol version 20.
	case archiveRequest
	/// The archived tasks and threads the user started, newest first. Needs protocol version 20.
	case archiveList(MessageArchiveListInner)
	/// Asks for a thread's decision settings. Needs protocol version 13.
	case threadDecisionsRequest(MessageThreadDecisionsRequestInner)
	/// A thread's decision settings, one row per decision type. Needs protocol version 13.
	case threadDecisions(MessageThreadDecisionsInner)
	/// Asks for a project's decision defaults. Needs protocol version 13.
	case projectDecisionsRequest(MessageProjectDecisionsRequestInner)
	/// A project's decision defaults, one row per decision type. Needs protocol version 13.
	case projectDecisions(MessageProjectDecisionsInner)
	/// A header action for a project. Needs protocol version 5.
	case projectCommand(MessageProjectCommandInner)
	/// Asks for a project's scripts. Needs protocol version 5.
	case scriptsRequest(MessageScriptsRequestInner)
	/// A project's scripts.
	case scripts(ScriptList)
	/// Chooses the one run whose output the phone follows, or none.
	case watchRun(MessageWatchRunInner)
	/// The header of a watched run and its new output.
	case runOutput(RunOutput)
	/// Says that a watched run does not exist.
	case runMissing(MessageRunMissingInner)
	/// Registers the phone for push notifications.
	case pushRegistration(MessagePushRegistrationInner)
	/// Asks for a page of an image. Needs protocol version 2.
	case imageRequest(MessageImageRequestInner)
	/// A page of an image.
	case imagePage(ImagePage)
	/// Says that an image cannot be read.
	case imageMissing(MessageImageMissingInner)
	/// Starts the upload of one attachment. Needs protocol version 3.
	case uploadStart(MessageUploadStartInner)
	/// A chunk of an upload.
	case uploadChunk(MessageUploadChunkInner)
	/// Tells the phone how many bytes of an upload the desktop has.
	case uploadAck(MessageUploadAckInner)
	/// The desktop's answer to a finished or refused upload.
	case uploadResult(MessageUploadResultInner)

	enum CodingKeys: String, CodingKey, Codable {
		case presence,
			subscribe,
			stateSnapshot = "state_snapshot",
			stateChange = "state_change",
			pageRequest = "page_request",
			transcriptPage = "transcript_page",
			sectionRequest = "section_request",
			sectionPage = "section_page",
			command,
			commandResult = "command_result",
			startThread = "start_thread",
			newThreadOptionsRequest = "new_thread_options_request",
			newThreadOptions = "new_thread_options",
			threadModelOptionsRequest = "thread_model_options_request",
			threadModelOptions = "thread_model_options",
			backlogProjectsRequest = "backlog_projects_request",
			backlogProjects = "backlog_projects",
			backlogWatch = "backlog_watch",
			backlogList = "backlog_list",
			backlogTaskRequest = "backlog_task_request",
			backlogTaskDetail = "backlog_task_detail",
			newProjectOptionsRequest = "new_project_options_request",
			newProjectOptions = "new_project_options",
			createProject = "create_project",
			resumeMergeLane = "resume_merge_lane",
			archiveRequest = "archive_request",
			archiveList = "archive_list",
			threadDecisionsRequest = "thread_decisions_request",
			threadDecisions = "thread_decisions",
			projectDecisionsRequest = "project_decisions_request",
			projectDecisions = "project_decisions",
			projectCommand = "project_command",
			scriptsRequest = "scripts_request",
			scripts,
			watchRun = "watch_run",
			runOutput = "run_output",
			runMissing = "run_missing",
			pushRegistration = "push_registration",
			imageRequest = "image_request",
			imagePage = "image_page",
			imageMissing = "image_missing",
			uploadStart = "upload_start",
			uploadChunk = "upload_chunk",
			uploadAck = "upload_ack",
			uploadResult = "upload_result"
	}

	private enum ContainerCodingKeys: String, CodingKey {
		case type, content
	}

	public init(from decoder: Decoder) throws {
		let container = try decoder.container(keyedBy: ContainerCodingKeys.self)
		if let type = try? container.decode(CodingKeys.self, forKey: .type) {
			switch type {
			case .presence:
				if let content = try? container.decode(MessagePresenceInner.self, forKey: .content) {
					self = .presence(content)
					return
				}
			case .subscribe:
				if let content = try? container.decode(MessageSubscribeInner.self, forKey: .content) {
					self = .subscribe(content)
					return
				}
			case .stateSnapshot:
				if let content = try? container.decode(StateSnapshot.self, forKey: .content) {
					self = .stateSnapshot(content)
					return
				}
			case .stateChange:
				if let content = try? container.decode(StateChange.self, forKey: .content) {
					self = .stateChange(content)
					return
				}
			case .pageRequest:
				if let content = try? container.decode(MessagePageRequestInner.self, forKey: .content) {
					self = .pageRequest(content)
					return
				}
			case .transcriptPage:
				if let content = try? container.decode(TranscriptPage.self, forKey: .content) {
					self = .transcriptPage(content)
					return
				}
			case .sectionRequest:
				if let content = try? container.decode(MessageSectionRequestInner.self, forKey: .content) {
					self = .sectionRequest(content)
					return
				}
			case .sectionPage:
				if let content = try? container.decode(SectionPage.self, forKey: .content) {
					self = .sectionPage(content)
					return
				}
			case .command:
				if let content = try? container.decode(MessageCommandInner.self, forKey: .content) {
					self = .command(content)
					return
				}
			case .commandResult:
				if let content = try? container.decode(MessageCommandResultInner.self, forKey: .content) {
					self = .commandResult(content)
					return
				}
			case .startThread:
				if let content = try? container.decode(MessageStartThreadInner.self, forKey: .content) {
					self = .startThread(content)
					return
				}
			case .newThreadOptionsRequest:
				if let content = try? container.decode(MessageNewThreadOptionsRequestInner.self, forKey: .content) {
					self = .newThreadOptionsRequest(content)
					return
				}
			case .newThreadOptions:
				if let content = try? container.decode(MessageNewThreadOptionsInner.self, forKey: .content) {
					self = .newThreadOptions(content)
					return
				}
			case .threadModelOptionsRequest:
				if let content = try? container.decode(MessageThreadModelOptionsRequestInner.self, forKey: .content) {
					self = .threadModelOptionsRequest(content)
					return
				}
			case .threadModelOptions:
				if let content = try? container.decode(MessageThreadModelOptionsInner.self, forKey: .content) {
					self = .threadModelOptions(content)
					return
				}
			case .backlogProjectsRequest:
				self = .backlogProjectsRequest
				return
			case .backlogProjects:
				if let content = try? container.decode(MessageBacklogProjectsInner.self, forKey: .content) {
					self = .backlogProjects(content)
					return
				}
			case .backlogWatch:
				if let content = try? container.decode(MessageBacklogWatchInner.self, forKey: .content) {
					self = .backlogWatch(content)
					return
				}
			case .backlogList:
				if let content = try? container.decode(BacklogList.self, forKey: .content) {
					self = .backlogList(content)
					return
				}
			case .backlogTaskRequest:
				if let content = try? container.decode(MessageBacklogTaskRequestInner.self, forKey: .content) {
					self = .backlogTaskRequest(content)
					return
				}
			case .backlogTaskDetail:
				if let content = try? container.decode(BacklogTaskDetail.self, forKey: .content) {
					self = .backlogTaskDetail(content)
					return
				}
			case .newProjectOptionsRequest:
				self = .newProjectOptionsRequest
				return
			case .newProjectOptions:
				if let content = try? container.decode(MessageNewProjectOptionsInner.self, forKey: .content) {
					self = .newProjectOptions(content)
					return
				}
			case .createProject:
				if let content = try? container.decode(MessageCreateProjectInner.self, forKey: .content) {
					self = .createProject(content)
					return
				}
			case .resumeMergeLane:
				if let content = try? container.decode(MessageResumeMergeLaneInner.self, forKey: .content) {
					self = .resumeMergeLane(content)
					return
				}
			case .archiveRequest:
				self = .archiveRequest
				return
			case .archiveList:
				if let content = try? container.decode(MessageArchiveListInner.self, forKey: .content) {
					self = .archiveList(content)
					return
				}
			case .threadDecisionsRequest:
				if let content = try? container.decode(MessageThreadDecisionsRequestInner.self, forKey: .content) {
					self = .threadDecisionsRequest(content)
					return
				}
			case .threadDecisions:
				if let content = try? container.decode(MessageThreadDecisionsInner.self, forKey: .content) {
					self = .threadDecisions(content)
					return
				}
			case .projectDecisionsRequest:
				if let content = try? container.decode(MessageProjectDecisionsRequestInner.self, forKey: .content) {
					self = .projectDecisionsRequest(content)
					return
				}
			case .projectDecisions:
				if let content = try? container.decode(MessageProjectDecisionsInner.self, forKey: .content) {
					self = .projectDecisions(content)
					return
				}
			case .projectCommand:
				if let content = try? container.decode(MessageProjectCommandInner.self, forKey: .content) {
					self = .projectCommand(content)
					return
				}
			case .scriptsRequest:
				if let content = try? container.decode(MessageScriptsRequestInner.self, forKey: .content) {
					self = .scriptsRequest(content)
					return
				}
			case .scripts:
				if let content = try? container.decode(ScriptList.self, forKey: .content) {
					self = .scripts(content)
					return
				}
			case .watchRun:
				if let content = try? container.decode(MessageWatchRunInner.self, forKey: .content) {
					self = .watchRun(content)
					return
				}
			case .runOutput:
				if let content = try? container.decode(RunOutput.self, forKey: .content) {
					self = .runOutput(content)
					return
				}
			case .runMissing:
				if let content = try? container.decode(MessageRunMissingInner.self, forKey: .content) {
					self = .runMissing(content)
					return
				}
			case .pushRegistration:
				if let content = try? container.decode(MessagePushRegistrationInner.self, forKey: .content) {
					self = .pushRegistration(content)
					return
				}
			case .imageRequest:
				if let content = try? container.decode(MessageImageRequestInner.self, forKey: .content) {
					self = .imageRequest(content)
					return
				}
			case .imagePage:
				if let content = try? container.decode(ImagePage.self, forKey: .content) {
					self = .imagePage(content)
					return
				}
			case .imageMissing:
				if let content = try? container.decode(MessageImageMissingInner.self, forKey: .content) {
					self = .imageMissing(content)
					return
				}
			case .uploadStart:
				if let content = try? container.decode(MessageUploadStartInner.self, forKey: .content) {
					self = .uploadStart(content)
					return
				}
			case .uploadChunk:
				if let content = try? container.decode(MessageUploadChunkInner.self, forKey: .content) {
					self = .uploadChunk(content)
					return
				}
			case .uploadAck:
				if let content = try? container.decode(MessageUploadAckInner.self, forKey: .content) {
					self = .uploadAck(content)
					return
				}
			case .uploadResult:
				if let content = try? container.decode(MessageUploadResultInner.self, forKey: .content) {
					self = .uploadResult(content)
					return
				}
			}
		}
		throw DecodingError.typeMismatch(Message.self, DecodingError.Context(codingPath: decoder.codingPath, debugDescription: "Wrong type for Message"))
	}

	public func encode(to encoder: Encoder) throws {
		var container = encoder.container(keyedBy: ContainerCodingKeys.self)
		switch self {
		case .presence(let content):
			try container.encode(CodingKeys.presence, forKey: .type)
			try container.encode(content, forKey: .content)
		case .subscribe(let content):
			try container.encode(CodingKeys.subscribe, forKey: .type)
			try container.encode(content, forKey: .content)
		case .stateSnapshot(let content):
			try container.encode(CodingKeys.stateSnapshot, forKey: .type)
			try container.encode(content, forKey: .content)
		case .stateChange(let content):
			try container.encode(CodingKeys.stateChange, forKey: .type)
			try container.encode(content, forKey: .content)
		case .pageRequest(let content):
			try container.encode(CodingKeys.pageRequest, forKey: .type)
			try container.encode(content, forKey: .content)
		case .transcriptPage(let content):
			try container.encode(CodingKeys.transcriptPage, forKey: .type)
			try container.encode(content, forKey: .content)
		case .sectionRequest(let content):
			try container.encode(CodingKeys.sectionRequest, forKey: .type)
			try container.encode(content, forKey: .content)
		case .sectionPage(let content):
			try container.encode(CodingKeys.sectionPage, forKey: .type)
			try container.encode(content, forKey: .content)
		case .command(let content):
			try container.encode(CodingKeys.command, forKey: .type)
			try container.encode(content, forKey: .content)
		case .commandResult(let content):
			try container.encode(CodingKeys.commandResult, forKey: .type)
			try container.encode(content, forKey: .content)
		case .startThread(let content):
			try container.encode(CodingKeys.startThread, forKey: .type)
			try container.encode(content, forKey: .content)
		case .newThreadOptionsRequest(let content):
			try container.encode(CodingKeys.newThreadOptionsRequest, forKey: .type)
			try container.encode(content, forKey: .content)
		case .newThreadOptions(let content):
			try container.encode(CodingKeys.newThreadOptions, forKey: .type)
			try container.encode(content, forKey: .content)
		case .threadModelOptionsRequest(let content):
			try container.encode(CodingKeys.threadModelOptionsRequest, forKey: .type)
			try container.encode(content, forKey: .content)
		case .threadModelOptions(let content):
			try container.encode(CodingKeys.threadModelOptions, forKey: .type)
			try container.encode(content, forKey: .content)
		case .backlogProjectsRequest:
			try container.encode(CodingKeys.backlogProjectsRequest, forKey: .type)
		case .backlogProjects(let content):
			try container.encode(CodingKeys.backlogProjects, forKey: .type)
			try container.encode(content, forKey: .content)
		case .backlogWatch(let content):
			try container.encode(CodingKeys.backlogWatch, forKey: .type)
			try container.encode(content, forKey: .content)
		case .backlogList(let content):
			try container.encode(CodingKeys.backlogList, forKey: .type)
			try container.encode(content, forKey: .content)
		case .backlogTaskRequest(let content):
			try container.encode(CodingKeys.backlogTaskRequest, forKey: .type)
			try container.encode(content, forKey: .content)
		case .backlogTaskDetail(let content):
			try container.encode(CodingKeys.backlogTaskDetail, forKey: .type)
			try container.encode(content, forKey: .content)
		case .newProjectOptionsRequest:
			try container.encode(CodingKeys.newProjectOptionsRequest, forKey: .type)
		case .newProjectOptions(let content):
			try container.encode(CodingKeys.newProjectOptions, forKey: .type)
			try container.encode(content, forKey: .content)
		case .createProject(let content):
			try container.encode(CodingKeys.createProject, forKey: .type)
			try container.encode(content, forKey: .content)
		case .resumeMergeLane(let content):
			try container.encode(CodingKeys.resumeMergeLane, forKey: .type)
			try container.encode(content, forKey: .content)
		case .archiveRequest:
			try container.encode(CodingKeys.archiveRequest, forKey: .type)
		case .archiveList(let content):
			try container.encode(CodingKeys.archiveList, forKey: .type)
			try container.encode(content, forKey: .content)
		case .threadDecisionsRequest(let content):
			try container.encode(CodingKeys.threadDecisionsRequest, forKey: .type)
			try container.encode(content, forKey: .content)
		case .threadDecisions(let content):
			try container.encode(CodingKeys.threadDecisions, forKey: .type)
			try container.encode(content, forKey: .content)
		case .projectDecisionsRequest(let content):
			try container.encode(CodingKeys.projectDecisionsRequest, forKey: .type)
			try container.encode(content, forKey: .content)
		case .projectDecisions(let content):
			try container.encode(CodingKeys.projectDecisions, forKey: .type)
			try container.encode(content, forKey: .content)
		case .projectCommand(let content):
			try container.encode(CodingKeys.projectCommand, forKey: .type)
			try container.encode(content, forKey: .content)
		case .scriptsRequest(let content):
			try container.encode(CodingKeys.scriptsRequest, forKey: .type)
			try container.encode(content, forKey: .content)
		case .scripts(let content):
			try container.encode(CodingKeys.scripts, forKey: .type)
			try container.encode(content, forKey: .content)
		case .watchRun(let content):
			try container.encode(CodingKeys.watchRun, forKey: .type)
			try container.encode(content, forKey: .content)
		case .runOutput(let content):
			try container.encode(CodingKeys.runOutput, forKey: .type)
			try container.encode(content, forKey: .content)
		case .runMissing(let content):
			try container.encode(CodingKeys.runMissing, forKey: .type)
			try container.encode(content, forKey: .content)
		case .pushRegistration(let content):
			try container.encode(CodingKeys.pushRegistration, forKey: .type)
			try container.encode(content, forKey: .content)
		case .imageRequest(let content):
			try container.encode(CodingKeys.imageRequest, forKey: .type)
			try container.encode(content, forKey: .content)
		case .imagePage(let content):
			try container.encode(CodingKeys.imagePage, forKey: .type)
			try container.encode(content, forKey: .content)
		case .imageMissing(let content):
			try container.encode(CodingKeys.imageMissing, forKey: .type)
			try container.encode(content, forKey: .content)
		case .uploadStart(let content):
			try container.encode(CodingKeys.uploadStart, forKey: .type)
			try container.encode(content, forKey: .content)
		case .uploadChunk(let content):
			try container.encode(CodingKeys.uploadChunk, forKey: .type)
			try container.encode(content, forKey: .content)
		case .uploadAck(let content):
			try container.encode(CodingKeys.uploadAck, forKey: .type)
			try container.encode(content, forKey: .content)
		case .uploadResult(let content):
			try container.encode(CodingKeys.uploadResult, forKey: .type)
			try container.encode(content, forKey: .content)
		}
	}
}


/// Generated type representing the anonymous struct variant `Rename` of the `ProjectAction` Rust enum
public struct ProjectActionRenameInner: Codable {
	/// The new name.
	public let name: String

	public init(name: String) {
		self.name = name
	}
}

/// Generated type representing the anonymous struct variant `RunScript` of the `ProjectAction` Rust enum
public struct ProjectActionRunScriptInner: Codable {
	/// The id of the script.
	public let script: String

	public init(script: String) {
		self.script = script
	}
}

/// Generated type representing the anonymous struct variant `StopRun` of the `ProjectAction` Rust enum
public struct ProjectActionStopRunInner: Codable {
	/// The id of the run.
	public let run: String

	public init(run: String) {
		self.run = run
	}
}

/// Generated type representing the anonymous struct variant `SetDecisionDefault` of the `ProjectAction` Rust enum
public struct ProjectActionSetDecisionDefaultInner: Codable {
	/// The decision type.
	public let decision_type: DecisionType
	/// The new default.
	public let value: DecisionValue

	public init(decision_type: DecisionType, value: DecisionValue) {
		self.decision_type = decision_type
		self.value = value
	}
}
/// What the phone asks a project header to do. Needs protocol version 5.
public enum ProjectAction: Codable {
	/// Rename the project.
	case rename(ProjectActionRenameInner)
	/// Hide the project's icon.
	case hideIcon
	/// Detect the project's icon again.
	case detectIcon
	/// Remove the project's worktree.
	case removeWorktree
	/// Remove the project.
	case remove
	/// Start a script of the project.
	case runScript(ProjectActionRunScriptInner)
	/// Stop a run of the project.
	case stopRun(ProjectActionStopRunInner)
	/// Set the project's default for one decision type. Needs protocol version 13.
	case setDecisionDefault(ProjectActionSetDecisionDefaultInner)

	enum CodingKeys: String, CodingKey, Codable {
		case rename,
			hideIcon = "hide_icon",
			detectIcon = "detect_icon",
			removeWorktree = "remove_worktree",
			remove,
			runScript = "run_script",
			stopRun = "stop_run",
			setDecisionDefault = "set_decision_default"
	}

	private enum ContainerCodingKeys: String, CodingKey {
		case type, content
	}

	public init(from decoder: Decoder) throws {
		let container = try decoder.container(keyedBy: ContainerCodingKeys.self)
		if let type = try? container.decode(CodingKeys.self, forKey: .type) {
			switch type {
			case .rename:
				if let content = try? container.decode(ProjectActionRenameInner.self, forKey: .content) {
					self = .rename(content)
					return
				}
			case .hideIcon:
				self = .hideIcon
				return
			case .detectIcon:
				self = .detectIcon
				return
			case .removeWorktree:
				self = .removeWorktree
				return
			case .remove:
				self = .remove
				return
			case .runScript:
				if let content = try? container.decode(ProjectActionRunScriptInner.self, forKey: .content) {
					self = .runScript(content)
					return
				}
			case .stopRun:
				if let content = try? container.decode(ProjectActionStopRunInner.self, forKey: .content) {
					self = .stopRun(content)
					return
				}
			case .setDecisionDefault:
				if let content = try? container.decode(ProjectActionSetDecisionDefaultInner.self, forKey: .content) {
					self = .setDecisionDefault(content)
					return
				}
			}
		}
		throw DecodingError.typeMismatch(ProjectAction.self, DecodingError.Context(codingPath: decoder.codingPath, debugDescription: "Wrong type for ProjectAction"))
	}

	public func encode(to encoder: Encoder) throws {
		var container = encoder.container(keyedBy: ContainerCodingKeys.self)
		switch self {
		case .rename(let content):
			try container.encode(CodingKeys.rename, forKey: .type)
			try container.encode(content, forKey: .content)
		case .hideIcon:
			try container.encode(CodingKeys.hideIcon, forKey: .type)
		case .detectIcon:
			try container.encode(CodingKeys.detectIcon, forKey: .type)
		case .removeWorktree:
			try container.encode(CodingKeys.removeWorktree, forKey: .type)
		case .remove:
			try container.encode(CodingKeys.remove, forKey: .type)
		case .runScript(let content):
			try container.encode(CodingKeys.runScript, forKey: .type)
			try container.encode(content, forKey: .content)
		case .stopRun(let content):
			try container.encode(CodingKeys.stopRun, forKey: .type)
			try container.encode(content, forKey: .content)
		case .setDecisionDefault(let content):
			try container.encode(CodingKeys.setDecisionDefault, forKey: .type)
			try container.encode(content, forKey: .content)
		}
	}
}

/// Where a new thread runs.
public enum StartEnvironment: String, Codable {
	/// In the project folder.
	case local
	/// In a new worktree.
	case worktree
}

/// The process a new thread runs.
public enum StartKind: String, Codable {
	/// The task lifecycle where it can run. `spec` on the wire, as older phones and desktops send it.
	case lifecycle = "spec"
	/// A normal thread.
	case freeform
	/// A kind this version does not know.
	case unknown
}


/// Generated type representing the anonymous struct variant `Send` of the `ThreadAction` Rust enum
public struct ThreadActionSendInner: Codable {
	/// The text to send.
	public let text: String
	/// The upload ids of the attachments, in order. Needs protocol version 3.
	public let attachments: [String]?

	public init(text: String, attachments: [String]?) {
		self.text = text
		self.attachments = attachments
	}
}

/// Generated type representing the anonymous struct variant `Steer` of the `ThreadAction` Rust enum
public struct ThreadActionSteerInner: Codable {
	/// The text to steer the running thread with.
	public let text: String
	/// The upload ids of the attachments, in order. Needs protocol version 3.
	public let attachments: [String]?

	public init(text: String, attachments: [String]?) {
		self.text = text
		self.attachments = attachments
	}
}

/// Generated type representing the anonymous struct variant `Queue` of the `ThreadAction` Rust enum
public struct ThreadActionQueueInner: Codable {
	/// The text to queue for the next turn.
	public let text: String
	/// The upload ids of the attachments, in order. Needs protocol version 3.
	public let attachments: [String]?

	public init(text: String, attachments: [String]?) {
		self.text = text
		self.attachments = attachments
	}
}

/// Generated type representing the anonymous struct variant `Answer` of the `ThreadAction` Rust enum
public struct ThreadActionAnswerInner: Codable {
	/// The request id of the card.
	public let card: String
	/// The index of the chosen option.
	public let option: UInt32?
	/// Text typed with the answer.
	public let text: String?

	public init(card: String, option: UInt32?, text: String?) {
		self.card = card
		self.option = option
		self.text = text
	}
}

/// Generated type representing the anonymous struct variant `Dismiss` of the `ThreadAction` Rust enum
public struct ThreadActionDismissInner: Codable {
	/// The request id of the card.
	public let card: String

	public init(card: String) {
		self.card = card
	}
}

/// Generated type representing the anonymous struct variant `Mcp` of the `ThreadAction` Rust enum
public struct ThreadActionMcpInner: Codable {
	/// The id of the wait.
	public let wait: String
	/// What to do.
	public let action: McpWaitAction

	public init(wait: String, action: McpWaitAction) {
		self.wait = wait
		self.action = action
	}
}

/// Generated type representing the anonymous struct variant `SetModel` of the `ThreadAction` Rust enum
public struct ThreadActionSetModelInner: Codable {
	/// The provider id.
	public let provider: String
	/// The model id.
	public let model: String

	public init(provider: String, model: String) {
		self.provider = provider
		self.model = model
	}
}

/// Generated type representing the anonymous struct variant `SetThinkingLevel` of the `ThreadAction` Rust enum
public struct ThreadActionSetThinkingLevelInner: Codable {
	/// The thinking level.
	public let level: String

	public init(level: String) {
		self.level = level
	}
}

/// Generated type representing the anonymous struct variant `SteerQueued` of the `ThreadAction` Rust enum
public struct ThreadActionSteerQueuedInner: Codable {
	/// The queued message id.
	public let message: String

	public init(message: String) {
		self.message = message
	}
}

/// Generated type representing the anonymous struct variant `EditQueued` of the `ThreadAction` Rust enum
public struct ThreadActionEditQueuedInner: Codable {
	/// The queued message id.
	public let message: String
	/// The new text.
	public let text: String

	public init(message: String, text: String) {
		self.message = message
		self.text = text
	}
}

/// Generated type representing the anonymous struct variant `RemoveQueued` of the `ThreadAction` Rust enum
public struct ThreadActionRemoveQueuedInner: Codable {
	/// The queued message id.
	public let message: String

	public init(message: String) {
		self.message = message
	}
}

/// Generated type representing the anonymous struct variant `SetDecision` of the `ThreadAction` Rust enum
public struct ThreadActionSetDecisionInner: Codable {
	/// The decision type.
	public let decision_type: DecisionType
	/// The new setting, or `default` to remove the pin.
	public let value: DecisionPick

	public init(decision_type: DecisionType, value: DecisionPick) {
		self.decision_type = decision_type
		self.value = value
	}
}
/// What the phone asks a thread to do.
public enum ThreadAction: Codable {
	/// Send text to the thread.
	case send(ThreadActionSendInner)
	/// Steer the running thread.
	case steer(ThreadActionSteerInner)
	/// Queue text for the next turn.
	case queue(ThreadActionQueueInner)
	/// Stop the running thread.
	case stop
	/// Answer an open card with an option, a text, or both.
	case answer(ThreadActionAnswerInner)
	/// Dismiss a choice or cancel a confirmation.
	case dismiss(ThreadActionDismissInner)
	/// Archive the thread and the threads it started, like the sidebar's Archive. Needs protocol version 9.
	case archive
	/// Pause the thread's tree, like the desktop's Pause. Needs protocol version 19.
	case pause
	/// Resume the thread's tree, like the desktop's Resume. Needs protocol version 19.
	case resume
	/// Act on an MCP server the thread's run waits for. Needs protocol version 17.
	case mcp(ThreadActionMcpInner)
	/// Change the thread's model. Needs protocol version 7.
	case setModel(ThreadActionSetModelInner)
	/// Change the thread's thinking level. Needs protocol version 7.
	case setThinkingLevel(ThreadActionSetThinkingLevelInner)
	/// Steer the running turn with a queued message now. Needs protocol version 12.
	case steerQueued(ThreadActionSteerQueuedInner)
	/// Replace the text of a queued message. Needs protocol version 12.
	case editQueued(ThreadActionEditQueuedInner)
	/// Delete a queued message. Needs protocol version 12.
	case removeQueued(ThreadActionRemoveQueuedInner)
	/// Take the task out of the merge queue, like the desktop's Leave queue. Needs protocol version 14.
	case leaveMergeQueue
	/// Set or reset one decision type of the thread. Needs protocol version 13.
	case setDecision(ThreadActionSetDecisionInner)

	enum CodingKeys: String, CodingKey, Codable {
		case send,
			steer,
			queue,
			stop,
			answer,
			dismiss,
			archive,
			pause,
			resume,
			mcp,
			setModel = "set_model",
			setThinkingLevel = "set_thinking_level",
			steerQueued = "steer_queued",
			editQueued = "edit_queued",
			removeQueued = "remove_queued",
			leaveMergeQueue = "leave_merge_queue",
			setDecision = "set_decision"
	}

	private enum ContainerCodingKeys: String, CodingKey {
		case type, content
	}

	public init(from decoder: Decoder) throws {
		let container = try decoder.container(keyedBy: ContainerCodingKeys.self)
		if let type = try? container.decode(CodingKeys.self, forKey: .type) {
			switch type {
			case .send:
				if let content = try? container.decode(ThreadActionSendInner.self, forKey: .content) {
					self = .send(content)
					return
				}
			case .steer:
				if let content = try? container.decode(ThreadActionSteerInner.self, forKey: .content) {
					self = .steer(content)
					return
				}
			case .queue:
				if let content = try? container.decode(ThreadActionQueueInner.self, forKey: .content) {
					self = .queue(content)
					return
				}
			case .stop:
				self = .stop
				return
			case .answer:
				if let content = try? container.decode(ThreadActionAnswerInner.self, forKey: .content) {
					self = .answer(content)
					return
				}
			case .dismiss:
				if let content = try? container.decode(ThreadActionDismissInner.self, forKey: .content) {
					self = .dismiss(content)
					return
				}
			case .archive:
				self = .archive
				return
			case .pause:
				self = .pause
				return
			case .resume:
				self = .resume
				return
			case .mcp:
				if let content = try? container.decode(ThreadActionMcpInner.self, forKey: .content) {
					self = .mcp(content)
					return
				}
			case .setModel:
				if let content = try? container.decode(ThreadActionSetModelInner.self, forKey: .content) {
					self = .setModel(content)
					return
				}
			case .setThinkingLevel:
				if let content = try? container.decode(ThreadActionSetThinkingLevelInner.self, forKey: .content) {
					self = .setThinkingLevel(content)
					return
				}
			case .steerQueued:
				if let content = try? container.decode(ThreadActionSteerQueuedInner.self, forKey: .content) {
					self = .steerQueued(content)
					return
				}
			case .editQueued:
				if let content = try? container.decode(ThreadActionEditQueuedInner.self, forKey: .content) {
					self = .editQueued(content)
					return
				}
			case .removeQueued:
				if let content = try? container.decode(ThreadActionRemoveQueuedInner.self, forKey: .content) {
					self = .removeQueued(content)
					return
				}
			case .leaveMergeQueue:
				self = .leaveMergeQueue
				return
			case .setDecision:
				if let content = try? container.decode(ThreadActionSetDecisionInner.self, forKey: .content) {
					self = .setDecision(content)
					return
				}
			}
		}
		throw DecodingError.typeMismatch(ThreadAction.self, DecodingError.Context(codingPath: decoder.codingPath, debugDescription: "Wrong type for ThreadAction"))
	}

	public func encode(to encoder: Encoder) throws {
		var container = encoder.container(keyedBy: ContainerCodingKeys.self)
		switch self {
		case .send(let content):
			try container.encode(CodingKeys.send, forKey: .type)
			try container.encode(content, forKey: .content)
		case .steer(let content):
			try container.encode(CodingKeys.steer, forKey: .type)
			try container.encode(content, forKey: .content)
		case .queue(let content):
			try container.encode(CodingKeys.queue, forKey: .type)
			try container.encode(content, forKey: .content)
		case .stop:
			try container.encode(CodingKeys.stop, forKey: .type)
		case .answer(let content):
			try container.encode(CodingKeys.answer, forKey: .type)
			try container.encode(content, forKey: .content)
		case .dismiss(let content):
			try container.encode(CodingKeys.dismiss, forKey: .type)
			try container.encode(content, forKey: .content)
		case .archive:
			try container.encode(CodingKeys.archive, forKey: .type)
		case .pause:
			try container.encode(CodingKeys.pause, forKey: .type)
		case .resume:
			try container.encode(CodingKeys.resume, forKey: .type)
		case .mcp(let content):
			try container.encode(CodingKeys.mcp, forKey: .type)
			try container.encode(content, forKey: .content)
		case .setModel(let content):
			try container.encode(CodingKeys.setModel, forKey: .type)
			try container.encode(content, forKey: .content)
		case .setThinkingLevel(let content):
			try container.encode(CodingKeys.setThinkingLevel, forKey: .type)
			try container.encode(content, forKey: .content)
		case .steerQueued(let content):
			try container.encode(CodingKeys.steerQueued, forKey: .type)
			try container.encode(content, forKey: .content)
		case .editQueued(let content):
			try container.encode(CodingKeys.editQueued, forKey: .type)
			try container.encode(content, forKey: .content)
		case .removeQueued(let content):
			try container.encode(CodingKeys.removeQueued, forKey: .type)
			try container.encode(content, forKey: .content)
		case .leaveMergeQueue:
			try container.encode(CodingKeys.leaveMergeQueue, forKey: .type)
		case .setDecision(let content):
			try container.encode(CodingKeys.setDecision, forKey: .type)
			try container.encode(content, forKey: .content)
		}
	}
}

/// The kind of an uploaded attachment.
public enum UploadKind: String, Codable {
	/// An image the desktop checks like its composer's images.
	case image
	/// Any other file.
	case file
}
