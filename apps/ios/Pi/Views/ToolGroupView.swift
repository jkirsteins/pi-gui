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
            let open = expanded.contains(first)
            VStack(alignment: .leading, spacing: Theme.Space.xs) {
                Button {
                    if open { expanded.remove(first) } else { expanded.insert(first) }
                } label: {
                    HStack(spacing: Theme.Space.sm) {
                        Image(systemName: "chevron.right")
                            .font(Theme.Font.meta)
                            .rotationEffect(.degrees(open ? 90 : 0))
                        Text(verbatim: summary)
                            .font(Theme.Font.toolLabel)
                        Spacer(minLength: 0)
                    }
                    .foregroundStyle(Theme.Palette.mutedStrong)
                    .minTouchTarget()
                }
                .buttonStyle(.plain)
                .accessibilityLabel(summary)
                .accessibilityIdentifier("tools-\(first)")
                if open {
                    VStack(alignment: .leading, spacing: Theme.Space.sm) {
                        ForEach(tools, id: \.index) { tool in ToolRow(tool: tool) }
                    }
                }
            }
        }
    }
}

private struct ToolRow: View {
    let tool: ToolRowView
    @State private var showsDetail = false

    private var failed: Bool { tool.status == .failed }
    private var detail: String? { failed ? tool.detail : nil }

    var body: some View {
        row
            .contentShape(Rectangle())
            .onTapGesture {
                if detail != nil { showsDetail = true }
            }
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("tool-row-\(tool.index)")
            .accessibilityAddTraits(detail != nil ? .isButton : [])
            .sheet(isPresented: $showsDetail) {
                if let detail {
                    FailedStepDetail(label: tool.label, detail: detail)
                }
            }
    }

    private var row: some View {
        HStack(spacing: Theme.Space.sm) {
            glyph
                .frame(width: 14, height: 14)
            Text(verbatim: tool.label)
                .font(Theme.Font.toolLabel)
                .foregroundStyle(failed ? Theme.Palette.error : Theme.Palette.mutedStrong)
                .lineLimit(1)
            Circle()
                .fill(pip)
                .frame(width: 6, height: 6)
            Text(verbatim: tool.meta)
                .font(Theme.Font.meta)
                .foregroundStyle(Theme.Palette.mutedSoft)
                .accessibilityIdentifier("tool-meta-\(tool.index)")
        }
    }

    @ViewBuilder
    private var glyph: some View {
        if tool.status == .running {
            ProgressView().controlSize(.mini)
        } else {
            Image(systemName: icon)
                .font(.system(size: 14))
                .foregroundStyle(failed ? Theme.Palette.error : Theme.Palette.mutedSoft)
        }
    }

    private var icon: String {
        switch tool.glyph {
        case .diff: Theme.Icon.diff
        case .terminal: Theme.Icon.terminal
        case .file: Theme.Icon.file
        case .spark: Theme.Icon.spark
        }
    }

    private var pip: Color {
        switch tool.status {
        case .done: Theme.Palette.success
        case .failed: Theme.Palette.error
        case .running: Theme.Palette.mutedSoft
        }
    }
}

private struct FailedStepDetail: View {
    let label: String
    let detail: String
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.md) {
            Text(verbatim: label)
                .font(Theme.Font.toolLabel)
                .foregroundStyle(Theme.Palette.error)
            ScrollView {
                Text(verbatim: detail)
                    .font(.system(.footnote, design: .monospaced))
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            Button("Done") { dismiss() }
                .buttonStyle(.borderedProminent)
                .frame(maxWidth: .infinity, alignment: .trailing)
        }
        .padding(Theme.Space.lg)
        .presentationDetents([.medium, .large])
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("failed-step-detail")
    }
}
