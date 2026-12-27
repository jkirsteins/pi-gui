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
                    if let from = card.from {
                        Text(verbatim: from)
                            .font(.caption)
                            .foregroundStyle(Theme.Palette.muted)
                            .accessibilityIdentifier("card-from")
                    }
                    Text(verbatim: card.heading)
                        .font(Theme.Font.bannerTitle)
                        .foregroundStyle(Theme.Palette.textStrong)
                        .accessibilityIdentifier("card-heading")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if card.pending { ProgressView().accessibilityIdentifier("card-pending") }
                if card.context != nil {
                    Button {
                        core.send(.showCardContext)
                    } label: {
                        Label("Show context", systemImage: "text.alignleft")
                            .labelStyle(.iconOnly)
                            .minTouchTarget()
                    }
                    .accessibilityLabel("Show context")
                    .accessibilityIdentifier("card-context")
                }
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
                options
                    .accessibilityElement(children: .contain)
                    .accessibilityIdentifier("card-options")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(Theme.Space.sm)
        .background(RoundedRectangle(cornerRadius: Theme.Radius.lg).fill(Theme.Palette.surfaceMuted))
        .disabled(card.pending || stale)
    }

    private var options: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xxs) {
            ForEach(Array(card.options.enumerated()), id: \.offset) { position, option in
                let ticked = card.ticked == UInt32(position)
                Button {
                    core.send(.tickOption(index: UInt32(position)))
                } label: {
                    HStack(spacing: 10) {
                        RoundedRectangle(cornerRadius: 4)
                            .stroke(Theme.Palette.muted, lineWidth: 1.5)
                            .background(
                                RoundedRectangle(cornerRadius: 4).fill(ticked ? Theme.Palette.textStrong : Color.clear)
                            )
                            .overlay {
                                if ticked {
                                    Image(systemName: "checkmark")
                                        .font(.system(size: 9, weight: .bold))
                                        .foregroundStyle(Color.white)
                                }
                            }
                            .frame(width: 16, height: 16)
                        Text(verbatim: option)
                            .foregroundStyle(Theme.Palette.text)
                        Spacer(minLength: 0)
                    }
                    .padding(Theme.Space.sm)
                    .overlay {
                        if ticked {
                            RoundedRectangle(cornerRadius: Theme.Radius.md).stroke(Theme.Palette.line, lineWidth: 1)
                        }
                    }
                    .frame(maxWidth: .infinity, minHeight: Theme.Touch.target, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityValue(ticked ? "checked" : "unchecked")
                .accessibilityAddTraits(ticked ? .isSelected : [])
                .accessibilityIdentifier("card-option-\(position)")
            }
        }
    }
}
