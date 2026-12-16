import SwiftUI

struct MessageView: View {
    let index: UInt32
    let text: String

    var body: some View {
        HStack {
            Spacer(minLength: 40)
            Text(verbatim: text)
                .accessibilityIdentifier("message-\(index)")
                .padding(10)
                .background(RoundedRectangle(cornerRadius: 12).fill(Color.accentColor.opacity(0.2)))
        }
    }
}
