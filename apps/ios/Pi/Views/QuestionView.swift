import PiRemoteTypes
import SwiftUI

struct QuestionView: View {
    @ObservedObject var core: CoreShell
    let index: UInt32
    let id: String
    let heading: String
    let subtask: String?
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
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 10).fill(Color.secondary.opacity(0.12)))
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let subtask {
                Text(verbatim: subtask)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .accessibilityIdentifier("question-subtask-\(index)")
            }
            Text(verbatim: heading)
                .font(.headline)
                .accessibilityIdentifier("question-heading-\(index)")
            if let outcome {
                Text(verbatim: outcome)
                    .font(.subheadline)
                    .accessibilityIdentifier("question-outcome-\(index)")
            } else {
                Text("Waiting for your answer")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .accessibilityIdentifier("question-waiting-\(index)")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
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
            .accessibilityIdentifier("section-\(index)-\(position)")
            if let blocks = section.blocks {
                BlocksView(blocks: blocks)
            }
        }
    }
}
