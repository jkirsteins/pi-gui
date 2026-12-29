import AuthenticationServices
import PiRemoteTypes
import UIKit

/// One sign-in page inside the app, with the listener that catches its redirect. It reports exactly one
/// result, and it listens only while the page is open. Make a new one for each page.
@MainActor
final class SignInPage: NSObject, ASWebAuthenticationPresentationContextProviding {
    private var session: ASWebAuthenticationSession?
    private var listener: RedirectListener?
    private var report: ((SignInPageOutput) -> Void)?
    private var foreground: (any NSObjectProtocol)?

    func open(url: String, redirect: String, report: @escaping (SignInPageOutput) -> Void) {
        self.report = report
        let caught = { [weak self] (redirect: String) in
            self?.finish(.caught(redirect: redirect))
            return
        }
        guard let link = URL(string: url), ["http", "https"].contains(link.scheme),
            let listener = RedirectListener(redirect: redirect, onCaught: caught)
        else {
            finish(.failed)
            return
        }
        self.listener = listener
        listener.start()
        foreground = NotificationCenter.default.addObserver(
            forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.listener?.start() }
        }
        // The redirect goes to loopback, so the callback scheme is never used.
        let session = ASWebAuthenticationSession(url: link, callback: .customScheme("me.kirsteins.pi")) {
            @Sendable [weak self] _, error in
            let closed = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
            Task { @MainActor in self?.finish(closed ? .closed : .failed) }
        }
        session.presentationContextProvider = self
        self.session = session
        if !session.start() { finish(.failed) }
    }

    func close() {
        finish(.closed)
    }

    private func finish(_ output: SignInPageOutput) {
        guard let report else { return }
        self.report = nil
        if let foreground { NotificationCenter.default.removeObserver(foreground) }
        foreground = nil
        listener?.stop()
        listener = nil
        session?.cancel()
        session = nil
        report(output)
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.compactMap(\.keyWindow).first ?? ASPresentationAnchor(windowScene: scenes[0])
    }
}
