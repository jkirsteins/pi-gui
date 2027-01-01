/**
 * The address a sign-in page redirected to. It holds an authorization code, so its debug text
 * does not show it.
 */
export type RedirectUrl = string;

/** One archived task or thread of the archive list. Needs protocol version 20. */
export interface ArchivedTask {
	/** The thread id. */
	thread: string;
	/** The thread's title. */
	title: string;
	/** The name of the project the thread belongs to. */
	project: string;
	/** The epic the task was a subtask of, when it was one. */
	epic?: string;
	/** When the thread was archived, as an ISO 8601 time. */
	archived_at: string;
	/** The task's length and disk space in a few words, for its row, when it has a report. */
	summary?: string;
	/** The lines of the task's closing report, its length first. Empty for a thread without one. */
	report?: string[];
	/** The thread's own account of what it cleaned up, word for word, when it gave one. */
	cleanup?: string;
}

/** A comment on a task. Needs protocol version 10. */
export interface BacklogComment {
	/** The comment's markdown. */
	body: string;
	/** The author. */
	author?: string;
	/** The date as the CLI prints it. */
	created?: string;
}

/** An acceptance criterion. Needs protocol version 10. */
export interface BacklogCriterion {
	/** The criterion's text. */
	text: string;
	/** Whether it is checked. */
	checked?: boolean;
}

/** One task of a backlog list. Needs protocol version 10. */
export interface BacklogTask {
	/** The task id, for example TASK-12. */
	id: string;
	/** The title. */
	title: string;
	/** The status. */
	status: string;
	/** The priority in lower case. */
	priority?: string;
	/** The task type. */
	task_type?: string;
	/** The labels. */
	labels?: string[];
	/** The milestone. */
	milestone?: string;
	/** The ids of the tasks this one depends on. */
	dependencies?: string[];
	/** The parent task id. */
	parent?: string;
	/** Whether Backlog.md says the task is ready. */
	ready?: boolean;
	/** The index of the task in the desktop's manual order. */
	rank: number;
	/** The creation time in Unix seconds. */
	created?: number;
	/** The update time in Unix seconds, else the creation time. */
	updated?: number;
}

/** Why the desktop cannot read a backlog or a task. Needs protocol version 10. */
export enum BacklogProblemKind {
	/** The Backlog.md command is not installed. */
	CliMissing = "cli_missing",
	/** The command failed. */
	CliError = "cli_error",
	/** The command's output has an unknown shape. */
	Schema = "schema",
	/** The project has no backlog, or the task does not exist. */
	NotFound = "not_found",
}

/** A backlog problem. Needs protocol version 10. */
export interface BacklogProblem {
	/** What went wrong. */
	kind: BacklogProblemKind;
	/** A message for the user. */
	message: string;
}

/** One page of a project's task list. Needs protocol version 10. */
export interface BacklogList {
	/** The project id. */
	project: string;
	/** Counts up per read of the list for this phone. */
	revision: number;
	/** The index of the page's first task. */
	start: number;
	/** The number of tasks in the list. */
	total: number;
	/** The statuses of the backlog, in order. */
	statuses?: string[];
	/** The tasks of this page. */
	tasks?: BacklogTask[];
	/** Why the list cannot be read; then there are no tasks. */
	problem?: BacklogProblem;
}

/** A project that has a Backlog.md backlog. Needs protocol version 10. */
export interface BacklogProject {
	/** The project id: the backlog repository id. */
	id: string;
	/** The project's name. */
	name: string;
}

/** The text of one task. Needs protocol version 10. */
export interface BacklogTaskDetail {
	/** The project id. */
	project: string;
	/** The task id. */
	task: string;
	/** The creation date as the CLI prints it. */
	created?: string;
	/** The update date as the CLI prints it. */
	updated?: string;
	/** The description, markdown. */
	description?: string;
	/** The acceptance criteria. */
	criteria?: BacklogCriterion[];
	/** The implementation plan, markdown. */
	plan?: string;
	/** The implementation notes, markdown. */
	notes?: string;
	/** The final summary, markdown. */
	summary?: string;
	/** The comments. */
	comments?: BacklogComment[];
	/** The references. */
	references?: string[];
	/** Why the desktop cannot read the task. */
	problem?: BacklogProblem;
}

/** A base folder the New project form suggests. Needs protocol version 11. */
export interface BaseFolder {
	/** The absolute path of the folder. */
	path: string;
	/** The names of up to three projects in the folder, in project list order. */
	projects?: string[];
	/** How many projects the folder holds. */
	project_count?: number;
}

/** A design that waits for the user's approval. */
export interface BoardApproval {
	/** The lead's thread; the answer goes to it. */
	thread: string;
	/** The request id of the confirm card. */
	card: string;
	/** The task name, without the "Approve design: " prefix. */
	title: string;
	/** Markdown. */
	message: string;
}

/** The status of a row of the workflow board. */
export enum BoardNodeKind {
	/** The subtask is merged. */
	Done = "done",
	/** The subtask failed. */
	Failed = "failed",
	/** The subtask's lead waits for the user. */
	NeedsYou = "needs_you",
	/** The subtask's lead runs. */
	Running = "running",
	/** The subtask is ready and waits for a free slot. */
	Queued = "queued",
	/** The subtask waits on other subtasks. */
	Waiting = "waiting",
}

