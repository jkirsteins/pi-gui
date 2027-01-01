import PiRemoteTypes
import SwiftUI

struct ProjectHeaderView: View {
    let project: ProjectView
    @ObservedObject var core: CoreShell
    let newThread: () -> Void
    @State private var renaming = false
    @State private var newName = ""

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xs) {
            HStack(spacing: Theme.Space.sm) {
                Button {
                    core.send(.toggleProject(project: project.id))
                } label: {
                    HStack(spacing: Theme.Space.sm) {
                        Image(systemName: project.folded ? "chevron.right" : "chevron.down")
                            .font(Theme.Font.meta)
                            .foregroundStyle(Theme.Palette.muted)
                            .accessibilityHidden(true)
                        ProjectIcon(key: project.icon, identifier: "list-icon-\(project.id)")
                        Text(verbatim: project.name)
                            .font(Theme.Font.projectName)
                            .foregroundStyle(Theme.Palette.mutedStrong)
                            .lineLimit(1)
                            .accessibilityLabel(project.name)
                            .accessibilityAddTraits(.isHeader)
                            .accessibilityIdentifier("project-\(project.id)")
                        if project.folded && project.active > 0 {
                            Text(verbatim: "\(project.active)")
                                .font(Theme.Font.meta)
                                .foregroundStyle(Theme.Palette.accent)
                                .accessibilityIdentifier("project-active-\(project.id)")
                        }
                    }
                    .frame(minHeight: Theme.Touch.target)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("project-fold-\(project.id)")
                Spacer(minLength: 0)
                controls
            }
            if let error = project.error {
                Text(verbatim: error)
                    .font(Theme.Font.meta)
                    .foregroundStyle(Theme.Palette.error)
                    .accessibilityIdentifier("project-error-\(project.id)")
            }
        }
        .accessibilityElement(children: .contain)
        .alert("Edit name", isPresented: $renaming) {
            TextField("Name", text: $newName)
            Button("Save") {
                core.send(.renameProject(project: project.id, name: newName))
            }
            Button("Cancel", role: .cancel) {}
        }
    }

    @ViewBuilder
    private var controls: some View {
        if project.pending {
            ProgressView().accessibilityIdentifier("project-pending-\(project.id)")
        }
        if let menu = project.menu, menu.run {
            Button {
                core.send(.openRunMenu(project: project.id))
            } label: {
                Image(systemName: "play")
                    .foregroundStyle(Theme.Palette.accent)
            }
            .buttonStyle(.plain)
            .minTouchTarget()
            .accessibilityLabel("Run")
            .accessibilityIdentifier("project-run-\(project.id)")
        }
        if project.canDecide {
            Button {
                core.send(.openProjectDecisions(project: project.id))
            } label: {
                Image(systemName: "slider.horizontal.3")
                    .foregroundStyle(Theme.Palette.accent)
            }
            .buttonStyle(.plain)
            .minTouchTarget()
            .accessibilityLabel("Lead decisions")
            .accessibilityIdentifier("project-decisions-\(project.id)")
        }
        if core.view.newThread.available {
            Button {
                core.send(.openNewThread(project: project.id))
                newThread()
            } label: {
                Image(systemName: "plus")
                    .foregroundStyle(Theme.Palette.accent)
            }
            .buttonStyle(.plain)
            .minTouchTarget()
            .accessibilityLabel("New thread in \(project.name)")
            .accessibilityIdentifier("project-new-thread-\(project.id)")
        }
        if let menu = project.menu {
            Menu {
                Button("Edit name") {
                    newName = project.name
                    renaming = true
                }
                if menu.hideIcon {
                    Button("Hide icon") { core.send(.projectAction(project: project.id, action: .hideIcon)) }
                }
                Button("Detect icon again") {
                    core.send(.projectAction(project: project.id, action: .detectIcon))
                }
                if menu.removeWorktree {
                    Button("Remove worktree", role: .destructive) {
                        core.send(.projectAction(project: project.id, action: .removeWorktree))
                    }
                }
                Button("Remove", role: .destructive) {
                    core.send(.projectAction(project: project.id, action: .remove))
                }
            } label: {
                Image(systemName: "ellipsis")
            }
            .minTouchTarget()
            .accessibilityLabel("More")
            .accessibilityIdentifier("project-menu-\(project.id)")
        }
    }
}

