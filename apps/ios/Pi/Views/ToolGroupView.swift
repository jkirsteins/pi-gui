import PiRemoteTypes
import SwiftUI

struct ToolGroupView: View {
    let summary: String
    let tools: [ToolRowView]
    @Binding var expanded: Set<UInt32>

    var body: some View {
        if tools.count == 1, let only = tools.first {
            ToolRow(tool: only)
        } else if let first = tools.first?.index {
            DisclosureGroup(
                isExpanded: Binding(
                    get: { expanded.contains(first) },
                    set: { open in
                        if open { expanded.insert(first) } else { expanded.remove(first) }
                    }
                )
            ) {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(tools, id: \.index) { tool in ToolRow(tool: tool) }
                }
                .padding(.top, 4)
            } label: {
                Text(verbatim: summary)
                    .font(.footnote)
                    .accessibilityIdentifier("tools-\(first)")
            }
        }
    }
}

private struct ToolRow: View {
    let tool: ToolRowView

    var body: some View {
        HStack(spacing: 6) {
            if tool.running {
                ProgressView().controlSize(.small)
            } else {
                Image(systemName: "wrench")
            }
            Text(verbatim: tool.label)
        }
        .font(.footnote)
        .foregroundStyle(.secondary)
    }
}
