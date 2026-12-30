import PiRemoteTypes
import SwiftUI

struct QuestionView: View {
    @ObservedObject var core: CoreShell
    let index: UInt32
    let id: String
    let heading: String
    let subtask: String?
    let from: String?
    let outcome: String?
    let sections: [SectionView]
    @Binding var unfolded: Set<UInt32>

    private var open: Bool { outcome == nil || unfolded.contains(index) }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            header
            if open {
                ForEach(Array(sections.enumerated()), id: \.offset) { position, section in
                    sectionView(position: position, section: section)
                }
            }
        }
        .padding(Theme.Space.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: Theme.Radius.xl).fill(Theme.Palette.surface))
        .overlay(RoundedRectangle(cornerRadius: Theme.Radius.xl).stroke(Theme.Palette.line, lineWidth: 1))
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let subtask {
                Text(verbatim: subtask)
                    .font(.caption)
                    .foregroundStyle(Theme.Palette.muted)
                    .accessibilityIdentifier("question-subtask-\(index)")
            }
            if let from {
                Text(verbatim: from)
                    .font(.caption)
                    .foregroundStyle(Theme.Palette.muted)
                    .accessibilityIdentifier("question-from-\(index)")
            }
            Text(verbatim: heading)
                .font(.headline)
                .foregroundStyle(Theme.Palette.textStrong)
                .accessibilityIdentifier("question-heading-\(index)")
            if let outcome {
                Text(verbatim: outcome)
                    .font(.subheadline)
                    .foregroundStyle(Theme.Palette.mutedSoft)
                    .accessibilityIdentifier("question-outcome-\(index)")
            } else {
                Text("Waiting for your answer")
                    .font(.subheadline)
                    .foregroundStyle(Theme.Palette.warning)
                    .accessibilityIdentifier("question-waiting-\(index)")
            }
        }
        .frame(maxWidth: .infinity, minHeight: Theme.Touch.target, alignment: .leading)
        .contentShape(Rectangle())
        .onTapGesture {
            guard outcome != nil else { return }
            if unfolded.contains(index) { unfolded.remove(index) } else { unfolded.insert(index) }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("question-\(index)")
    }

    private func sectionView(position: Int, section: SectionView) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Button {
                if section.blocks == nil, !section.loading {
                    core.send(.loadSection(question: id, section: UInt32(position)))
                }
            } label: {
                HStack {
                    Text(verbatim: section.label.isEmpty ? "Details" : section.label)
                        .font(.subheadline.bold())
                    if section.loading { ProgressView().controlSize(.small) }
                }
            }
            .buttonStyle(.plain)
            .minTouchTarget()
            .accessibilityIdentifier("section-\(index)-\(position)")
            if let blocks = section.blocks {
                BlocksView(blocks: blocks, imageHeight: 160)
                    .environment(\.imageEntry, index)
            }
        }
    }
}