struct ThreadRowView: View {
    let thread: ThreadRow
    let openTask: ((String) -> Void)?
    let open: () -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        HStack(alignment: .top, spacing: Theme.Space.sm) {
            Button(action: open) {
                HStack(alignment: .top, spacing: Theme.Space.sm) {
                    ZStack { mark }
                        .frame(width: Theme.Space.lg, height: Theme.Space.lg)
                        .padding(.top, Theme.Space.xxs)
                    if typeSize.isAccessibilitySize {
                        VStack(alignment: .leading, spacing: Theme.Space.xs) {
                            title
                            badge
                        }
                    } else {
                        title
                        Spacer(minLength: Theme.Space.sm)
                    }
                }
                .frame(maxWidth: .infinity, minHeight: Theme.Touch.target, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if !typeSize.isAccessibilitySize, thread.stage != nil || thread.workflowProgress != nil {
                badge.frame(minHeight: Theme.Touch.target)
            }
            taskControl
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("thread-\(thread.id)")
    }

    // The title, and a workflow thread's progress line under it.
    private var title: some View {
        VStack(alignment: .leading, spacing: Theme.Space.xxs) {
            Text(verbatim: thread.title)
                .font(Theme.Font.rowTitle)
                .foregroundStyle(Theme.Palette.textStrong)
                .lineLimit(2)
                .accessibilityIdentifier("thread-\(thread.id)-title")
            if let status = thread.mergeStatus {
                Text(verbatim: status)
                    .font(Theme.Font.rowMeta)
                    .foregroundStyle(Theme.Palette.mutedSoft)
                    .lineLimit(2)
                    .accessibilityIdentifier("thread-\(thread.id)-merge-status")
            }
            if let size = thread.diskSize {
                Text(verbatim: size)
                    .font(Theme.Font.rowMeta)
                    .foregroundStyle(Theme.Palette.mutedSoft)
                    .lineLimit(1)
                    .accessibilityIdentifier("thread-\(thread.id)-disk-size")
            }
            if let progress = thread.workflowProgress {
                Text(verbatim: progress)
                    .font(Theme.Font.rowMeta)
                    .foregroundStyle(Theme.Palette.mutedSoft)
                    .lineLimit(1)
                    .accessibilityIdentifier("thread-\(thread.id)-progress")
            }
        }
    }

    @ViewBuilder
    private var taskControl: some View {
        if let task = thread.backlogTask {
            if let openTask {
                Button {
                    openTask(task)
                } label: {
                    Text(verbatim: task)
                        .font(Theme.Font.rowMeta)
                        .foregroundStyle(Theme.Palette.accent)
                        .lineLimit(1)
                }
                .buttonStyle(.plain)
                .minTouchTarget()
                .accessibilityLabel(task)
                .accessibilityIdentifier("thread-\(thread.id)-task")
            } else {
                Text(verbatim: task)
                    .font(Theme.Font.rowMeta)
                    .foregroundStyle(Theme.Palette.mutedSoft)
                    .lineLimit(1)
                    .frame(minHeight: Theme.Touch.target)
                    .accessibilityIdentifier("thread-\(thread.id)-task")
            }
        }
    }

    @ViewBuilder
    private var badge: some View {
        if thread.workflowProgress != nil || thread.stage != nil {
            HStack(spacing: Theme.Space.xs) {
                if thread.workflowProgress != nil {
                    Text(verbatim: "Workflow")
                        .font(Theme.Font.badge)
                        .foregroundStyle(Theme.Palette.textStrong)
                        .lineLimit(1)
                        .padding(.horizontal, Theme.Space.sm - 2)
                        .overlay(Capsule().stroke(Theme.Palette.accent, lineWidth: 1))
                        .accessibilityIdentifier("thread-\(thread.id)-workflow")
                }
                if let stage = thread.stage {
                    let tone = StageTone(stage.tone)
                    HStack(spacing: Theme.Space.xs) {
                        Text(verbatim: stage.label)
                            .accessibilityIdentifier("thread-\(thread.id)-stage")
                        if let mark = thread.queueMark {
                            Image(systemName: "arrow.triangle.merge")
                                .accessibilityHidden(true)
                            Text(verbatim: mark.text)
                                .foregroundStyle(mark.attention ? Theme.Palette.warning : tone.text)
                                .accessibilityIdentifier("thread-\(thread.id)-queue-mark")
                        }
                    }
                    .font(Theme.Font.badge)
                    .foregroundStyle(tone.text)
                    .lineLimit(1)
                    .padding(.horizontal, Theme.Space.sm - 2)
                    .overlay(Capsule().stroke(tone.border, lineWidth: 1))
                }
            }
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
            .markLabel(thread.markLabel ?? "", id: thread.id)
        case .running:
            RunningSpinner()
                .markLabel(thread.markLabel ?? "", id: thread.id)
        case .runningRolledUp:
            RunningSpinner(color: Theme.Palette.mutedStrong)
                .markLabel(thread.markLabel ?? "", id: thread.id)
        case .ciWaiting:
            CiWaitingRing()
                .markLabel(thread.markLabel ?? "", id: thread.id)
        case .ciWaitingRolledUp:
            CiWaitingRing(color: Theme.Palette.mutedStrong)
                .markLabel(thread.markLabel ?? "", id: thread.id)
        case .sleeping:
            SleepingMoon()
                .markLabel(thread.markLabel ?? "", id: thread.id)
        case .sleepingRolledUp:
            SleepingMoon(color: Theme.Palette.muted)
                .markLabel(thread.markLabel ?? "", id: thread.id)
        case .ready:
            Image(systemName: Theme.Icon.ready)
                .font(Theme.Font.badge)
                .foregroundStyle(Theme.Palette.mutedStrong)
                .markLabel(thread.markLabel ?? "", id: thread.id)
        case .failed:
            Circle().fill(Theme.Palette.error).frame(width: 8, height: 8)
                .markLabel(thread.markLabel ?? "", id: thread.id)
        case .pausing, .resuming:
            RunningSpinner(color: Theme.Palette.mutedStrong)
                .markLabel(thread.markLabel ?? "", id: thread.id)
        case .paused, .pausedDisk:
            Image(systemName: Theme.Icon.paused)
                .font(Theme.Font.badge)
                .foregroundStyle(Theme.Palette.mutedStrong)
                .markLabel(thread.markLabel ?? "", id: thread.id)
        }
    }
}

extension ThreadRow {
    /// The words for the status mark, or nil when the row has none.
    var markLabel: String? {
        switch indicator {
        case .none: nil
        case .waiting: "Needs you"
        case .running: "Running"
        case .runningRolledUp: "Running in subthreads"
        case .ciWaiting, .ciWaitingRolledUp, .sleeping, .sleepingRolledUp:
            QuietMarkText.label(indicator, wakesAt: wakesAt) ?? ""
        case .ready: "Ready"
        case .failed: "Failed"
        case .pausing: "Pausing"
        case .paused: "Paused"
        case .pausedDisk: "Paused, disk almost full"
        case .resuming: "Resuming"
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

struct CiWaitingRing: View {
    var color: Color = Theme.Palette.success
    @State private var dim = false

    var body: some View {
        Circle()
            .strokeBorder(color, style: StrokeStyle(lineWidth: 2, dash: [3, 2]))
            .frame(width: 11, height: 11)
            .opacity(dim ? 0.45 : 1)
            .animation(.easeInOut(duration: 0.8).repeatForever(autoreverses: true), value: dim)
            .onAppear { dim = true }
    }
}

struct SleepingMoon: View {
    var color: Color = Theme.Palette.mutedStrong

    var body: some View {
        Color.clear
            .frame(width: 11, height: 11)
            .overlay {
                Image(systemName: "moon.fill")
                    .font(.system(size: 9))
                    .foregroundStyle(color)
            }
    }
}
