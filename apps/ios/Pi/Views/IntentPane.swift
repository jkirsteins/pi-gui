import PiRemoteTypes
import SwiftUI

/// What the open thread is trying to achieve: the Intent tab of the side panel.
struct IntentPane: View {
    let intent: IntentView

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.md) {
            if let note = intent.note {
                Text(verbatim: note)
                    .font(Theme.Font.meta)
                    .foregroundStyle(Theme.Palette.muted)
                    .accessibilityIdentifier("intent-note")
            }
            BlocksView(blocks: intent.blocks, imageHeight: 240)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("intent-pane")
    }
}
