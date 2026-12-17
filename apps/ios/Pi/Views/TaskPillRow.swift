import PiRemoteTypes
import SwiftUI

struct TaskPillRow: View {
    @ObservedObject var core: CoreShell
    let pills: [PillView]

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Theme.Space.sm) {
                ForEach(pills, id: \.id) { pill in
                    Button {
                        core.send(.openThread(thread: pill.id))
                    } label: {
                        HStack(spacing: Theme.Space.xs) {
                            mark(pill.indicator)
                            Text(verbatim: pill.label)
                                .font(Theme.Font.rowMeta)
                                .lineLimit(1)
                        }
                        .padding(.horizontal, Theme.Space.md)
                        .padding(.vertical, Theme.Space.xs)
                        .foregroundStyle(pill.selected ? Theme.Palette.textStrong : Theme.Palette.muted)
                        .background(pill.selected ? Theme.Palette.surfaceMuted : Color.clear, in: Capsule())
                        .overlay(
                            Capsule().stroke(
                                pill.selected ? Theme.Palette.lineStrong : Theme.Palette.line, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(Text(verbatim: pill.label))
                    .accessibilityValue(Self.value(pill.indicator))
                    .accessibilityAddTraits(pill.selected ? .isSelected : [])
                    .accessibilityIdentifier("pill-\(pill.id)")
                }
            }
            .padding(.horizontal)
            .padding(.vertical, Theme.Space.sm)
        }
        .background(Theme.Palette.main)
    }

    private static func value(_ indicator: ThreadIndicatorView) -> String {
        switch indicator {
        case .running: "running"
        case .runningRolledUp: "running-rolled-up"
        case .waiting: "waiting"
        case .ready: "ready"
        case .failed: "failed"
        case .none: "none"
        }
    }

    @ViewBuilder
    private func mark(_ indicator: ThreadIndicatorView) -> some View {
        switch indicator {
        case .running:
            RunningSpinner()
        case .runningRolledUp:
            RunningSpinner(color: Theme.Palette.mutedStrong)
        case .waiting:
            Circle().fill(Theme.Palette.warning).frame(width: 8, height: 8)
        case .failed:
            Circle().fill(Theme.Palette.error).frame(width: 8, height: 8)
        case .none, .ready:
            EmptyView()
        }
    }
}

struct ReadOnlyBox: View {
    @ObservedObject var core: CoreShell
    let readOnly: ReadOnlyView
    let card: CardView?
    let stale: Bool

    var body: some View {
        VStack(spacing: Theme.Space.sm) {
            if let card {
                CardBar(core: core, card: card, stale: stale)
                    .id(card.id)
                if card.ticked != nil {
                    Button("Send") { core.send(.send(text: "")) }
                        .buttonStyle(.borderedProminent)
                        .disabled(card.pending || stale)
                        .accessibilityIdentifier("send")
                }
            }
            Text(verbatim: readOnly.notice)
                .font(Theme.Font.rowMeta)
                .foregroundStyle(Theme.Palette.muted)
                .multilineTextAlignment(.center)
                .accessibilityIdentifier("read-only-notice")
            Button("Chat with Lead") {
                core.send(.openThread(thread: readOnly.lead))
            }
            .buttonStyle(.bordered)
            .accessibilityIdentifier("chat-with-lead")
        }
        .frame(maxWidth: .infinity)
        .padding()
        .background(.bar)
    }
}
