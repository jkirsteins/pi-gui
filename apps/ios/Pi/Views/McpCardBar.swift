import PiRemoteTypes
import SwiftUI

/// The card of an MCP server that the thread's run waits for.
struct McpCardBar: View {
    @ObservedObject var core: CoreShell
    let card: McpCardView
    let stale: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            HStack(spacing: Theme.Space.sm) {
                Text(verbatim: card.heading)
                    .font(Theme.Font.bannerTitle)
                    .foregroundStyle(Theme.Palette.textStrong)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityIdentifier("mcp-card-heading")
                if card.pending { ProgressView().accessibilityIdentifier("mcp-card-pending") }
            }
            if let status = card.status {
                Text(verbatim: status)
                    .font(Theme.Font.rowMeta)
                    .foregroundStyle(Theme.Palette.muted)
                    .accessibilityIdentifier("mcp-card-status")
            }
            if let message = card.message {
                Text(verbatim: message)
                    .font(Theme.Font.rowMeta)
                    .foregroundStyle(Theme.Palette.text)
                    .accessibilityIdentifier("mcp-card-message")
            }
            HStack(spacing: Theme.Space.sm) {
                if let label = card.signInLabel {
                    button(label, "mcp-card-sign-in", .mcpSignIn)
                        .buttonStyle(.borderedProminent)
                }
                if card.canCheckAgain {
                    button("Check again", "mcp-card-check-again", .mcpCheckAgain)
                        .buttonStyle(.borderedProminent)
                }
                button(card.skipLabel, "mcp-card-skip", .mcpSkip)
                    .buttonStyle(.bordered)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(Theme.Space.sm)
        .background(RoundedRectangle(cornerRadius: Theme.Radius.lg).fill(Theme.Palette.surfaceMuted))
        .disabled(card.pending || stale)
    }

    private func button(_ label: String, _ identifier: String, _ event: Event) -> some View {
        Button {
            core.send(event)
        } label: {
            Text(verbatim: label).minTouchTarget()
        }
        .accessibilityIdentifier(identifier)
    }
}
