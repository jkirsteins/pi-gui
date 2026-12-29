import UserNotifications

/// Replaces a push's generic text with the sealed title and reason, when the stored pairing opens it.
final class NotificationService: UNNotificationServiceExtension {
    override func didReceive(
        _ request: UNNotificationRequest,
        withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void
    ) {
        let prepared = NoticeOpener.prepare(request.content, pairing: Keychain.load().map { Data($0) })
        guard let category = prepared.category else {
            contentHandler(prepared.content)
            return
        }
        nonisolated(unsafe) let content = prepared.content
        nonisolated(unsafe) let handler = contentHandler
        NoticeOpener.register(category) { handler(content) }
    }
}
