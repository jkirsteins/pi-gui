import PiRemoteTypes
import SwiftUI

/// A message that the desktop does not have yet, on its way or waiting for a connection.
struct WaitingRow: View {
    @ObservedObject var core: CoreShell
    let message: WaitingMessageView

    var body: some View {
        UnsentRow(prefix: "waiting", text: message.text, attachments: message.attachments) {
            Text(verbatim: message.label)
                .font(Theme.Font.meta)
                .foregroundStyle(Theme.Palette.muted)
                .accessibilityIdentifier("waiting-label")
            if message.canCancel {
                UnsentAction(title: "Cancel", id: "waiting-cancel") { core.send(.cancelWaiting(id: message.id)) }
            }
        }
    }
}

/// A message that the desktop did not take, with why and what to do with it.
struct FailedRow: View {
    @ObservedObject var core: CoreShell
    let message: FailedMessageView

    var body: some View {
        UnsentRow(prefix: "failed", text: message.text, attachments: message.attachments) {
            VStack(alignment: .trailing, spacing: Theme.Space.xs) {
                Group {
                    Text("Failed to send")
                        .accessibilityIdentifier("failed-label")
                    Text(verbatim: message.reason)
                        .multilineTextAlignment(.trailing)
                        .accessibilityIdentifier("failed-reason")
                }
                .font(Theme.Font.meta)
                .foregroundStyle(Theme.Palette.error)
                HStack(spacing: Theme.Space.sm) {
                    if message.canRetry {
                        UnsentAction(title: "Retry", id: "failed-retry") { core.send(.retryFailed(id: message.id)) }
                    }
                    if message.canEdit {
                        UnsentAction(title: "Edit", id: "failed-edit") { core.send(.editFailed(id: message.id)) }
                    }
                }
            }
        }
    }
}

private struct UnsentAction: View {
    let title: String
    let id: String
    let action: () -> Void

    var body: some View {
        Button(title, action: action)
            .font(.footnote)
            .minTouchTarget()
            .accessibilityIdentifier(id)
    }
}

/// An own message drawn like a sent one, with what happens to it below.
private struct UnsentRow<Status: View>: View {
    let prefix: String
    let text: String
    let attachments: [String]
    @ViewBuilder let status: Status

    var body: some View {
        HStack {
            Spacer(minLength: Theme.Space.xl * 2)
            VStack(alignment: .trailing, spacing: Theme.Space.xs) {
                VStack(alignment: .leading, spacing: Theme.Space.sm) {
                    ForEach(Array(attachments.enumerated()), id: \.offset) { _, name in
                        Label(name, systemImage: "paperclip")
                            .font(Theme.Font.meta)
                            .foregroundStyle(Theme.Palette.mutedStrong)
                    }
                    if !text.isEmpty {
                        Text(verbatim: text)
                            .foregroundStyle(Theme.Palette.text)
                            .accessibilityIdentifier("\(prefix)-text")
                    }
                }
                .padding(.horizontal, Theme.Space.lg)
                .padding(.vertical, Theme.Space.md)
                .background(RoundedRectangle(cornerRadius: Theme.Radius.xl).fill(Theme.Palette.accent.opacity(0.08)))
                .overlay(
                    RoundedRectangle(cornerRadius: Theme.Radius.xl)
                        .stroke(Theme.Palette.accent.opacity(0.4), style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
                HStack(spacing: Theme.Space.sm) {
                    status
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("\(prefix)-message")
    }
}