/** A subtask that needs the user's attention. */
export interface BoardAttention {
	/** The subtask's task id. */
	task_id: string;
	/** The subtask's title. */
	title: string;
	/** `failed` or `needs_you`. */
	kind: BoardNodeKind;
	/** The lead's thread id, when the phone lists it. */
	lead?: string;
}

/** A subtask row of the workflow board. */
export interface BoardRow {
	/** The subtask's task id. */
	task_id: string;
	/** The subtask's title. */
	title: string;
	/** The status kind. */
	kind: BoardNodeKind;
	/** The status text, worded by the desktop. */
	label: string;
	/** The error of a failed subtask. */
	error?: string;
	/** The lead's thread id, when the phone lists it. */
	lead?: string;
}

/** A step of the workflow board. */
export interface BoardStep {
	/** The step's name. */
	name: string;
	/** Blockers that every blocked row of the step shares. */
	after?: string[];
	/** The rows of the step. */
	rows: BoardRow[];
}

/** How a card is closed without picking an option. */
export enum CardClose {
	/** Dismiss a choice. */
	Dismiss = "dismiss",
	/** Cancel a confirmation. */
	Cancel = "cancel",
}

/** An open card the user can answer: only what is needed to answer it. */
export interface Card {
	/** The request id of the question. */
	id: string;
	/** The id of the thread that owns the card; answers go to it. */
	thread: string;
	/** The subtask the card belongs to, in a workflow thread. */
	subtask?: string;
	/** The label of the worker or helper thread that raised the card, when it is not the thread itself. */
	from?: string;
	/** The heading of the question. */
	heading: string;
	/** The options, in order; a confirmation has one, "Confirm". */
	options: string[];
	/** How the card closes without an option. */
	close: CardClose;
}

/** The decision types a lead can decide on its own. Needs protocol version 13. */
export enum DecisionType {
	/** The lead's own questions. */
	Question = "question",
	/** Backlog and out-of-scope findings. */
	Backlog = "backlog",
	/** The understanding card. */
	Understanding = "understanding",
	/** Design and plan approval. */
	Design = "design",
	/** Contract changes. */
	Amendment = "amendment",
	/** Worker model switch. */
	WorkerModel = "worker_model",
	/** Task kind switch. */
	TaskKind = "task_kind",
	/** Skip local tests. */
	WaiveChecks = "waive_checks",
	/** Merge. */
	Merge = "merge",
	/** Done. */
	Done = "done",
	/** A subtask lead's questions, in an epic. */
	SubtaskQuestion = "subtask_question",
	/**
	 * The cards of a task's workers and helpers. Needs protocol version 15. A desktop no longer
	 * sends it in a decision row: such a card now has the type of its own row. It stays for
	 * decision entries saved under it and for the rows of an older desktop.
	 */
	SubthreadCard = "subthread_card",
}

/** Who made a decision. Needs protocol version 13. */
export enum DecidedBy {
	/** The task lead. */
	Lead = "lead",
	/** The lead of an epic workflow. */
	WorkflowLead = "workflow_lead",
}

/** A decision a lead made itself, for an entry of kind `decision`. Needs protocol version 13. */
export interface DecisionEntry {
	/** The decision type. */
	decision_type: DecisionType;
	/** The label of the decision type. */
	label: string;
	/** Who decided. */
	decided_by: DecidedBy;
	/** The subtask the decision is for, in an epic. */
	subtask?: string;
	/** What was decided. */
	what: string;
	/** Why. */
	why: string;
	/** What it costs. */
	cost: string;
	/** What it changes. */
	impact: string;
}

/** The setting of a decision type. Needs protocol version 13. */
export enum DecisionValue {
	/** The user decides. */
	Ask = "ask",
	/** The lead decides. */
	Lead = "lead",
}

/** One decision type of a thread or a project with its setting. Needs protocol version 13. */
export interface DecisionRow {
	/** The decision type. */
	decision_type: DecisionType;
	/** The label of the decision type. */
	label: string;
	/** The setting. */
	value: DecisionValue;
	/** Whether the thread pinned this type; never set for a project. */
	pinned?: boolean;
}

/** An inclusive range of protocol versions a peer supports. */
export interface VersionRange {
	/** The lowest protocol version. */
	min: number;
	/** The highest protocol version. */
	max: number;
}

/** The payload of the first handshake message, sent by the phone. */
export interface Hello {
	/** The protocol versions the phone supports. */
	versions: VersionRange;
	/** The one-time secret from the pairing code, sent only when pairing. */
	pairing_secret?: string;
	/** The phone's display name, sent only when pairing. */
	name?: string;
}

/** Where an image of a thread comes from. */
export type ImageSource = 
	/** An image attachment of a user entry. */
	| { type: "attachment", content: {
	/** The index of the entry. */
	entry: number;
	/** The position among the image attachments of the entry. */
	index: number;
}}
	/** A local file the transcript refers to. */
	| { type: "file", content: {
	/** The path of the file on the desktop. */
	path: string;
}}
	/** A project's icon. Needs protocol version 4. */
	| { type: "project_icon", content: {
	/** The project id. */
	project: string;
	/** The id of the icon. */
	icon: string;
}};

/** A page of the bytes of an image. */
export interface ImagePage {
	/** The thread of the image. */
	thread: string;
	/** The image the page belongs to. */
	image: ImageSource;
	/** The byte offset of this page. */
	offset: number;
	/** The size of the whole image in bytes. */
	total: number;
	/** The bytes of this page, as standard base64 with padding. */
	data: string;
	/** The attempt of the request; the answer echoes it. */
	attempt: number;
}

