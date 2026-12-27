import PiRemoteTypes
import SwiftUI

enum SidePanelTab {
    case intent
    case workflow
}

/// The thread's side panel: Intent first, and Workflow in a workflow thread. It reads the core's
/// current view, so it follows live changes.
struct SidePanelSheet: View {
    @ObservedObject var core: CoreShell
    @Binding var isPresented: Bool
    @State private var tab: SidePanelTab?

    private var board: WorkflowBoardView? { core.view.thread?.workflow }

    private var shown: SidePanelTab {
        tab == .workflow && board != nil ? .workflow : .intent
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                tabRow
                ScrollView {
                    VStack(alignment: .leading) {
                        if shown == .workflow, let board {
                            WorkflowPane(core: core, board: board, openLead: openLead)
                        } else if let intent = core.view.thread?.intent {
                            IntentPane(intent: intent)
                        }
                    }
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .background(Theme.Palette.main)
            .navigationTitle(shown == .workflow ? "Workflow" : "Intent")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { isPresented = false }
                        .accessibilityIdentifier("side-panel-done")
                }
            }
        }
        .accessibilityIdentifier("side-panel-sheet")
        .onAppear {
            if tab == nil { tab = board != nil ? .workflow : .intent }
        }
    }

    private func openLead(_ id: String) {
        isPresented = false
        core.send(.openThread(thread: id))
    }

    private var tabRow: some View {
        HStack(spacing: Theme.Space.sm) {
            tabButton("Intent", .intent, id: "side-panel-tab-intent")
            if board != nil {
                tabButton("Workflow", .workflow, id: "side-panel-tab-workflow")
            }
            Spacer()
        }
        .padding(.horizontal)
        .padding(.vertical, Theme.Space.sm)
    }

    private func tabButton(_ title: String, _ value: SidePanelTab, id: String) -> some View {
        let selected = shown == value
        return Button(title) { tab = value }
            .font(Theme.Font.rowMeta.weight(.medium))
            .foregroundStyle(selected ? Theme.Palette.textStrong : Theme.Palette.muted)
            .padding(.horizontal, Theme.Space.lg)
            .minTouchTarget()
            .background(selected ? Theme.Palette.surfaceMuted : Color.clear, in: Capsule())
            .accessibilityAddTraits(selected ? .isSelected : [])
            .accessibilityIdentifier(id)
    }
}
