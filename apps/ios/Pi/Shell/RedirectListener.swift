import Foundation
import Network

/// Catches the redirect of a sign-in page on this phone's own loopback address. The URL holds an
/// authorization code, so nothing here logs.
@MainActor
final class RedirectListener {
    private let expected: URLComponents
    private let port: NWEndpoint.Port
    private let hosts: [NWEndpoint.Host]
    private let onCaught: (String) -> Void
    private var listeners: [NWListener] = []

    init?(redirect: String, onCaught: @escaping (String) -> Void) {
        guard let expected = URLComponents(string: redirect), let host = expected.host,
            let number = expected.port.flatMap(UInt16.init(exactly:)), let port = NWEndpoint.Port(rawValue: number)
        else { return nil }
        switch host {
        case "localhost": hosts = [.ipv4(.loopback), .ipv6(.loopback)]
        case "127.0.0.1": hosts = [.ipv4(.loopback)]
        case "[::1]", "::1": hosts = [.ipv6(.loopback)]
        default: return nil
        }
        self.expected = expected
        self.port = port
        self.onCaught = onCaught
    }

    /// Listens, or listens anew: iOS drops a listener of an app that was in the background.
    func start() {
        stop()
        for host in hosts {
            let parameters = NWParameters.tcp
            parameters.requiredLocalEndpoint = .hostPort(host: host, port: port)
            parameters.allowLocalEndpointReuse = true
            guard let listener = try? NWListener(using: parameters) else { continue }
            listener.stateUpdateHandler = { [weak self, weak listener] state in
                guard case .failed = state else { return }
                Task { @MainActor in
                    // The port is still held for a moment after a cancel.
                    try? await Task.sleep(for: .milliseconds(300))
                    if let self, self.listeners.contains(where: { $0 === listener }) { self.start() }
                }
            }
            listener.newConnectionHandler = { [weak self] connection in
                MainActor.assumeIsolated {
                    connection.start(queue: .main)
                    self?.read(connection, Data())
                }
            }
            listener.start(queue: .main)
            listeners.append(listener)
        }
    }

    func stop() {
        for listener in listeners { listener.cancel() }
        listeners = []
    }

    private func read(_ connection: NWConnection, _ soFar: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] data, _, done, error in
            MainActor.assumeIsolated {
                let all = soFar + (data ?? Data())
                // The page can try HTTPS first; only a TLS hello refused at once makes it fall back to HTTP.
                if all.first == 0x16 {
                    connection.forceCancel()
                } else if let end = all.range(of: Data("\r\n".utf8)) {
                    self?.answer(connection, String(bytes: all[..<end.lowerBound], encoding: .utf8) ?? "")
                } else if done || error != nil || all.count > 16384 {
                    connection.cancel()
                } else {
                    self?.read(connection, all)
                }
            }
        }
    }

    private func answer(_ connection: NWConnection, _ requestLine: String) {
        guard let redirect = redirect(of: requestLine) else {
            reply(connection, "404 Not Found", "")
            return
        }
        reply(connection, "200 OK", "Return to pi.")
        onCaught(redirect)
    }

    /// The full redirect URL, when the request is a GET of exactly the redirect's path with a sign-in's answer.
    private func redirect(of requestLine: String) -> String? {
        let parts = requestLine.split(separator: " ")
        guard parts.count == 3, parts[0] == "GET", parts[1].hasPrefix("/"),
            let target = URLComponents(string: "http://loopback\(parts[1])"),
            target.percentEncodedPath == (expected.percentEncodedPath.isEmpty ? "/" : expected.percentEncodedPath)
        else { return nil }
        let names = Set((target.queryItems ?? []).map(\.name))
        guard names.contains("state"), names.contains("code") || names.contains("error") else { return nil }
        var redirect = expected
        redirect.percentEncodedQuery = target.percentEncodedQuery
        return redirect.string
    }

    private func reply(_ connection: NWConnection, _ status: String, _ body: String) {
        let text =
            "HTTP/1.1 \(status)\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: \(body.utf8.count)\r\n"
            + "Connection: close\r\n\r\n\(body)"
        connection.send(content: Data(text.utf8), completion: .contentProcessed { _ in connection.cancel() })
    }
}
