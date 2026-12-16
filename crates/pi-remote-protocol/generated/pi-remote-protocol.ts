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

/** A project that groups threads. */
export interface Project {
	/** The project id. */
	id: string;
	/** The project name. */
	name: string;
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
	/** Whether the thread waits for the user. */
	needs_you: boolean;
}

/** Who wrote a transcript entry. */
export enum EntryKind {
	/** An entry the user wrote. */
	User = "user",
	/** An entry the assistant wrote. */
	Assistant = "assistant",
	/** An entry of a tool call. */
	Tool = "tool",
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
}}
	/** Registers the phone for push notifications. */
	| { type: "push_registration", content: {
	/** The push token of the phone. */
	token: string;
}};

/** What the phone asks a thread to do. */
export type ThreadAction = 
	/** Send text to the thread. */
	| { type: "send", content: {
	/** The text to send. */
	text: string;
}}
	/** Steer the running thread. */
	| { type: "steer", content: {
	/** The text to steer the running thread with. */
	text: string;
}}
	/** Queue text for the next turn. */
	| { type: "queue", content: {
	/** The text to queue for the next turn. */
	text: string;
}}
	/** Stop the running thread. */
	| { type: "stop", content?: undefined };

