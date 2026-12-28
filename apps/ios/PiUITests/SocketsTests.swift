import Network
import PiRemoteTypes
import XCTest

@MainActor
final class SocketsTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    func testAFailedSendReportsOneClose() async throws {
        let frames: [SocketOperation] = [.sendText(conn: 1, text: "text"), .sendBinary(conn: 1, bytes: [1, 2])]
        for frame in frames {
            let server = try LocalSocketServer()
            let log = EventLog()
            let sockets = Sockets(
                send: { _, _, done in done(URLError(.networkConnectionLost)) },
                report: { _, event in log.events.append(event) })
            try await open(sockets, to: server, log: log)

            sockets.perform(frame, request: 2)
            try await wait("a close for the failed send") { log.events == [.opened, .closed(code: 1006)] }
            try await wait("the server sees the connection end") { server.ended }

            server.drop()
            try await Task.sleep(for: .seconds(1))
            XCTAssertEqual(log.events, [.opened, .closed(code: 1006)])
        }

        let server = try LocalSocketServer()
        server.closesWith = 4409
        let log = EventLog()
        let sockets = Sockets { _, event in log.events.append(event) }
        try await open(sockets, to: server, log: log)

        try await wait("the close of the server") {
            sockets.perform(.sendText(conn: 1, text: "text"), request: 2)
            return log.events.count > 1
        }
        try await Task.sleep(for: .seconds(1))
        XCTAssertEqual(log.events, [.opened, .closed(code: 4409)])
    }

    private func open(_ sockets: Sockets, to server: LocalSocketServer, log: EventLog) async throws {
        try await wait("the server listens") { server.port != nil }
        sockets.perform(.connect(conn: 1, url: "ws://127.0.0.1:\(server.port ?? 0)"), request: 1)
        try await wait("the socket opens") { log.events == [.opened] }
    }

    private func wait(_ what: String, until condition: () -> Bool) async throws {
        let deadline = Date().addingTimeInterval(10)
        while !condition() {
            if Date() > deadline {
                XCTFail("Timed out: \(what)")
                return
            }
            try await Task.sleep(for: .milliseconds(20))
        }
    }
}

@MainActor
private final class EventLog {
    var events: [SocketEvent] = []
}

/// A WebSocket server for one connection, on the main queue.
@MainActor
private final class LocalSocketServer {
    private let listener: NWListener
    private var connection: NWConnection?
    private(set) var ended = false
    /// Closes with this code at the first frame.
    var closesWith: UInt16?

    var port: UInt16? {
        listener.port.map(\.rawValue).flatMap { $0 == 0 ? nil : $0 }
    }

    init() throws {
        let parameters = NWParameters.tcp
        parameters.defaultProtocolStack.applicationProtocols.insert(NWProtocolWebSocket.Options(), at: 0)
        listener = try NWListener(using: parameters, on: .any)
        listener.newConnectionHandler = { connection in
            MainActor.assumeIsolated {
                self.connection = connection
                connection.start(queue: .main)
                self.receive(connection)
            }
        }
        listener.start(queue: .main)
    }

    func drop() {
        connection?.forceCancel()
    }

    private func receive(_ connection: NWConnection) {
        connection.receiveMessage { _, context, _, error in
            MainActor.assumeIsolated {
                let metadata = context?.protocolMetadata(definition: NWProtocolWebSocket.definition)
                let opcode = (metadata as? NWProtocolWebSocket.Metadata)?.opcode
                if error != nil || opcode == nil || opcode == .close {
                    self.ended = true
                    return
                }
                if let code = self.closesWith {
                    self.closesWith = nil
                    self.close(connection, code: code)
                }
                self.receive(connection)
            }
        }
    }

    private func close(_ connection: NWConnection, code: UInt16) {
        let metadata = NWProtocolWebSocket.Metadata(opcode: .close)
        metadata.closeCode = .privateCode(code)
        let context = NWConnection.ContentContext(identifier: "close", metadata: [metadata])
        connection.send(content: nil, contentContext: context, completion: .idempotent)
    }
}