/** The tone of a limit line. */
export enum LimitTone {
	/** Requests are refused. */
	Error = "error",
	/** Work goes on but costs money. */
	Warning = "warning",
}

/** One limit status, as the desktop words it. */
export interface LimitLine {
	/** The tone of the line. */
	tone: LimitTone;
	/** The short title. */
	title: string;
	/** The detail text. */
	detail: string;
}

/** The sign-in page of an MCP server and the loopback address it redirects to. */
export interface McpSignInLink {
	/** The page to open. */
	url: string;
	/** The address whose request the phone catches. */
	redirect: string;
}

/** Where a wait for an MCP server stands. */
export enum McpWaitState {
	/** The server needs a sign-in. */
	NeedsSignIn = "needs_sign_in",
	/** A sign-in is starting. */
	Starting = "starting",
	/** A sign-in started on the phone waits for the redirect. */
	SignInOpen = "sign_in_open",
	/** A sign-in is open on the desktop. */
	OnMac = "on_mac",
	/** The server failed to connect. */
	Failed = "failed",
	/** The desktop is connecting to the server. */
	Checking = "checking",
}

/** An MCP server that a thread's run waits for. */
export interface McpWait {
	/** The id an action names the wait by. */
	id: string;
	/** The name of the server. */
	server: string;
	/** Where the wait stands. */
	state: McpWaitState;
	/** The last thing that went wrong. */
	error?: string;
	/** The sign-in page, while a sign-in started on the phone is open. */
	sign_in?: McpSignInLink;
}

/** One task of a merge queue lane. Needs protocol version 14. */
export interface MergeEntry {
	/** The task's lead thread id. */
	thread: string;
	/** The thread title. */
	title: string;
	/** The 1-based place in the lane's order; none for a task that is fixing. */
	position?: number;
	/** Whether the task is the lane's head. */
	head: boolean;
	/** What the task is doing, as the desktop's Merge queue section shows it. */
	step_text: string;
	/** When the step started, as an ISO time. */
	step_since: string;
}

/** What a merge queue lane is doing. Needs protocol version 14. */
export enum MergeActivity {
	/** The lane has a head. */
	Active = "active",
	/** The lane has tasks and no head. */
	Waiting = "waiting",
	/** The lane is paused until the user resumes it. */
	Paused = "paused",
}

/** One lane of the merge queue: a repository and a base branch. Needs protocol version 14. */
export interface MergeLane {
	/** The lane id, `<repository>:<base>`. */
	id: string;
	/** The label, `<repository> into <base>`. */
	label: string;
	/** What the lane is doing. */
	activity: MergeActivity;
	/** Why the lane is paused, when it is. */
	paused_text?: string;
	/** The tasks in the lane's order, then the tasks that are fixing. */
	entries: MergeEntry[];
}

/** A model the New thread picker offers. */
export interface ModelChoice {
	/** The provider id. */
	provider: string;
	/** The model id. */
	model: string;
	/** The name shown in the picker. */
	label: string;
}

/** A model, named by its provider and id. */
export interface ModelRef {
	/** The provider id. */
	provider: string;
	/** The model id. */
	model: string;
}

/** A project that groups threads. */
export interface Project {
	/** The project id. */
	id: string;
	/** The project name. */
	name: string;
	/** Whether the New thread screen offers a worktree for this project. */
	offers_worktree?: boolean;
	/** Whether the New thread screen offers the Lifecycle / Freeform choice for this project. */
	offers_process?: boolean;
	/** The id of the project's stored icon. */
	icon?: string;
	/** Whether the project header has a Run button. */
	offers_run?: boolean;
	/** Whether the project header offers Remove worktree. */
	offers_remove_worktree?: boolean;
}

/** What a question record holds besides its heading, which is the entry text. */
export interface QuestionEntry {
	/** The request id of the question; it is the id of its card while open. */
	id: string;
	/** The subtask the question belongs to, in a workflow thread. */
	subtask?: string;
	/** The label of the worker or helper thread that raised the card, when it is not the thread itself. */
	from?: string;
	/** How the question closed; none while it is open. */
	outcome?: string;
	/** The labels of the sections of the record; an empty label is the unnamed section. */
	sections?: string[];
}

/** One message in the open thread's queue. Needs protocol version 12 to act on it. */
export interface QueuedMessage {
	/** The desktop's id of the queued message. */
	id: string;
	/** The text the queue shows. */
	text: string;
	/** How many attachments the message has. */
	attachments?: number;
	/** Whether the message can steer the running turn now. */
	can_steer?: boolean;
	/** Whether the phone can edit the message's text. */
	can_edit?: boolean;
}

/** What a quiet mark says about a thread. */
export enum QuietKind {
	/** The task waits on CI checks. */
	Ci = "ci",
	/** The thread sleeps until a scheduled wake-up. */
	Sleeping = "sleeping",
}

/** The mark of a thread that waits quietly: on CI checks or asleep until a scheduled run. */
export interface QuietMark {
	/** Whether the thread waits on CI or sleeps. */
	kind: QuietKind;
	/** Whether the mark comes from threads under this one, not from the thread itself. */
	rolled_up?: boolean;
	/** When the thread wakes, as an ISO 8601 time. Left out when unknown. */
	wakes_at?: string;
}

