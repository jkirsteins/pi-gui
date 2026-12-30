import PiRemoteTypes
import SwiftUI

struct QueuedMessages: View {
    @ObservedObject var core: CoreShell
    let items: [QueuedItemView]
    let editing: Bool
    @Binding var draft: String

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            if editing {
                HStack {
                    Text(verbatim: "Editing queued message")
                        .font(.footnote)
                        .foregroundStyle(Theme.Palette.mutedStrong)
                        .accessibilityIdentifier("queued-editing")
                    Spacer(minLength: 0)
                    Button("Cancel") { core.send(.cancelQueuedEdit) }
                        .font(.footnote)
                        .minTouchTarget()
                        .accessibilityIdentifier("queued-edit-cancel")
                }
            }
            ForEach(items, id: \.id) { item in
                row(item)
            }
        }
        .padding(.horizontal, Theme.Space.md)
        .padding(.vertical, Theme.Space.xs)
        .background(Theme.Palette.main)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("queued-messages")
    }

    private func row(_ item: QueuedItemView) -> some View {
        HStack(spacing: Theme.Space.xs) {
            VStack(alignment: .leading, spacing: Theme.Space.xxs) {
                Text(verbatim: item.text)
                    .font(.footnote)
                    .foregroundStyle(Theme.Palette.textStrong)
                    .lineLimit(2)
                    .accessibilityIdentifier("queued-\(item.id)-text")
                if item.attachments > 0 {
                    Text(verbatim: item.attachments == 1 ? "1 attachment" : "\(item.attachments) attachments")
                        .font(Theme.Font.meta)
                        .foregroundStyle(Theme.Palette.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if item.canSteer {
                Button("Steer") { core.send(.steerQueued(message: item.id)) }
                    .font(.footnote)
                    .minTouchTarget()
                    .accessibilityIdentifier("queued-\(item.id)-steer")
            }
            if item.canEdit {
                Button("Edit") { core.send(.editQueued(message: item.id, draft: draft)) }
                    .font(.footnote)
                    .minTouchTarget()
                    .accessibilityIdentifier("queued-\(item.id)-edit")
            }
            if item.canDelete {
                Button("Delete") { core.send(.removeQueued(message: item.id)) }
                    .font(.footnote)
                    .minTouchTarget()
                    .accessibilityIdentifier("queued-\(item.id)-delete")
            }
        }
        .padding(.horizontal, Theme.Space.sm)
        .background(
            RoundedRectangle(cornerRadius: Theme.Radius.lg)
                .fill(item.editing ? Theme.Palette.surface : Theme.Palette.surfaceMuted)
        )
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("queued-\(item.id)")
    }
}
