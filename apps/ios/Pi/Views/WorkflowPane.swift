import PiRemoteTypes
import SwiftUI

/// The workflow board: the Workflow tab of the side panel.
struct WorkflowPane: View {
    @ObservedObject var core: CoreShell
    let board: WorkflowBoardView
    let openLead: (String) -> Void
    @State private var toggled: [UInt32: Bool] = [:]
    @State private var unfolded: Set<UInt32> = []

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.lg) {
            Text(verbatim: board.title)
                .font(.headline)
                .accessibilityIdentifier("workflow-title")
            summary
            if !board.attention.isEmpty { attention }
            ForEach(board.steps, id: \.number) { step in
                stepView(step)
            }
            if let designs = board.designs { designsView(designs) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var summary: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            Text(verbatim: board.done)
                .font(Theme.Font.rowMeta.weight(.semibold))
                .accessibilityIdentifier("workflow-done")
            ProgressView(value: Double(board.merged), total: Double(max(board.total, 1)))
            ForEach(board.counts, id: \.self) { count in
                Text(verbatim: count).font(Theme.Font.rowMeta)
            }
            Text(verbatim: board.slots)
                .font(Theme.Font.rowMeta)
                .foregroundStyle(Theme.Palette.muted)
                .accessibilityIdentifier("workflow-slots")
        }
    }

    private var attention: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            ForEach(board.attention, id: \.taskId) { item in
                Button {
                    if let lead = item.lead { openLead(lead) }
                } label: {
                    HStack(spacing: Theme.Space.sm) {
                        statusIcon(item.kind)
                        Text("\(Text(verbatim: item.text).bold())\(Text(verbatim: " - \(item.title)"))")
                            .font(Theme.Font.rowMeta)
                            .multilineTextAlignment(.leading)
                        Spacer(minLength: 0)
                    }
                    .minTouchTarget()
                }
                .buttonStyle(.plain)
                .disabled(item.lead == nil)
                .accessibilityLabel("\(item.text) - \(item.title)")
                .accessibilityIdentifier("workflow-attention-\(item.taskId)")
            }
        }
    }

    private func stepView(_ step: BoardStepView) -> some View {
        let expanded = toggled[step.number] ?? !step.complete
        return VStack(alignment: .leading, spacing: Theme.Space.xs) {
            Button {
                toggled[step.number] = !expanded
            } label: {
                VStack(alignment: .leading, spacing: Theme.Space.xs) {
                    HStack(spacing: Theme.Space.sm) {
                        if step.complete {
                            Image(systemName: "checkmark.circle.fill").foregroundStyle(Theme.Palette.success)
                        } else {
                            Text(verbatim: "\(step.number)").font(Theme.Font.rowMeta.weight(.semibold))
                        }
                        Text(verbatim: step.name).font(Theme.Font.rowTitle.weight(.semibold))
                        if let after = step.after {
                            Text(verbatim: after).font(Theme.Font.rowMeta).foregroundStyle(Theme.Palette.muted)
                        }
                        Spacer(minLength: 0)
                        Text(verbatim: step.progress).font(Theme.Font.rowMeta).foregroundStyle(Theme.Palette.muted)
                    }
                    ProgressView(value: Double(step.done), total: Double(max(step.total, 1)))
                }
                .minTouchTarget()
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(
                ([step.name] + (step.after.map { [$0] } ?? []) + [step.progress]).joined(separator: ", ")
            )
            .accessibilityValue(expanded ? "expanded" : "collapsed")
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("workflow-step-\(step.number)")
            if expanded {
                if let fold = step.fold {
                    let open = unfolded.contains(step.number)
                    Button {
                        if open { unfolded.remove(step.number) } else { unfolded.insert(step.number) }
                    } label: {
                        Text(verbatim: fold).font(Theme.Font.rowMeta).foregroundStyle(Theme.Palette.accent)
                            .minTouchTarget()
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(fold)
                    .accessibilityValue(open ? "expanded" : "collapsed")
                    .accessibilityIdentifier("workflow-done-fold-\(step.number)")
                }
                ForEach(step.rows.filter { !$0.folded || unfolded.contains(step.number) }, id: \.taskId) { row in
                    rowView(row)
                }
            }
        }
    }

    private func rowView(_ row: BoardRowView) -> some View {
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            Button {
                if let lead = row.lead { openLead(lead) }
            } label: {
                HStack(alignment: .firstTextBaseline, spacing: Theme.Space.sm) {
                    statusIcon(row.kind)
                    Text(verbatim: row.taskId).font(Theme.Font.rowMeta.weight(.medium))
                    Text(verbatim: row.title).font(Theme.Font.rowMeta).multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                    Text(verbatim: row.status)
                        .font(Theme.Font.rowMeta)
                        .foregroundStyle(Theme.Palette.muted)
                        .multilineTextAlignment(.trailing)
                }
                .minTouchTarget()
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(row.taskId) \(row.title)")
            .accessibilityValue(row.status)
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("workflow-row-\(row.taskId)")
            .disabled(row.lead == nil)
            if let error = row.error {
                Text(verbatim: error)
                    .font(Theme.Font.rowMeta)
                    .foregroundStyle(Theme.Palette.error)
                    .accessibilityIdentifier("workflow-error-\(row.taskId)")
            }
        }
    }

    private func designsView(_ designs: BoardDesignsView) -> some View {
        VStack(alignment: .leading, spacing: Theme.Space.md) {
            Text(verbatim: designs.heading).font(Theme.Font.rowTitle.weight(.semibold))
            ForEach(Array(designs.approvals.enumerated()), id: \.offset) { _, approval in
                VStack(alignment: .leading, spacing: Theme.Space.xs) {
                    Text(verbatim: approval.title).bold()
                    BlocksView(blocks: approval.blocks, imageHeight: 240)
                }
            }
            if let button = designs.button {
                Button(button) { core.send(.approveDesigns) }
                    .buttonStyle(.borderedProminent)
                    .disabled(designs.approving)
                    .minTouchTarget()
                    .accessibilityIdentifier("workflow-approve")
            }
            if designs.approving {
                ProgressView("Approving...")
            }
            if let error = designs.error {
                Text(verbatim: error)
                    .font(Theme.Font.rowMeta)
                    .foregroundStyle(Theme.Palette.error)
                    .accessibilityIdentifier("workflow-approve-error")
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("workflow-designs")
    }

    @ViewBuilder
    private func statusIcon(_ kind: BoardKindView) -> some View {
        switch kind {
        case .done:
            Image(systemName: "checkmark.circle.fill").foregroundStyle(Theme.Palette.success)
        case .failed:
            Image(systemName: "xmark.circle.fill").foregroundStyle(Theme.Palette.error)
        case .needsYou:
            Image(systemName: "circle.inset.filled").foregroundStyle(Theme.Palette.warning)
        case .running:
            Image(systemName: "circle.dotted").foregroundStyle(Theme.Palette.success)
        case .queued:
            Image(systemName: "circle.dashed").foregroundStyle(Theme.Palette.mutedStrong)
        case .waiting:
            Image(systemName: "circle").foregroundStyle(Theme.Palette.mutedSoft)
        }
    }
}
