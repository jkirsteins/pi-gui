import PiRemoteTypes
import SwiftUI

/// The Merge queue row above the project headers. It always shows: closed, the title and the
/// summary chips; open, also one group per lane with one row per task.
struct MergeQueueSection: View {
    @ObservedObject var core: CoreShell

    var body: some View {
        let row = core.view.mergeQueueRow
        VStack(alignment: .leading, spacing: Theme.Space.sm) {
            Button {
                core.send(.toggleMergeQueue)
            } label: {
                HStack(spacing: Theme.Space.sm) {
                    Image(systemName: row.open ? "chevron.down" : "chevron.right")
                        .font(Theme.Font.meta)
                        .foregroundStyle(Theme.Palette.muted)
                    // The chips go under the title when the two do not fit one line.
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: Theme.Space.sm) {
                            title
                            MergeQueueChips(row: row)
                        }
                        VStack(alignment: .leading, spacing: Theme.Space.xxs) {
                            title
                            MergeQueueChips(row: row)
                        }
                    }
                }
                .frame(maxWidth: .infinity, minHeight: Theme.Touch.target, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Merge queue, \(row.summaryText)")
            .accessibilityValue(row.open ? "expanded" : "collapsed")
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("merge-queue-toggle")
            if row.open {
                ForEach(core.view.mergeQueue, id: \.id) { lane in
                    MergeLaneGroup(core: core, lane: lane)
                }
            }
            if let error = core.view.mergeQueueError {
                Text(verbatim: error)
                    .font(Theme.Font.rowMeta)
                    .foregroundStyle(Theme.Palette.error)
                    .accessibilityIdentifier("merge-queue-error")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("merge-queue")
    }

    private var title: some View {
        Text(verbatim: "Merge queue")
            .font(Theme.Font.projectName)
            .foregroundStyle(Theme.Palette.mutedStrong)
            .lineLimit(1)
            .fixedSize()
    }
}

/// The summary of the Merge queue row: the core's chips as they come, each a symbol and its count,
/// and the core's text ("Empty") when there is no chip.
private struct MergeQueueChips: View {
    let row: MergeQueueRowView

    var body: some View {
        if row.chips.isEmpty {
            Text(verbatim: row.summaryText)
                .font(Theme.Font.rowMeta)
                .foregroundStyle(Theme.Palette.mutedSoft)
                .lineLimit(1)
                .accessibilityIdentifier("merge-queue-empty")
        } else {
            HStack(spacing: Theme.Space.sm) {
                ForEach(row.chips.map(ChipLook.init), id: \.id) { chip in
                    HStack(spacing: Theme.Space.xxs) {
                        Image(systemName: chip.symbol)
                        Text(verbatim: "\(chip.count)")
                    }
                    .foregroundStyle(chip.color)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Text(verbatim: "\(chip.count)"))
                    .accessibilityIdentifier("merge-queue-chip-\(chip.id)")
                }
            }
            .font(Theme.Font.rowMeta)
            .fixedSize()
        }
    }
}

/// How a chip is drawn: the symbol and the color of its kind.
private struct ChipLook {
    let id: String
    let symbol: String
    let color: Color
    let count: UInt32

    init(_ chip: MergeChipView) {
        count = chip.count
        switch chip.kind {
        case .paused:
            (id, symbol) = ("paused", "pause.circle.fill")
            color = Theme.Palette.warning
        case .merging:
            (id, symbol) = ("merging", "arrow.triangle.merge")
            color = Theme.Palette.accent
        case .waiting:
            (id, symbol) = ("waiting", "clock")
            color = Theme.Palette.muted
        case .fixing:
            (id, symbol) = ("fixing", "wrench.and.screwdriver.fill")
            color = Theme.Palette.warning
        }
    }
}

private struct MergeLaneGroup: View {
    @ObservedObject var core: CoreShell
    let lane: MergeLaneView