/** The state of a script run. */
export enum RunState {
	/** The run is going. */
	Running = "running",
	/** The run ended with exit code 0. */
	Succeeded = "succeeded",
	/** The run ended with an error. */
	Failed = "failed",
	/** The run was stopped. */
	Stopped = "stopped",
}

/** The header of a watched run and its new output. */
export interface RunOutput {
	/** The run id. */
	run: string;
	/** The script name. */
	name: string;
	/** The command line of the run. */
	command: string;
	/** The state of the run. */
	state: RunState;
	/** The desktop's end label, for example "Exit code 3" or "Stopped (app quit)". */
	ended?: string;
	/** Output text, with its ANSI escape codes. */
	text: string;
	/** True when `text` replaces all output the phone holds; false when it follows it. */
	replace: boolean;
}

/** One script of a project. */
export interface Script {
	/** The script id. */
	id: string;
	/** The script name. */
	name: string;
	/** The command the script runs. */
	command: string;
	/** The id of the script's active run, when it runs. */
	run?: string;
}

/** The scripts of one source: `package.json`, a package name, or `Makefile`. */
export interface ScriptGroup {
	/** The source of the scripts. */
	label: string;
	/** The scripts of the source. */
	scripts: Script[];
}

/** A project's scripts, or why they cannot be listed. */
export interface ScriptList {
	/** The project id. */
	project: string;
	/** The project folder's name; empty with an error. */
	folder: string;
	/** The branch of the folder, when it has one. */
	branch?: string;
	/** The script groups, in order. */
	groups?: ScriptGroup[];
	/** Why the scripts cannot be listed. */
	error?: string;
}

/** A page of one section of a question record. */
export interface SectionPage {
	/** The thread of the record. */
	thread: string;
	/** The request id of the record. */
	question: string;
	/** The index of the section in the entry's `sections`. */
	section: number;
	/** The UTF-8 byte offset the text starts at. */
	offset: number;
	/** The UTF-8 byte length of the whole section. */
	total: number;
	/** The text of the page, whole characters. */
	text: string;
}

/** The run state of a thread. */
export enum ThreadStatus {
	/** The thread is not running. */
	Idle = "idle",
	/** The thread is running. */
	Running = "running",
	/** The last run of the thread failed. */
	Failed = "failed",
}

/** One thread of a task, as the desktop's pill row shows it. */
export interface TaskThread {
	/** The thread id. */
	id: string;
	/** "Lead", the worker's role label, or the helper's thread title. */
	label: string;
	/** The run state of the thread itself. */
	status: ThreadStatus;
	/** Whether the pill shows the needs-you mark. */
	needs_you: boolean;
	/** Whether the pill shows the grey running mark: threads under it run, the thread itself does not. */
	rolled_up_running?: boolean;
	/** The CI or sleep mark of the pill. Left out when the pill shows none. */
	quiet_mark?: QuietMark;
	/** The provider id of the thread, for example "claude-bridge". Left out when unknown. */
	provider?: string;
}

/** The pause of a thread. Left out for a thread that no pause holds. */
export enum ThreadPause {
	/** The running steps are finishing. */
	Pausing = "pausing",
	/** The tree is paused. */
	Paused = "paused",
	/** A full disk paused the tree, and the disk is still full. */
	PausedDisk = "paused_disk",
}

/** The pause action a thread offers. */
export enum PauseAction {
	/** The `pause` thread action. */
	Pause = "pause",
	/** The `resume` thread action. */
	Resume = "resume",
	/** The `resume` thread action, although the disk is still full. */
	ResumeAnyway = "resume_anyway",
}

/** One row of the thread list. */
export interface ThreadSummary {
	/** The thread id. */
	id: string;
	/** The id of the project the thread belongs to. */
	project_id: string;
	/** The thread title. */
	title: string;
	/** The run state of the thread. */
	status: ThreadStatus;
	/** The lifecycle stage, when the thread has one. */
	stage?: string;
	/** The backlog task the thread works on, when it has one. */
	backlog_task?: string;
	/** The session's model as `provider:model`, when it has one. */
	model?: string;
	/** The session's thinking level, when it has one. */
	thinking_level?: string;
	/** Whether the thread waits for the user. */
	needs_you: boolean;
	/** Whether the row shows the grey running mark: threads under it run, the thread itself does not. */
	rolled_up_running?: boolean;
	/** The CI or sleep mark of the row. Left out when the row shows none. */
	quiet_mark?: QuietMark;
	/** The id of the task's lead, when this thread is a worker or helper of a task. */
	task_lead?: string;
	/** The pills of the task, when this thread is a task's lead: the lead first, in the desktop's order. */
	task_threads?: TaskThread[];
	/** The id of the workflow thread, when this thread is a subtask lead of an epic workflow or a worker or helper of one. */
	workflow_thread?: string;
	/**
	 * True when this thread is a subtask lead of an epic workflow, or a worker or helper of one,
	 * and the workflow thread is not on the phone because it is archived. Never set with `workflow_thread`.
	 */
	workflow_archived?: boolean;
	/** The pills of a workflow thread: its own pill first, then its subtask leads. */
	workflow_threads?: TaskThread[];
	/** The progress text of an epic workflow thread, as the desktop sidebar shows it. */
	workflow_progress?: string;
	/** The merge status line of a task's lead, "Approved for merge - <what>", as the desktop sidebar shows it. Needs protocol version 14. */
	merge_status?: string;
	/**
	 * The disk space of the thread's task, as the desktop shows it, for example "38 GB". Set only
	 * for a task that takes a lot of space. Optional in every protocol version.
	 */
	disk_size?: string;
	/** The thread's pause. Left out when there is none. */
	pause?: ThreadPause;
	/** The pause action the desktop's thread menu offers. Left out when there is none. */
	pause_action?: PauseAction;
}

