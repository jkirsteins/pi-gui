import PiRemoteTypes
import SwiftUI

struct MessageView: View {
    let index: UInt32
    let blocks: [BlockView]
    let attachments: [AttachmentView]

    var body: some View {
        HStack {
            Spacer(minLength: Theme.Space.xl * 2)
            VStack(alignment: .leading, spacing: Theme.Space.sm) {
                if !attachments.isEmpty {
                    LazyVGrid(
                        columns: [GridItem(.adaptive(minimum: 88), spacing: Theme.Space.sm, alignment: .leading)],
                        alignment: .leading, spacing: Theme.Space.sm
                    ) {
                        ForEach(attachments, id: \.key) { attachment in
                            TranscriptImage(
                                key: attachment.key, alt: attachment.name, source: attachment.name, thumbnail: 88)
                        }
                    }
                }
                BlocksView(blocks: blocks)
            }
            .environment(\.imageEntry, index)
            .padding(.horizontal, Theme.Space.lg)
            .padding(.vertical, Theme.Space.md)
            .background(RoundedRectangle(cornerRadius: Theme.Radius.xl).fill(Theme.Palette.accent.opacity(0.16)))
            .shadow(color: .black.opacity(0.08), radius: 8, x: 0, y: 2)
            .transition(.move(edge: .bottom).combined(with: .opacity))
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("message-\(index)")
        }
    }
}
