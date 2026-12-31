import PiRemoteTypes
import SwiftUI

/// The rows of the Merge queue at the top of the thread list. The first row always shows: the title
/// and the summary chips. Open, a header row per lane and a row per task follow. A task is a list
/// row of its own, because a list gives one context menu to a whole row.
struct MergeQueueSection: View {
    @ObservedObject var core: CoreShell

    var body: some View {
        let row = core.view.mergeQueueRow
        let lanes = core.view.mergeQueue
        toggle(row)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("merge-queue")
            .mergeQueueListRow(top: Theme.Space.md, bottom: Theme.Space.xs)
        if row.open {
            ForEach(lanes, id: \.id) { lane in
                // Lanes are Theme.Space.md apart, and a header is Theme.Space.xs above its card.
                MergeLaneHeader(core: core, lane: lane)
                    .mergeQueueListRow(
                        top: lane.id == lanes.first?.id ? Theme.Space.xs : Theme.Space.md,
                        bottom: lane.entries.isEmpty ? 0 : Theme.Space.xs)
                ForEach(lane.entries, id: \.thread) { entry in
                    MergeTaskRow(
                        core: core, entry: entry,
                        first: entry.thread == lane.entries.first?.thread,
                        last: entry.thread == lane.entries.last?.thread
                    )
                    .mergeQueueListRow(top: 0, bottom: 0)
                }
            }
        }
        if let error = core.view.mergeQueueError {
            Text(verbatim: error)
                .font(Theme.Font.rowMeta)
                .foregroundStyle(Theme.Palette.error)
                .accessibilityIdentifier("merge-queue-error")
                .mergeQueueListRow(top: Theme.Space.xs, bottom: Theme.Space.xs)
        }
    }

    private func toggle(_ row: MergeQueueRowView) -> some View {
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
    }

    private var title: some View {
        Text(verbatim: "Merge queue")
            .font(Theme.Font.projectName)
            .foregroundStyle(Theme.Palette.mutedStrong)
            .lineLimit(1)
            .fixedSize()
    }
}

extension View {
    fileprivate func mergeQueueListRow(top: CGFloat, bottom: CGFloat) -> some View {
        listRowInsets(EdgeInsets(top: top, leading: Theme.Space.lg, bottom: bottom, trailing: Theme.Space.lg))
            .listRowSeparator(.hidden)
            .listRowBackground(Color.clear)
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
                ForEach(row.chips.map { (look: KindLook($0.kind), count: $0.count) }, id: \.look.id) { chip in
                    HStack(spacing: Theme.Space.xxs) {
                        Image(systemName: chip.look.symbol)
                        Text(verbatim: "\(chip.count)")
                    }
                    .foregroundStyle(chip.look.color)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Text(verbatim: "\(chip.count)"))
                    .accessibilityIdentifier("merge-queue-chip-\(chip.look.id)")
                }
            }
            .font(Theme.Font.rowMeta)
            .fixedSize()
        }
    }
}

/// How a kind is drawn, on its chip of the Merge queue row and on the rows of its tasks: the symbol
/// and the color.
private struct KindLook {
    let id: String
    let symbol: String
    let color: Color

    init(_ kind: MergeChipKindView) {
        switch kind {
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

/// The header row of a lane: its label, and the pause line when it is paused.
private struct MergeLaneHeader: View {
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
            HStack(spacing: Theme.Space.xs) {
                Image(systemName: "arrow.triangle.branch")
                    .accessibilityHidden(true)
                Text(verbatim: lane.label)
                    .lineLimit(1)
                    .truncationMode(.middle)
                    .accessibilityAddTraits(.isHeader)
            }
            .font(Theme.Font.rowMeta.weight(.semibold))
            .foregroundStyle(Theme.Palette.mutedStrong)
            if let paused = lane.pausedText {
                HStack(spacing: Theme.Space.xs) {
                    Image(systemName: KindLook(.paused).symbol)
                        .foregroundStyle(KindLook(.paused).color)
                        .accessibilityHidden(true)
                    Text(verbatim: paused)
                        .foregroundStyle(Theme.Palette.mutedSoft)
                    Spacer(minLength: Theme.Space.sm)
                    Button("Resume") { core.send(.resumeMergeLane(lane: lane.id)) }
                        .buttonStyle(.borderless)
                        .disabled(!lane.canResume)
                        .minTouchTarget()
                        .accessibilityIdentifier("merge-lane-\(lane.id)-resume")
                }
                .font(Theme.Font.rowMeta)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(lane.label)
        .accessibilityValue(activity)
        .accessibilityIdentifier("merge-lane-\(lane.id)")
    }
}

/// One task of a lane's card: the symbol of its kind, its title and what it is doing. A tap opens
/// the thread. Leave queue is in the context menu. The rows of a lane join into one card: the
/// first and the last one have the round corners.
private struct MergeTaskRow: View {
    @ObservedObject var core: CoreShell
    let entry: MergeEntryView
    let first: Bool
    let last: Bool
    @ScaledMetric(relativeTo: .body) private var symbolColumn = Theme.Space.xl

    var body: some View {
        Button {
            core.send(.openThread(thread: entry.thread))
        } label: {
            content
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("merge-row-\(entry.thread)")
        .accessibilityActions {
            if entry.canLeave {
                Button("Leave queue", action: leave)
            }
        }
        .background(
            Theme.Palette.surface,
            in: UnevenRoundedRectangle(
                topLeadingRadius: first ? Theme.Radius.lg : 0,
                bottomLeadingRadius: last ? Theme.Radius.lg : 0,
                bottomTrailingRadius: last ? Theme.Radius.lg : 0,
                topTrailingRadius: first ? Theme.Radius.lg : 0,
                style: .continuous)
        )
        .overlay(alignment: .top) {
            // The line between two tasks starts under the titles.
            if !first {
                Rectangle()
                    .fill(Theme.Palette.line)
                    .frame(height: 1)
                    .padding(.leading, Theme.Space.md + symbolColumn + Theme.Space.sm)
            }
        }
        .contextMenu {
            Button("Leave queue", role: .destructive, action: leave)
                .disabled(!entry.canLeave)
                .accessibilityIdentifier("merge-row-\(entry.thread)-leave")
        } preview: {
            // The list would lift the whole row with its margins and the line above it.
            content.background(Theme.Palette.surface)
        }
    }

    private var content: some View {
        let look = KindLook(entry.kind)
        return HStack(alignment: .firstTextBaseline, spacing: Theme.Space.sm) {
            Image(systemName: look.symbol)
                .font(Theme.Font.rowMeta)
                .foregroundStyle(look.color)
                .frame(width: symbolColumn)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: Theme.Space.xxs) {
                Text(verbatim: entry.title)
                    .font(Theme.Font.rowTitle)
                    .foregroundStyle(Theme.Palette.textStrong)
                    .lineLimit(1)
                Text(verbatim: entry.stepText)
                    .font(Theme.Font.rowMeta)
                    .foregroundStyle(Theme.Palette.mutedSoft)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
            }
        }
        .padding(.horizontal, Theme.Space.md)
        .padding(.vertical, Theme.Space.sm)
        .frame(maxWidth: .infinity, minHeight: Theme.Touch.target, alignment: .leading)
        .contentShape(Rectangle())
    }

    private func leave() {
        core.send(.leaveMergeQueue(thread: entry.thread))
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
