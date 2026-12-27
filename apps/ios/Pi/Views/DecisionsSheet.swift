import PiRemoteTypes
import SwiftUI

/// The Lead decisions of a project: one row per decision type.
struct DecisionsSheet: View {
    @ObservedObject var core: CoreShell
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading) {
                    if let sheet = core.view.decisions {
                        DecisionRows(core: core, sheet: sheet)
                    }
                }
                .padding()
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .background(Theme.Palette.main)
            .navigationTitle("Lead decisions")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                        .accessibilityIdentifier("decisions-done")
                }
            }
        }
        .accessibilityIdentifier("decisions-sheet")
    }
}

/// The open decisions of a thread or a project: loading, the error, and one row per decision type.
struct DecisionRows: View {
    @ObservedObject var core: CoreShell
    let sheet: DecisionsView

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.md) {
            if sheet.loading {
                ProgressView().accessibilityIdentifier("decisions-loading")
            }
            if let error = sheet.error {
                Text(verbatim: error)
                    .font(Theme.Font.meta)
                    .foregroundStyle(Theme.Palette.error)
                    .accessibilityIdentifier("decisions-error")
            }
            ForEach(sheet.rows, id: \.decisionType) { row in
                DecisionRow(core: core, row: row, project: sheet.project, busy: sheet.pending)
            }
        }
    }
}

private struct DecisionRow: View {
    @ObservedObject var core: CoreShell
    let row: DecisionRowView
    let project: Bool
    let busy: Bool

    private var valueLabel: String { row.value == .lead ? "Lead decides" : "Ask me" }

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            HStack(spacing: Theme.Space.sm) {
                Text(verbatim: row.label)
                    .font(Theme.Font.rowTitle)
                    .foregroundStyle(Theme.Palette.textStrong)
                if row.pinned {
                    Text("Pinned")
                        .font(Theme.Font.badge)
                        .foregroundStyle(Theme.Palette.muted)
                        .accessibilityIdentifier("decision-pinned-\(row.decisionType)")
                }
            }
            Text(verbatim: valueLabel)
                .font(Theme.Font.meta)
                .foregroundStyle(Theme.Palette.muted)
                .accessibilityIdentifier("decision-value-\(row.decisionType)")
            HStack(spacing: Theme.Space.sm) {
                pick("Ask me", value: "ask", selected: row.value == .ask)
                pick("Lead decides", value: "lead", selected: row.value == .lead)
                if row.pinned && !project {
                    Button("Use project default") { choose("default") }
                        .buttonStyle(.bordered)
                        .disabled(busy)
                        .accessibilityIdentifier("decision-pick-\(row.decisionType)-default")
                }
            }
        }
        .padding(Theme.Space.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: Theme.Radius.lg).fill(Theme.Palette.surfaceMuted))
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("decision-row-\(row.decisionType)")
    }

    @ViewBuilder
    private func pick(_ title: String, value: String, selected: Bool) -> some View {
        let button = Button(title) { choose(value) }
            .disabled(busy)
            .accessibilityIdentifier("decision-pick-\(row.decisionType)-\(value)")
        if selected {
            button.buttonStyle(.borderedProminent)
        } else {
            button.buttonStyle(.bordered)
        }
    }

    private func choose(_ value: String) {
        core.send(
            project
                ? .setDecisionDefault(decisionType: row.decisionType, value: value)
                : .setDecision(decisionType: row.decisionType, value: value))
    }
}