/** Who wrote a transcript entry. */
export enum EntryKind {
	/** An entry the user wrote. */
	User = "user",
	/** An entry the assistant wrote. */
	Assistant = "assistant",
	/** An entry of a tool call. */
	Tool = "tool",
	/** A question record: a card the user was asked, open or closed. */
	Question = "question",
	/** A decision a lead made itself. Needs protocol version 13. */
	Decision = "decision",
}

/** The tool call of a transcript entry of kind `tool`. */
export interface ToolCall {
	/** The name of the tool. */
	name: string;
	/** Whether the call failed. */
	failed: boolean;
	/** The raw error of a failed setup step, when the desktop has it. */
	error?: string;
}

/** One numbered entry of a thread transcript. */
export interface TranscriptEntry {
	/** The position of the entry in the transcript. */
	index: number;
	/** Who wrote the entry. */
	kind: EntryKind;
	/** The text of the entry. */
	text: string;
	/** Whether the entry is still being written. */
	streaming: boolean;
	/** The question record, for an entry of kind `question`. */
	question?: QuestionEntry;
	/** The names of the image attachments of a user entry. */
	images?: string[];
	/** The tool call, for an entry of kind `tool`. */
	tool?: ToolCall;
	/** How long the turn that starts here worked, in milliseconds. */
	worked_ms?: number;
	/** The decision, for an entry of kind `decision`. Needs protocol version 13. */
	decision?: DecisionEntry;
	/** The sender's id of a user entry. Needs protocol version 16. */
	message_id?: string;
}

/** A run of transcript entries; `entries[i].index == start + i`. */
export interface TranscriptPage {
	/** The id of the thread the page belongs to. */
	thread: string;
	/** The index of the first entry of the page. */
	start: number;
	/** The entries of the page. */
	entries: TranscriptEntry[];
}

/** How a thread's intent was found. */
export enum IntentKind {
	/** The understanding the user confirmed. */
	Understanding = "understanding",
	/** The first message of a task whose understanding is not confirmed yet. */
	Unconfirmed = "unconfirmed",
	/** The first message of a thread outside a task. */
	Message = "message",
	/** There is no message yet. */
	Empty = "empty",
}

/** What a thread is trying to achieve. */
export interface ThreadIntent {
	/** How the intent was found. */
	kind: IntentKind;
	/** The markdown text; empty for `empty`. */
	text?: string;
}

/** The board of a workflow thread. */
export interface WorkflowBoard {
	/** The parent task's id. */
	parent_task: string;
	/** The number of subtasks. */
	total: number;
	/** The number of merged subtasks. */
	merged: number;
	/** The number of subtasks that need the user. */
	needs_you: number;
	/** The number of running subtasks that do not need the user. */
	running: number;
	/** The number of failed subtasks. */
	failed: number;
	/** Subtasks with a running lead, whether they need the user or not. */
	slots: number;
	/** The most leads that run at once. */
	concurrency: number;
	/** Failed subtasks, then subtasks that need the user. */
	attention?: BoardAttention[];
	/** The steps, in order. */
	steps: BoardStep[];
	/** The designs that wait for approval. */
	approvals?: BoardApproval[];
}

/** A numbered change that applies to the push numbered `base`. */
export interface StateChange {
	/** The sequence number of this change. */
	seq: number;
	/** The sequence number of the state this change applies to. */
	base: number;
	/** The new project list, when it changed. */
	projects?: Project[];
	/** The threads that were added or changed. */
	threads?: ThreadSummary[];
	/** The ids of the threads that were removed. */
	removed_threads?: string[];
	/** The new thread order, when it changed. */
	thread_order?: string[];
	/** A new transcript page, when one is needed. */
	transcript?: TranscriptPage;
	/** The new card list of the subscribed thread, when it changed; empty once the card closed. */
	cards?: Card[];
	/**
	 * The new MCP waits of the subscribed thread, when they changed; empty once none is left.
	 * Needs protocol version 17.
	 */
	mcp_waits?: McpWait[];
	/** The new queue of the subscribed thread, when it changed; empty once it is empty. */
	queue?: QueuedMessage[];
	/** The new lanes of the merge queue, when they changed; empty once there are none. Needs protocol version 14. */
	merge_queue?: MergeLane[];
	/** The new limit lines, when they changed; empty once none shows. */
	limits?: LimitLine[];
	/** The new intent of the subscribed thread, when it changed. */
	intent?: ThreadIntent;
	/** The new board of the subscribed workflow thread, when it changed. */
	workflow?: WorkflowBoard;
}

/** The full projection, sent for every `subscribe`. */
export interface StateSnapshot {
	/** The sequence number of this snapshot. */
	seq: number;
	/** All projects. */
	projects: Project[];
	/** All threads. */
	threads: ThreadSummary[];
	/** The transcript page of the subscribed thread, when there is one. */
	transcript?: TranscriptPage;
	/** The open card of the subscribed thread, if any. */
	cards?: Card[];
	/** The MCP servers the subscribed thread's run waits for. Needs protocol version 17. */
	mcp_waits?: McpWait[];
	/** The queued messages of the subscribed thread, in queue order. */
	queue?: QueuedMessage[];
	/** The lanes of the merge queue. Needs protocol version 14. */
	merge_queue?: MergeLane[];
	/** The provider limit lines to show, if any. */
	limits?: LimitLine[];
	/** The intent of the subscribed thread, when there is one. */
	intent?: ThreadIntent;
	/** The board of the subscribed workflow thread, when it is one. */
	workflow?: WorkflowBoard;
}

