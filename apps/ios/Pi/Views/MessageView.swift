import PiRemoteTypes
import SwiftUI

struct MessageView: View {
    let index: UInt32
    let kind: EntryKindView
    let text: String

    var body: some View {
        let label = Text(verbatim: text)
            .accessibilityIdentifier("message-\(index)")
        if kind == .user {
            HStack {
                Spacer(minLength: 40)
                label
                    .padding(10)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Color.accentColor.opacity(0.2)))
            }
        } else {
            label.frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
