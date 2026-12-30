import Foundation
import PiRemoteTypes

@MainActor
final class Sockets: NSObject, URLSessionWebSocketDelegate {
    private struct Entry {
        let task: URLSessionWebSocketTask
        let request: UInt32
    }

    typealias SendFrame = (
        URLSessionWebSocketTask, URLSessionWebSocketTask.Message, @escaping @Sendable (Error?) -> Void
    ) -> Void

    private let send: SendFrame
    private var entries: [UInt32: Entry] = [:]
    private var connections: [Int: UInt32] = [:]
    private let report: @MainActor (UInt32, SocketEvent) -> Void
    private lazy var session = URLSession(configuration: .default, delegate: self, delegateQueue: .main)

    init(
        send: @escaping SendFrame = { $0.send($1, completionHandler: $2) },
        report: @escaping @MainActor (UInt32, SocketEvent) -> Void
    ) {
        self.send = send
        self.report = report
        super.init()
    }

    func perform(_ operation: SocketOperation, request: UInt32) {
        switch operation {
        case .connect(let conn, let url):
            guard let url = URL(string: url) else {
                report(request, .closed(code: 1006))
                return
            }
            let task = session.webSocketTask(with: url)
            entries[conn] = Entry(task: task, request: request)
            connections[task.taskIdentifier] = conn
            task.resume()
            receive(conn, task)
        case .sendText(let conn, let text):
            transmit(.string(text), on: conn)
        case .sendBinary(let conn, let bytes):
            transmit(.data(Data(bytes)), on: conn)
        case .close(let conn):
            if let entry = entries.removeValue(forKey: conn) {
                connections.removeValue(forKey: entry.task.taskIdentifier)
                entry.task.cancel(with: .normalClosure, reason: nil)
            }
        }
    }

    private func transmit(_ message: URLSessionWebSocketTask.Message, on conn: UInt32) {
        guard let task = entries[conn]?.task else { return }
        send(task, message) { error in
            guard error != nil else { return }
            Task { @MainActor in
                guard self.entries[conn]?.task === task else { return }
                self.emit(conn, .closed(code: Self.closeCode(of: task)))
                task.cancel()
            }
        }
    }

    private func emit(_ conn: UInt32, _ event: SocketEvent) {
        guard let entry = entries[conn] else { return }
        if case .closed = event {
            entries.removeValue(forKey: conn)
            connections.removeValue(forKey: entry.task.taskIdentifier)
        }
        report(entry.request, event)
    }

    private func receive(_ conn: UInt32, _ task: URLSessionWebSocketTask) {
        task.receive { result in
            Task { @MainActor in
                guard self.entries[conn]?.task === task else { return }
                switch result {
                case .success(.string(let text)):
                    self.emit(conn, .text(text: text))
                    self.receive(conn, task)
                case .success(.data(let data)):
                    self.emit(conn, .binary(bytes: [UInt8](data)))
                    self.receive(conn, task)
                case .success:
                    self.receive(conn, task)
                case .failure:
                    self.emit(conn, .closed(code: Self.closeCode(of: task)))
                }
            }
        }
    }

    private static func closeCode(of task: URLSessionWebSocketTask) -> UInt16 {
        task.closeCode == .invalid ? 1006 : UInt16(task.closeCode.rawValue)
    }

    nonisolated func urlSession(
        _ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?
    ) {
        let id = webSocketTask.taskIdentifier
        Task { @MainActor in
            if let conn = self.connections[id] { self.emit(conn, .opened) }
        }
    }

    nonisolated func urlSession(
        _ session: URLSession, webSocketTask: URLSessionWebSocketTask,
        didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?
    ) {
        let id = webSocketTask.taskIdentifier
        let code = closeCode == .invalid ? UInt16(1006) : UInt16(closeCode.rawValue)
        Task { @MainActor in
            if let conn = self.connections[id] { self.emit(conn, .closed(code: code)) }
        }
    }
}