/** What a pick sets a thread's decision type to. Needs protocol version 13. */
export enum DecisionPick {
	/** The user decides. */
	Ask = "ask",
	/** The lead decides. */
	Lead = "lead",
	/** Remove the thread's pin and follow the project default. */
	Default = "default",
}

/** The payload of the desktop's handshake reply. */
export type HelloReply = 
	/** The desktop accepted the phone. */
	| { type: "accepted", content: {
	/** The protocol version both sides will use. */
	version: number;
}}
	/** The two sides share no protocol version. */
	| { type: "incompatible", content: {
	/** The versions the desktop supports. */
	versions: VersionRange;
}}
	/** The desktop refused the phone. */
	| { type: "refused", content?: undefined };

/** What the phone does about a wait for an MCP server. */
export type McpWaitAction = 
	/** Start a sign-in for the phone. */
	| { type: "sign_in", content?: undefined }
	/** Stop the running sign-in. */
	| { type: "cancel_sign_in", content?: undefined }
	/** Give the desktop the address the sign-in page redirected to. */
	| { type: "finish_sign_in", content: {
	/** The address, with the authorization code. */
	redirect: RedirectUrl;
}}
	/** Connect to the server again. */
	| { type: "check_again", content?: undefined }
	/** Let the run continue without the server. */
	| { type: "skip", content?: undefined };

