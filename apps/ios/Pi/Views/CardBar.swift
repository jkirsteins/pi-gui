import PiRemoteTypes
import SwiftUI

struct CardBar: View {
    @ObservedObject var core: CoreShell
    let card: CardView
    let stale: Bool
    @State private var open = true

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            HStack(alignment: .center, spacing: 0) {
                VStack(alignment: .leading, spacing: Theme.Space.xxs) {
                    if let subtask = card.subtask {
                        Text(verbatim: subtask)
                            .font(.caption)
                            .foregroundStyle(Theme.Palette.muted)
                            .accessibilityIdentifier("card-subtask")
                    }
                    Text(verbatim: card.heading)
                        .font(Theme.Font.bannerTitle)
                        .foregroundStyle(Theme.Palette.textStrong)
                        .accessibilityIdentifier("card-heading")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Button {
                    open.toggle()
                } label: {
                    Image(systemName: open ? "chevron.up" : "chevron.down").minTouchTarget()
                }
                .accessibilityLabel(open ? "Hide options" : "Show options")
                .accessibilityIdentifier("card-toggle")
                Button {
                    core.send(.dismissCard)
                } label: {
                    Image(systemName: "xmark").minTouchTarget()
                }
                .accessibilityLabel(card.closeLabel)
                .accessibilityIdentifier("card-close")
            }
            if open {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack {
                        ForEach(Array(card.options.enumerated()), id: \.offset) { position, option in
                            let ticked = card.ticked == UInt32(position)
                            Button {
                                core.send(.tickOption(index: UInt32(position)))
                            } label: {
                                HStack(spacing: 4) {
                                    if ticked { Image(systemName: "checkmark").accessibilityHidden(true) }
                                    Text(verbatim: option)
                                }
                                .minTouchTarget()
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(ticked ? .accentColor : .gray)
                            .accessibilityAddTraits(ticked ? .isSelected : [])
                            .accessibilityIdentifier("card-option-\(position)")
                        }
                        if card.pending {
                            ProgressView().accessibilityIdentifier("card-pending")
                        }
                    }
                }
                .accessibilityIdentifier("card-options")
            } else if card.pending {
                ProgressView().accessibilityIdentifier("card-pending")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(Theme.Space.sm)
        .background(RoundedRectangle(cornerRadius: Theme.Radius.lg).fill(Theme.Palette.surfaceMuted))
        .disabled(card.pending || stale)
    }
}
