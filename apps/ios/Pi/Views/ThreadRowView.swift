import PiRemoteTypes
import SwiftUI

struct ProjectHeaderView: View {
    let project: ProjectView

    var body: some View {
        HStack(spacing: Theme.Space.sm) {
            Image(systemName: Theme.Icon.folder)
                .foregroundStyle(Theme.Palette.mutedStrong)
                .accessibilityHidden(true)
            Text(verbatim: project.name)
                .font(Theme.Font.projectName)
                .foregroundStyle(Theme.Palette.mutedStrong)
                .lineLimit(1)
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(project.name)
        .accessibilityAddTraits(.isHeader)
        .accessibilityIdentifier("project-\(project.id)")
    }
}

struct ThreadRowView: View {
    let thread: ThreadRow
    let open: () -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        Button(action: open) {
            HStack(alignment: .top, spacing: Theme.Space.sm) {
                ZStack { mark }
                    .frame(width: Theme.Space.lg, height: Theme.Space.lg)
                    .padding(.top, Theme.Space.xxs)
                if typeSize.isAccessibilitySize {
                    VStack(alignment: .leading, spacing: Theme.Space.xs) {
                        titleAndTask
                        badge
                    }
                } else {
                    titleAndTask
                    Spacer(minLength: Theme.Space.sm)
                    badge
                }
            }
            .frame(maxWidth: .infinity, minHeight: Theme.Touch.target, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("thread-\(thread.id)")
    }

    private var titleAndTask: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xxs) {
            Text(verbatim: thread.title)
                .font(Theme.Font.rowTitle)
                .foregroundStyle(Theme.Palette.textStrong)
                .lineLimit(2)
                .accessibilityIdentifier("thread-\(thread.id)-title")
            if let task = thread.backlogTask {
                Text(verbatim: task)
                    .font(Theme.Font.rowMeta)
                    .foregroundStyle(Theme.Palette.mutedSoft)
                    .lineLimit(1)
                    .accessibilityIdentifier("thread-\(thread.id)-task")
            }
        }
    }

    @ViewBuilder
    private var badge: some View {
        if let stage = thread.stage {
            let tone = StageTone(stage.tone)
            Text(verbatim: stage.label)
                .font(Theme.Font.badge)
                .foregroundStyle(tone.text)
                .lineLimit(1)
                .padding(.horizontal, Theme.Space.sm - 2)
                .overlay(Capsule().stroke(tone.border, lineWidth: 1))
                .accessibilityIdentifier("thread-\(thread.id)-stage")
        }
    }

    @ViewBuilder
    private var mark: some View {
        switch thread.indicator {
        case .none:
            EmptyView()
        case .waiting:
            ZStack {
                Circle().fill(Theme.Palette.warning.opacity(0.28)).frame(width: 14, height: 14)
                Circle().fill(Theme.Palette.warning).frame(width: 8, height: 8)
            }
            .markLabel("Needs you", id: thread.id)
        case .running:
            RunningSpinner()
                .markLabel("Running", id: thread.id)
        case .runningRolledUp:
            RunningSpinner(color: Theme.Palette.mutedStrong)
                .markLabel("Running in subthreads", id: thread.id)
        case .ready:
            Image(systemName: Theme.Icon.ready)
                .font(Theme.Font.badge)
                .foregroundStyle(Theme.Palette.mutedStrong)
                .markLabel("Ready", id: thread.id)
        case .failed:
            Circle().fill(Theme.Palette.error).frame(width: 8, height: 8)
                .markLabel("Failed", id: thread.id)
        }
    }
}

extension View {
    fileprivate func markLabel(_ label: String, id: String) -> some View {
        accessibilityElement(children: .ignore)
            .accessibilityLabel(label)
            .accessibilityIdentifier("thread-\(id)-mark")
    }
}

private struct StageTone {
    let border: Color
    let text: Color

    init(_ tone: StageToneView) {
        switch tone {
        case .neutral: (border, text) = (Theme.Palette.lineStrong, Theme.Palette.mutedStrong)
        case .done: (border, text) = (Theme.Palette.success, Theme.Palette.doneInk)
        case .merged: (border, text) = (Theme.Palette.merged, Theme.Palette.mergedInk)
        case .closed: (border, text) = (Theme.Palette.error, Theme.Palette.closedInk)
        }
    }
}

struct RunningSpinner: View {
    var color: Color = Theme.Palette.success
    @State private var turning = false

    var body: some View {
        ZStack {
            Circle().stroke(Theme.Palette.lineStrong, lineWidth: 2)
            Circle().trim(from: 0, to: 0.25)
                .stroke(color, lineWidth: 2)
                .rotationEffect(.degrees(turning ? 360 : 0))
        }
        .frame(width: 11, height: 11)
        .animation(.linear(duration: 0.9).repeatForever(autoreverses: false), value: turning)
        .onAppear { turning = true }
    }
}
