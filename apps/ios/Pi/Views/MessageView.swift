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
            .padding(.horizontal, Theme.Space.lg)
            .padding(.vertical, Theme.Space.md)
            .background(RoundedRectangle(cornerRadius: Theme.Radius.xl).fill(Theme.Palette.surfaceMuted))
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("message-\(index)")
        }
    }
}