    private var activity: String {
        switch lane.activity {
        case .active: "Active"
        case .waiting: "Waiting"
        case .paused: "Paused"
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            HStack {
                Text(verbatim: lane.label)
                    .font(Theme.Font.rowTitle)
                    .foregroundStyle(Theme.Palette.textStrong)
                    .lineLimit(1)
                Spacer(minLength: Theme.Space.sm)
                Text(verbatim: activity)
                    .font(Theme.Font.rowMeta)
                    .foregroundStyle(Theme.Palette.mutedSoft)
                    .accessibilityIdentifier("merge-lane-\(lane.id)-activity")
            }
            if let paused = lane.pausedText {
                HStack {
                    Text(verbatim: paused)
                        .font(Theme.Font.rowMeta)
                        .foregroundStyle(Theme.Palette.mutedSoft)
                    Spacer(minLength: Theme.Space.sm)
                    Button("Resume") { core.send(.resumeMergeLane(lane: lane.id)) }
                        .buttonStyle(.borderless)
                        .font(Theme.Font.rowMeta)
                        .disabled(!lane.canResume)
                        .minTouchTarget()
                        .accessibilityIdentifier("merge-lane-\(lane.id)-resume")
                }
            }
            ForEach(lane.entries, id: \.thread) { entry in
                HStack(spacing: Theme.Space.sm) {
                    Button {
                        core.send(.openThread(thread: entry.thread))
                    } label: {
                        VStack(alignment: .leading, spacing: Theme.Space.xxs) {
                            Text(verbatim: entry.title)
                                .font(Theme.Font.rowTitle)
                                .foregroundStyle(Theme.Palette.textStrong)
                                .lineLimit(1)
                            Text(verbatim: entry.stepText)
                                .font(Theme.Font.rowMeta)
                                .foregroundStyle(Theme.Palette.mutedSoft)
                                .lineLimit(1)
                        }
                        .frame(maxWidth: .infinity, minHeight: Theme.Touch.target, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("merge-row-\(entry.thread)")
                    Button("Leave queue") { core.send(.leaveMergeQueue(thread: entry.thread)) }
                        .buttonStyle(.borderless)
                        .font(Theme.Font.rowMeta)
                        .disabled(!entry.canLeave)
                        .minTouchTarget()
                        .accessibilityIdentifier("merge-row-\(entry.thread)-leave")
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(lane.label)
        .accessibilityIdentifier("merge-lane-\(lane.id)")
    }
}

/// The open thread's place in the merge queue, above its composer.
struct MergeQueueStatus: View {
    @ObservedObject var core: CoreShell
    let thread: String
    let place: MergePlaceView

    var body: some View {
        HStack(alignment: .center, spacing: Theme.Space.sm) {
            VStack(alignment: .leading, spacing: Theme.Space.xxs) {
                Text(verbatim: place.label)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Theme.Palette.textStrong)
                Text(verbatim: place.statusText)
                    .font(Theme.Font.rowMeta)
                    .foregroundStyle(Theme.Palette.mutedStrong)
                HStack(spacing: Theme.Space.xs) {
                    if place.head {
                        Text(verbatim: "Head")
                            .font(Theme.Font.badge)
                            .foregroundStyle(Theme.Palette.textStrong)
                            .padding(.horizontal, Theme.Space.sm - 2)
                            .overlay(Capsule().stroke(Theme.Palette.accent, lineWidth: 1))
                    }
                    TimelineView(.periodic(from: .now, by: 60)) { context in
                        if let text = MergeElapsed.text(since: place.stepSince, now: context.date) {
                            Text(verbatim: text)
                                .font(Theme.Font.meta)
                                .foregroundStyle(Theme.Palette.muted)
                        }
                    }
                }
            }
            Spacer(minLength: Theme.Space.sm)
            Button("Leave queue") { core.send(.leaveMergeQueue(thread: thread)) }
                .font(.footnote)
                .disabled(!place.canLeave)
                .minTouchTarget()
                .accessibilityIdentifier("merge-queue-leave")
        }
        .padding(.horizontal, Theme.Space.md)
        .padding(.vertical, Theme.Space.xs)
        .background(Theme.Palette.surfaceMuted)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("merge-queue-status")
    }
}

enum MergeElapsed {
    /// "<n> min" for a step that started less than a day ago; nothing for a time that does not parse.
    static func text(since: String, now: Date) -> String? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let start = formatter.date(from: since) else { return nil }
        let minutes = Int(now.timeIntervalSince(start) / 60)
        return minutes >= 0 && minutes < 1440 ? "\(minutes) min" : nil
    }
}
