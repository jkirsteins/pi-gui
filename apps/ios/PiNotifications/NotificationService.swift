import UserNotifications

/// Replaces a push's generic text with the sealed title and reason, when the stored pairing opens it.
final class NotificationService: UNNotificationServiceExtension {
    override func didReceive(
        _ request: UNNotificationRequest,
        withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void
    ) {
        contentHandler(NoticeOpener.content(for: request.content, pairing: Keychain.load().map { Data($0) }))
    }
}
