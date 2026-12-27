import SwiftUI

/// A decision a lead made itself: who decided, which decision, and what, why, cost and impact.
struct DecisionEntryView: View {
    let index: UInt32
    let decidedBy: String
    let label: String
    let subtask: String?
    let lines: [(name: String, text: String)]

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            HStack(spacing: Theme.Space.sm) {
                Text(verbatim: decidedBy)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Theme.Palette.textStrong)
                Text(verbatim: label)
                    .font(Theme.Font.meta)
                    .foregroundStyle(Theme.Palette.muted)
                if let subtask {
                    Text(verbatim: subtask)
                        .font(Theme.Font.meta)
                        .foregroundStyle(Theme.Palette.muted)
                }
            }
            ForEach(lines, id: \.name) { line in
                let name = Text(verbatim: "\(line.name): ").bold().foregroundStyle(Theme.Palette.muted)
                let text = Text(verbatim: line.text).foregroundStyle(Theme.Palette.text)
                Text("\(name)\(text)")
                    .font(Theme.Font.rowMeta)
            }
        }
        .padding(Theme.Space.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: Theme.Radius.lg).fill(Theme.Palette.accent.opacity(0.16)))
        .overlay(alignment: .leading) {
            RoundedRectangle(cornerRadius: 1.5).fill(Theme.Palette.accent).frame(width: 3)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            ([decidedBy, label] + (subtask.map { [$0] } ?? []) + lines.map { "\($0.name): \($0.text)" })
                .joined(separator: ". ")
        )
        .accessibilityIdentifier("decision-entry")
    }
}