/** A message sent through an open session. */
export type Message = 
	/** Tells whether the sender is online. */
	| { type: "presence", content: {
	/** Whether the sender is online. */
	online: boolean;
}}
	/** Chooses the thread whose transcript the phone follows. */
	| { type: "subscribe", content: {
	/** The thread to follow, or none to follow no thread. */
	thread?: string;
}}
	/** The full state of the desktop. */
	| { type: "state_snapshot", content: StateSnapshot }
	/** A change to the state of the desktop. */
	| { type: "state_change", content: StateChange }
	/** Asks for an earlier page of a transcript. */
	| { type: "page_request", content: {
	/** The thread whose transcript is requested. */
	thread: string;
	/** The index the requested page must end before. */
	before: number;
}}
	/** A page of a transcript. */
	| { type: "transcript_page", content: TranscriptPage }
	/** Asks for a page of one section of a question record. */
	| { type: "section_request", content: {
	/** The thread of the record. */
	thread: string;
	/** The request id of the record. */
	question: string;
	/** The index of the section. */
	section: number;
	/** The UTF-8 byte offset to start at. */
	offset: number;
}}
	/** A page of a section of a question record. */
	| { type: "section_page", content: SectionPage }
	/** A command the phone sends for a thread. */
	| { type: "command", content: {
	/** The id that ties the result to the command. */
	id: string;
	/** The thread the command is for. */
	thread: string;
	/** What to do with the thread. */
	action: ThreadAction;
}}
	/** The desktop's answer to a command. */
	| { type: "command_result", content: {
	/** The id of the command. */
	id: string;
	/** Whether the command worked. */
	ok: boolean;
	/** Why the command failed. */
	error?: string;
	/** The thread a start created. */
	thread?: string;
	/** The run a `run_script` started. */
	run?: string;
}}
	/** Starts a new thread. Needs protocol version 4. */
	| { type: "start_thread", content: {
	/** The id that ties the result to the start. */
	id: string;
	/** The project id. */
	project: string;
	/** Where the thread runs. */
	environment: StartEnvironment;
	/** The process the thread runs. */
	kind: StartKind;
	/** The first message. */
	text: string;
	/** The picked model. Needs protocol version 6. */
	model?: ModelRef;
	/** The picked thinking level. Needs protocol version 6. */
	thinking_level?: string;
	/** The ids of the uploads to attach. Needs protocol version 6. */
	attachments?: string[];
}}
	/** Asks for a project's New thread options. Needs protocol version 6. */
	| { type: "new_thread_options_request", content: {
	/** The project id. */
	project: string;
}}
	/** A project's New thread options. Needs protocol version 6. */
	| { type: "new_thread_options", content: {
	/** The project id. */
	project: string;
	/** The models the New thread picker offers. */
	models?: ModelChoice[];
	/** The model a start without a pick uses. */
	default_model?: ModelRef;
	/** The thinking levels the picker offers. */
	thinking_levels?: string[];
	/** The thinking level a start without a pick uses. */
	default_thinking_level?: string;
}}
	/** Asks for the model options of a thread. Needs protocol version 7. */
	| { type: "thread_model_options_request", content: {
	/** The thread id. */
	thread: string;
}}
	/** The models and thinking levels the desktop composer picker offers for a thread. Needs protocol version 7. */
	| { type: "thread_model_options", content: {
	/** The thread id. */
	thread: string;
	/** The models the picker offers, in order. */
	models?: ModelChoice[];
	/** The thinking levels the picker offers, in order. */
	thinking_levels?: string[];
}}
	/** Asks for the projects that have a backlog. Needs protocol version 10. */
	| { type: "backlog_projects_request", content?: undefined }
	/** The projects that have a backlog, in the desktop Backlog picker's order. Needs protocol version 10. */
	| { type: "backlog_projects", content: {
	/** The projects, in order. */
	projects?: BacklogProject[];
}}
	/** Watches one project's backlog; no project stops the watch. Needs protocol version 10. */
	| { type: "backlog_watch", content: {
	/** The project id, or none to stop. */
	project?: string;
}}
	/** One page of the watched project's task list. Needs protocol version 10. */
	| { type: "backlog_list", content: BacklogList }
	/** Asks for the text of one task. Needs protocol version 10. */
	| { type: "backlog_task_request", content: {
	/** The project id. */
	project: string;
	/** The task id. */
	task: string;
}}
	/** The text of one task, or why the desktop cannot read it. Needs protocol version 10. */
	| { type: "backlog_task_detail", content: BacklogTaskDetail }
	/** Asks for the New project form's suggested base folders. Needs protocol version 11. */
	| { type: "new_project_options_request", content?: undefined }
	/** The suggested base folders; the first is the default. Needs protocol version 11. */
	| { type: "new_project_options", content: {
	/** The folders, default first. */
	folders?: BaseFolder[];
}}
	/** Creates a project like the desktop New project form; answered by `command_result`. Needs protocol version 11. */
	| { type: "create_project", content: {
	/** The id that ties the result to the command. */
	id: string;
	/** The base folder. */
	base_folder: string;
	/** The folder name. */
	name: string;
	/** What the user wants to build: the first message of the bootstrap thread. */
	text: string;
}}
	/** Resumes a paused merge queue lane, like the desktop's Resume; answered by `command_result`. Needs protocol version 14. */
	| { type: "resume_merge_lane", content: {
	/** The id that ties the result to the command. */
	id: string;
	/** The lane id, `<repository>:<base>`. */
	lane: string;
}}
	/** Asks for the archived tasks and threads. Needs protocol version 20. */
	| { type: "archive_request", content?: undefined }
	/** The archived tasks and threads the user started, newest first. Needs protocol version 20. */
	| { type: "archive_list", content: {
	/** The tasks; the desktop sends the newest 100 at most. */
	tasks?: ArchivedTask[];
}}
	/** Asks for a thread's decision settings. Needs protocol version 13. */
	| { type: "thread_decisions_request", content: {
	/** The thread id. */
	thread: string;
}}
	/** A thread's decision settings, one row per decision type. Needs protocol version 13. */
	| { type: "thread_decisions", content: {
	/** The thread id. */
	thread: string;
	/** The rows, in the order of the decision types. */
	rows?: DecisionRow[];
}}
	/** Asks for a project's decision defaults. Needs protocol version 13. */
	| { type: "project_decisions_request", content: {
	/** The project id. */
	project: string;
}}
	/** A project's decision defaults, one row per decision type. Needs protocol version 13. */
	| { type: "project_decisions", content: {
	/** The project id. */
	project: string;
	/** The rows, in the order of the decision types. */
	rows?: DecisionRow[];
}}
	/** A header action for a project. Needs protocol version 5. */
	| { type: "project_command", content: {
	/** The id that ties the result to the command. */
	id: string;
	/** The project the command is for. */
	project: string;
	/** What to do. */
	action: ProjectAction;
}}
	/** Asks for a project's scripts. Needs protocol version 5. */
	| { type: "scripts_request", content: {
	/** The project id. */
	project: string;
}}
	/** A project's scripts. */
	| { type: "scripts", content: ScriptList }
	/** Chooses the one run whose output the phone follows, or none. */
	| { type: "watch_run", content: {
	/** The run to follow, or none to follow no run. */
	run?: string;
}}
	/** The header of a watched run and its new output. */
	| { type: "run_output", content: RunOutput }
	/** Says that a watched run does not exist. */
	| { type: "run_missing", content: {
	/** The run id. */
	run: string;
}}
	/** Registers the phone for push notifications. */
	| { type: "push_registration", content: {
	/** The push token of the phone. */
	token: string;
}}
	/** Asks for a page of an image. Needs protocol version 2. */
	| { type: "image_request", content: {
	/** The thread of the image. */
	thread: string;
	/** The image to read. */
	image: ImageSource;
	/** The byte offset to start at. */
	offset: number;
	/** The attempt of the request; the answer echoes it. */
	attempt: number;
	/** Asks for the pages of an image over `MAX_IMAGE_BYTES`. Needs protocol version 18. */
	large?: boolean;
}}
	/** A page of an image. */
	| { type: "image_page", content: ImagePage }
	/** Says that an image cannot be read. */
	| { type: "image_missing", content: {
	/** The thread of the image. */
	thread: string;
	/** The image that cannot be read. */
	image: ImageSource;
	/** The offset of the request this answers. */
	offset: number;
	/** The attempt of the request; the answer echoes it. */
	attempt: number;
}}
	/** Starts the upload of one attachment. Needs protocol version 3. */
	| { type: "upload_start", content: {
	/** The id of the upload. */
	upload: string;
	/** The id of the command the attachment belongs to. */
	command: string;
	/** The thread the attachment is for; none for the attachments of a `start_thread`, whose id is the command. */
	thread?: string;
	/** The kind of the attachment. */
	kind: UploadKind;
	/** The name of the attachment. */
	name: string;
	/** The size of the attachment in bytes. */
	size: number;
}}
	/** A chunk of an upload. */
	| { type: "upload_chunk", content: {
	/** The id of the upload. */
	upload: string;
	/** The byte offset of the chunk. */
	offset: number;
	/** The bytes of the chunk, as standard base64 with padding. */
	data: string;
}}
	/** Tells the phone how many bytes of an upload the desktop has. */
	| { type: "upload_ack", content: {
	/** The id of the upload. */
	upload: string;
	/** The bytes received so far. */
	received: number;
}}
	/** The desktop's answer to a finished or refused upload. */
	| { type: "upload_result", content: {
	/** The id of the upload. */
	upload: string;
	/** Whether the upload was accepted. */
	ok: boolean;
	/** Why the upload was refused. */
	error?: string;
}};

