import PiRemoteTypes
import SwiftUI

/// What the open thread is trying to achieve. It reads the core's current view, so it follows live changes.
struct IntentSheet: View {
    @ObservedObject var core: CoreShell
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.Space.md) {
                    if let intent = core.view.thread?.intent {
                        if let note = intent.note {
                            Text(verbatim: note)
                                .font(Theme.Font.meta)
                                .foregroundStyle(Theme.Palette.muted)
                                .accessibilityIdentifier("intent-note")
                        }
                        BlocksView(blocks: intent.blocks, imageHeight: 240)
                    }
                }
                .padding()
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .background(Theme.Palette.main)
            .navigationTitle("Intent")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                        .accessibilityIdentifier("intent-done")
                }
            }
        }
        .accessibilityIdentifier("intent-sheet")
    }
}
