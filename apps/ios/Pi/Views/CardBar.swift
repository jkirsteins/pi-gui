import PiRemoteTypes
import SwiftUI

struct CardBar: View {
    @ObservedObject var core: CoreShell
    let card: CardView

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let subtask = card.subtask {
                Text(verbatim: subtask)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .accessibilityIdentifier("card-subtask")
            }
            Text(verbatim: card.heading)
                .font(.headline)
                .accessibilityIdentifier("card-heading")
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
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(ticked ? .accentColor : .gray)
                    .accessibilityAddTraits(ticked ? .isSelected : [])
                    .accessibilityIdentifier("card-option-\(position)")
                }
                Button(role: .cancel) {
                    core.send(.dismissCard)
                } label: {
                    Text(verbatim: card.closeLabel)
                }
                .buttonStyle(.bordered)
                .accessibilityIdentifier("card-close")
                if card.pending { ProgressView() }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal)
        .padding(.top, 10)
        .background(.bar)
        .disabled(card.pending)
    }
}
