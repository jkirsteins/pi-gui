import SwiftUI

struct StreamingMark: View {
    let index: UInt32

    var body: some View {
        ProgressView()
            .controlSize(.small)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityLabel("Writing")
            .accessibilityIdentifier("reply-streaming-\(index)")
    }
}