/** What the phone asks a project header to do. Needs protocol version 5. */
export type ProjectAction = 
	/** Rename the project. */
	| { type: "rename", content: {
	/** The new name. */
	name: string;
}}
	/** Hide the project's icon. */
	| { type: "hide_icon", content?: undefined }
	/** Detect the project's icon again. */
	| { type: "detect_icon", content?: undefined }
	/** Remove the project's worktree. */
	| { type: "remove_worktree", content?: undefined }
	/** Remove the project. */
	| { type: "remove", content?: undefined }
	/** Start a script of the project. */
	| { type: "run_script", content: {
	/** The id of the script. */
	script: string;
}}
	/** Stop a run of the project. */
	| { type: "stop_run", content: {
	/** The id of the run. */
	run: string;
}}
	/** Set the project's default for one decision type. Needs protocol version 13. */
	| { type: "set_decision_default", content: {
	/** The decision type. */
	decision_type: DecisionType;
	/** The new default. */
	value: DecisionValue;
}};

/** Where a new thread runs. */
export enum StartEnvironment {
	/** In the project folder. */
	Local = "local",
	/** In a new worktree. */
	Worktree = "worktree",
}

/** The process a new thread runs. */
export enum StartKind {
	/** The task lifecycle where it can run. `spec` on the wire, as older phones and desktops send it. */
	Lifecycle = "spec",
	/** A normal thread. */
	Freeform = "freeform",
	/** A kind this version does not know. */
	Unknown = "unknown",
}

/** What the phone asks a thread to do. */
export type ThreadAction = 
	/** Send text to the thread. */
	| { type: "send", content: {
	/** The text to send. */
	text: string;
	/** The upload ids of the attachments, in order. Needs protocol version 3. */
	attachments?: string[];
}}
	/** Steer the running thread. */
	| { type: "steer", content: {
	/** The text to steer the running thread with. */
	text: string;
	/** The upload ids of the attachments, in order. Needs protocol version 3. */
	attachments?: string[];
}}
	/** Queue text for the next turn. */
	| { type: "queue", content: {
	/** The text to queue for the next turn. */
	text: string;
	/** The upload ids of the attachments, in order. Needs protocol version 3. */
	attachments?: string[];
}}
	/** Stop the running thread. */
	| { type: "stop", content?: undefined }
	/** Answer an open card with an option, a text, or both. */
	| { type: "answer", content: {
	/** The request id of the card. */
	card: string;
	/** The index of the chosen option. */
	option?: number;
	/** Text typed with the answer. */
	text?: string;
}}
	/** Dismiss a choice or cancel a confirmation. */
	| { type: "dismiss", content: {
	/** The request id of the card. */
	card: string;
}}
	/** Archive the thread and the threads it started, like the sidebar's Archive. Needs protocol version 9. */
	| { type: "archive", content?: undefined }
	/** Pause the thread's tree, like the desktop's Pause. Needs protocol version 19. */
	| { type: "pause", content?: undefined }
	/** Resume the thread's tree, like the desktop's Resume. Needs protocol version 19. */
	| { type: "resume", content?: undefined }
	/** Act on an MCP server the thread's run waits for. Needs protocol version 17. */
	| { type: "mcp", content: {
	/** The id of the wait. */
	wait: string;
	/** What to do. */
	action: McpWaitAction;
}}
	/** Change the thread's model. Needs protocol version 7. */
	| { type: "set_model", content: {
	/** The provider id. */
	provider: string;
	/** The model id. */
	model: string;
}}
	/** Change the thread's thinking level. Needs protocol version 7. */
	| { type: "set_thinking_level", content: {
	/** The thinking level. */
	level: string;
}}
	/** Steer the running turn with a queued message now. Needs protocol version 12. */
	| { type: "steer_queued", content: {
	/** The queued message id. */
	message: string;
}}
	/** Replace the text of a queued message. Needs protocol version 12. */
	| { type: "edit_queued", content: {
	/** The queued message id. */
	message: string;
	/** The new text. */
	text: string;
}}
	/** Delete a queued message. Needs protocol version 12. */
	| { type: "remove_queued", content: {
	/** The queued message id. */
	message: string;
}}
	/** Take the task out of the merge queue, like the desktop's Leave queue. Needs protocol version 14. */
	| { type: "leave_merge_queue", content?: undefined }
	/** Set or reset one decision type of the thread. Needs protocol version 13. */
	| { type: "set_decision", content: {
	/** The decision type. */
	decision_type: DecisionType;
	/** The new setting, or `default` to remove the pin. */
	value: DecisionPick;
}};

/** The kind of an uploaded attachment. */
export enum UploadKind {
	/** An image the desktop checks like its composer's images. */
	Image = "image",
	/** Any other file. */
	File = "file",
}

