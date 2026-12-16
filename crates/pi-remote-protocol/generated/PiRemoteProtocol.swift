import Foundation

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

/// A project that groups threads.
public struct Project: Codable {
	/// The project id.
	public let id: String
	/// The project name.
	public let name: String

	public init(id: String, name: String) {
		self.id = id
		self.name = name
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
	/// Whether the thread waits for the user.
	public let needs_you: Bool

	public init(id: String, project_id: String, title: String, status: ThreadStatus, stage: String?, backlog_task: String?, needs_you: Bool) {
		self.id = id
		self.project_id = project_id
		self.title = title
		self.status = status
		self.stage = stage
		self.backlog_task = backlog_task
		self.needs_you = needs_you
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

	public init(index: UInt32, kind: EntryKind, text: String, streaming: Bool) {
		self.index = index
		self.kind = kind
		self.text = text
		self.streaming = streaming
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

	public init(seq: UInt32, base: UInt32, projects: [Project]?, threads: [ThreadSummary]?, removed_threads: [String]?, thread_order: [String]?, transcript: TranscriptPage?) {
		self.seq = seq
		self.base = base
		self.projects = projects
		self.threads = threads
		self.removed_threads = removed_threads
		self.thread_order = thread_order
		self.transcript = transcript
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

	public init(seq: UInt32, projects: [Project], threads: [ThreadSummary], transcript: TranscriptPage?) {
		self.seq = seq
		self.projects = projects
		self.threads = threads
		self.transcript = transcript
	}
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

	public init(id: String, ok: Bool, error: String?) {
		self.id = id
		self.ok = ok
		self.error = error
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
	/// A command the phone sends for a thread.
	case command(MessageCommandInner)
	/// The desktop's answer to a command.
	case commandResult(MessageCommandResultInner)
	/// Registers the phone for push notifications.
	case pushRegistration(MessagePushRegistrationInner)

	enum CodingKeys: String, CodingKey, Codable {
		case presence,
			subscribe,
			stateSnapshot = "state_snapshot",
			stateChange = "state_change",
			pageRequest = "page_request",
			transcriptPage = "transcript_page",
			command,
			commandResult = "command_result",
			pushRegistration = "push_registration"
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
			case .pushRegistration:
				if let content = try? container.decode(MessagePushRegistrationInner.self, forKey: .content) {
					self = .pushRegistration(content)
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
		case .command(let content):
			try container.encode(CodingKeys.command, forKey: .type)
			try container.encode(content, forKey: .content)
		case .commandResult(let content):
			try container.encode(CodingKeys.commandResult, forKey: .type)
			try container.encode(content, forKey: .content)
		case .pushRegistration(let content):
			try container.encode(CodingKeys.pushRegistration, forKey: .type)
			try container.encode(content, forKey: .content)
		}
	}
}


/// Generated type representing the anonymous struct variant `Send` of the `ThreadAction` Rust enum
public struct ThreadActionSendInner: Codable {
	/// The text to send.
	public let text: String

	public init(text: String) {
		self.text = text
	}
}

/// Generated type representing the anonymous struct variant `Steer` of the `ThreadAction` Rust enum
public struct ThreadActionSteerInner: Codable {
	/// The text to steer the running thread with.
	public let text: String

	public init(text: String) {
		self.text = text
	}
}

/// Generated type representing the anonymous struct variant `Queue` of the `ThreadAction` Rust enum
public struct ThreadActionQueueInner: Codable {
	/// The text to queue for the next turn.
	public let text: String

	public init(text: String) {
		self.text = text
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

	enum CodingKeys: String, CodingKey, Codable {
		case send,
			steer,
			queue,
			stop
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
		}
	}
}
