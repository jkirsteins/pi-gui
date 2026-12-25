import Foundation
import PiRemoteTypes

enum QuietMarkText {
    static func label(
        _ indicator: ThreadIndicatorView, wakesAt: String?, now: Date = Date(),
        locale: Locale = .current, timeZone: TimeZone = .current
    ) -> String? {
        let time = wakesAt.flatMap { wakeTime($0, now: now, locale: locale, timeZone: timeZone) }
        switch indicator {
        case .ciWaiting:
            return time.map { "Waiting for CI checks - next check \($0)" } ?? "Waiting for CI checks"
        case .ciWaitingRolledUp:
            return "Waiting for CI checks in subthreads"
        case .sleeping:
            return time.map { "Sleeping - wakes \($0)" } ?? "Sleeping"
        case .sleepingRolledUp:
            return time.map { "Sleeping in subthreads - wakes \($0)" } ?? "Sleeping in subthreads"
        default:
            return nil
        }
    }

    private static func wakeTime(_ text: String, now: Date, locale: Locale, timeZone: TimeZone) -> String? {
        guard let date = parse(text) else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let formatter = DateFormatter()
        formatter.locale = locale
        formatter.timeZone = timeZone
        formatter.setLocalizedDateFormatFromTemplate(calendar.isDate(date, inSameDayAs: now) ? "jmm" : "MMMdjmm")
        return formatter.string(from: date)
    }

    private static func parse(_ text: String) -> Date? {
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = withFraction.date(from: text) { return date }
        let plain = ISO8601DateFormatter()
        plain.formatOptions = [.withInternetDateTime]
        return plain.date(from: text)
    }
}
