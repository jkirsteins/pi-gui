import PiRemoteTypes
import SwiftUI

/// A message that waits for a connection, drawn like a sent one with what happens to it below.
struct WaitingRow: View {
    @ObservedObject var core: CoreShell
    let message: WaitingMessageView

    var body: some View {
        HStack {
            Spacer(minLength: Theme.Space.xl * 2)
            VStack(alignment: .trailing, spacing: Theme.Space.xs) {
                VStack(alignment: .leading, spacing: Theme.Space.sm) {
                    ForEach(Array(message.attachments.enumerated()), id: \.offset) { _, name in
                        Label(name, systemImage: "paperclip")
                            .font(Theme.Font.meta)
                            .foregroundStyle(Theme.Palette.mutedStrong)
                    }
                    if !message.text.isEmpty {
                        Text(verbatim: message.text)
                            .foregroundStyle(Theme.Palette.text)
                            .accessibilityIdentifier("waiting-text")
                    }
                }
                .padding(.horizontal, Theme.Space.lg)
                .padding(.vertical, Theme.Space.md)
                .background(RoundedRectangle(cornerRadius: Theme.Radius.xl).fill(Theme.Palette.accent.opacity(0.08)))
                .overlay(
                    RoundedRectangle(cornerRadius: Theme.Radius.xl)
                        .stroke(Theme.Palette.accent.opacity(0.4), style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
                HStack(spacing: Theme.Space.sm) {
                    Text(verbatim: message.label)
                        .font(Theme.Font.meta)
                        .foregroundStyle(Theme.Palette.muted)
                        .accessibilityIdentifier("waiting-label")
                    if message.canCancel {
                        Button("Cancel") { core.send(.cancelWaiting(id: message.id)) }
                            .font(.footnote)
                            .minTouchTarget()
                            .accessibilityIdentifier("waiting-cancel")
                    }
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("waiting-message")
    }
}
