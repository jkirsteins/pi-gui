import PiRemoteTypes
import SwiftUI

enum SidePanelTab {
    case intent
    case workflow
    case decisions
}

/// The thread's side panel: Intent first, Workflow in a workflow thread, and Decisions in a thread
/// that has them. It reads the core's current view, so it follows live changes.
struct SidePanelSheet: View {
    @ObservedObject var core: CoreShell
    @Binding var isPresented: Bool
    @State private var tab: SidePanelTab?

    private var board: WorkflowBoardView? { core.view.thread?.workflow }

    private var canDecide: Bool { core.view.thread?.canDecide == true }

    private var shown: SidePanelTab {
        switch tab {
        case .workflow where board != nil: .workflow
        case .decisions where canDecide: .decisions
        default: .intent
        }
    }

    private var title: String {
        switch shown {
        case .intent: "Intent"
        case .workflow: "Workflow"
        case .decisions: "Decisions"
        }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                tabRow
                ScrollView {
                    VStack(alignment: .leading) {
                        if shown == .workflow, let board {
                            WorkflowPane(core: core, board: board, openLead: openLead)
                        } else if shown == .decisions {
                            if let sheet = core.view.decisions, !sheet.project {
                                DecisionRows(core: core, sheet: sheet)
                            }
                        } else if let intent = core.view.thread?.intent {
                            IntentPane(intent: intent)
                        }
                    }
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .background(Theme.Palette.main)
            .navigationTitle(title)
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
        // The core holds the thread's decisions only while the Decisions tab shows.
        .onChange(of: shown) { old, new in
            if new == .decisions {
                core.send(.openThreadDecisions)
            } else if old == .decisions {
                core.send(.closeDecisions)
            }
        }
        .onDisappear {
            if core.view.decisions?.project == false { core.send(.closeDecisions) }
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
            if canDecide {
                tabButton("Decisions", .decisions, id: "side-panel-tab-decisions")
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
