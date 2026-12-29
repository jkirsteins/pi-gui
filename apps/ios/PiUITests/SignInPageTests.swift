import Network
import XCTest

/// The phone's half of an MCP sign-in. The test serves the sign-in page itself over plain HTTP, and the app's
/// test seam opens it and shows what the page reported.
@MainActor
final class SignInPageTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    private struct Redirect {
        var host = "127.0.0.1"
        var path = "/callback"
        var listening = ["127.0.0.1"]
        var background: TimeInterval?
    }

    func testTheAppCatchesTheRedirect() throws {
        let cases = [
            Redirect(),
            Redirect(host: "localhost", path: "/cb/x", listening: ["127.0.0.1", "::1"]),
            Redirect(host: "[::1]", listening: ["::1"]),
            Redirect(background: 45),
        ]
        for entry in cases {
            let port = try freePort()
            let redirect = "http://\(entry.host):\(port)\(entry.path)"
            let caught = "\(redirect)?code=c0de&state=s1"
            let (app, page) = try openPage(redirect: redirect, approve: caught)
            defer { page.cancel() }
            let approve = app.webViews.links["Approve"]
            XCTAssertTrue(approve.waitForExistence(timeout: 30), "the sign-in page shows for \(redirect)")
            if let background = entry.background {
                XCUIDevice.shared.press(.home)
                Thread.sleep(forTimeInterval: background)
                app.activate()
                XCTAssertTrue(approve.waitForExistence(timeout: 10), "the page is still open")
            }
            approve.tap()
            waitForLabel(app.staticTexts["test-sign-in-result"], equals: caught, timeout: 30)
            XCTAssertTrue(approve.waitForNonExistence(timeout: 10), "the page closes")
            assertRefused(entry.listening, port)
            app.terminate()
        }
    }

    func testClosingThePageCatchesNothing() throws {
        let port = try freePort()
        let redirect = "http://127.0.0.1:\(port)/callback"
        let (app, page) = try openPage(redirect: redirect, approve: "\(redirect)?code=c0de&state=s1")
        defer { page.cancel() }
        let approve = app.webViews.links["Approve"]
        XCTAssertTrue(approve.waitForExistence(timeout: 30), "the sign-in page shows")

        for line in ["GET /favicon.ico", "GET /callback", "POST /callback?code=c0de&state=s1"] {
            let request = "\(line) HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 0\r\n\r\n"
            XCTAssertEqual(status(port, request), "HTTP/1.1 404 Not Found", line)
        }
        let result = app.staticTexts["test-sign-in-result"]
        XCTAssertTrue(approve.exists, "the page stays open")
        XCTAssertEqual(result.label, "none")

        app.buttons["Cancel"].firstMatch.tap()
        waitForLabel(result, equals: "closed", timeout: 30)
        Thread.sleep(forTimeInterval: 2)
        XCTAssertEqual(result.label, "closed", "the page reports once")
        assertRefused(["127.0.0.1"], port)
    }

    /// Launches the app and opens the sign-in page, whose "Approve" link goes to `approve`.
    private func openPage(redirect: String, approve: String) throws -> (XCUIApplication, NWListener) {
        let link = approve.replacingOccurrences(of: "&", with: "&amp;")
        let (page, port) = try servePage(
            "<meta name=viewport content='width=device-width'><h1>Sign in</h1><a href='\(link)'>Approve</a>")
        let app = XCUIApplication()
        app.launchEnvironment["PI_TEST_SEAMS"] = "1"
        app.launchEnvironment["PI_TEST_SIGN_IN_URL"] = "http://127.0.0.1:\(port)/authorize"
        app.launchEnvironment["PI_TEST_SIGN_IN_REDIRECT"] = redirect
        app.launch()
        let open = app.buttons["test-sign-in-open"]
        XCTAssertTrue(open.waitForExistence(timeout: 20), "the sign-in seam shows")
        open.tap()
        // iOS asks before it opens the page.
        let consent = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Continue"]
        XCTAssertTrue(consent.waitForExistence(timeout: 20), "iOS asks to sign in")
        consent.tap()
        return (app, page)
    }

    private func servePage(_ body: String) throws -> (NWListener, UInt16) {
        let listener = try NWListener(using: .tcp, on: .any)
        let ready = expectation(description: "the page is served")
        listener.stateUpdateHandler = { state in
            if case .ready = state { ready.fulfill() }
        }
        listener.newConnectionHandler = { connection in
            connection.start(queue: .global())
            connection.receive(minimumIncompleteLength: 1, maximumLength: 16384) { _, _, _, _ in
                let text =
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: \(body.utf8.count)\r\n"
                    + "Connection: close\r\n\r\n\(body)"
                connection.send(content: Data(text.utf8), completion: .contentProcessed { _ in connection.cancel() })
            }
        }
        listener.start(queue: .global())
        wait(for: [ready], timeout: 10)
        return (listener, try XCTUnwrap(listener.port).rawValue)
    }

    private func freePort() throws -> UInt16 {
        var address = sockaddr_in()
        address.sin_family = sa_family_t(AF_INET)
        address.sin_addr.s_addr = inet_addr("127.0.0.1")
        var length = socklen_t(MemoryLayout<sockaddr_in>.size)
        let descriptor = socket(AF_INET, SOCK_STREAM, 0)
        defer { close(descriptor) }
        let bound = withUnsafeMutablePointer(to: &address) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                bind(descriptor, $0, length) == 0 && getsockname(descriptor, $0, &length) == 0
            }
        }
        XCTAssertTrue(bound, "a free port")
        return UInt16(bigEndian: address.sin_port)
    }

    /// A TCP connection to the simulator's loopback, or nil when it is refused.
    private func open(_ host: String, _ port: UInt16) -> Int32? {
        var hints = addrinfo()
        hints.ai_socktype = SOCK_STREAM
        hints.ai_flags = AI_NUMERICHOST
        var found: UnsafeMutablePointer<addrinfo>?
        guard getaddrinfo(host, String(port), &hints, &found) == 0, let info = found else { return nil }
        defer { freeaddrinfo(found) }
        let descriptor = socket(info.pointee.ai_family, SOCK_STREAM, 0)
        var limit = timeval(tv_sec: 5, tv_usec: 0)
        setsockopt(descriptor, SOL_SOCKET, SO_RCVTIMEO, &limit, socklen_t(MemoryLayout<timeval>.size))
        guard connect(descriptor, info.pointee.ai_addr, info.pointee.ai_addrlen) == 0 else {
            close(descriptor)
            return nil
        }
        return descriptor
    }

    /// The status line the app's listener answers `request` with.
    private func status(_ port: UInt16, _ request: String) -> String? {
        guard let descriptor = open("127.0.0.1", port) else { return nil }
        defer { close(descriptor) }
        let bytes = [UInt8](request.utf8)
        _ = send(descriptor, bytes, bytes.count, 0)
        var buffer = [UInt8](repeating: 0, count: 1024)
        let read = recv(descriptor, &buffer, buffer.count, 0)
        guard read > 0 else { return nil }
        return String(bytes: buffer[..<read], encoding: .utf8)?.components(separatedBy: "\r\n").first
    }

    private func assertRefused(_ hosts: [String], _ port: UInt16) {
        for host in hosts {
            let deadline = Date().addingTimeInterval(5)
            var refused = false
            while !refused, Date() < deadline {
                if let descriptor = open(host, port) {
                    close(descriptor)
                    Thread.sleep(forTimeInterval: 0.2)
                } else {
                    refused = true
                }
            }
            XCTAssertTrue(refused, "nothing listens on \(host):\(port)")
        }
    }
}
