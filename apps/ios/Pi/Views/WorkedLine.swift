import SwiftUI

/// The desktop's "Worked for" line: the label between two thin rules.
struct WorkedLine: View {
    let index: UInt32
    let label: String

    var body: some View {
        HStack(spacing: Theme.Space.sm) {
            Rectangle().fill(Theme.Palette.line).frame(height: 1)
            Text(verbatim: label)
                .font(Theme.Font.meta.weight(.medium))
                .foregroundStyle(Theme.Palette.mutedSoft)
                .fixedSize()
            Rectangle().fill(Theme.Palette.line).frame(height: 1)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(label)
        .accessibilityIdentifier("worked-\(index)")
    }
}
