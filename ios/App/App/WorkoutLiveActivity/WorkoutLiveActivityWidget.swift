import ActivityKit
import SwiftUI
import WidgetKit

@main
struct WorkoutLiveActivityBundle: WidgetBundle {
    var body: some Widget {
        WorkoutLiveActivityWidget()
    }
}

@available(iOS 16.1, *)
struct WorkoutLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutActivityAttributes.self) { context in
            WorkoutLockScreenView(state: context.state)
                .activityBackgroundTint(Color(red: 0.07, green: 0.07, blue: 0.07).opacity(0.94))
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            let state = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    WorkoutBadge(state: state, size: 40)
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    WorkoutTimerText(state: state)
                        .font(.system(size: 26, weight: .bold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(.white)
                        .padding(.trailing, 6)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack(spacing: 8) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(state.exerciseName)
                                .font(.headline)
                                .foregroundStyle(.white)
                                .lineLimit(1)
                            Text(state.detail)
                                .font(.caption)
                                .foregroundStyle(.white.opacity(0.72))
                                .lineLimit(1)
                        }
                        Spacer(minLength: 4)
                        WorkoutPhasePill(state: state)
                    }
                    .padding(.horizontal, 4)
                    .padding(.top, 2)
                }
            } compactLeading: {
                WorkoutCompactBadge(state: state)
            } compactTrailing: {
                WorkoutTimerText(state: state)
                    .font(.system(size: 13, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(.white)
                    .frame(maxWidth: 54)
            } minimal: {
                WorkoutBadge(state: state, size: 24, showProgress: false)
            }
        }
    }
}

@available(iOS 16.1, *)
private struct WorkoutLockScreenView: View {
    let state: WorkoutActivityAttributes.ContentState

    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 12) {
                WorkoutBadge(state: state, size: 44)
                VStack(alignment: .leading, spacing: 3) {
                    Text(state.exerciseName)
                        .font(.system(size: 16, weight: .bold))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                    Text(state.detail)
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(.white.opacity(0.72))
                        .lineLimit(1)
                    WorkoutPhasePill(state: state)
                }
                Spacer(minLength: 6)
                WorkoutTimerText(state: state)
                    .font(.system(size: 30, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(.white)
                    .minimumScaleFactor(0.72)
                    .lineLimit(1)
            }

            HStack(spacing: 8) {
                Link(destination: URL(string: "xfit://workout-action?action=toggle_pause")!) {
                    Label(state.isPaused ? "Resume" : "Pause", systemImage: state.isPaused ? "play.fill" : "pause.fill")
                        .font(.system(size: 12, weight: .semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .background(Color.white.opacity(0.14), in: Capsule())
                        .foregroundStyle(.white)
                }
                Link(destination: URL(string: "xfit://workout-action?action=complete")!) {
                    Label((state.phase == "rest" || state.phase == "transition") ? "Skip" : "Done", systemImage: (state.phase == "rest" || state.phase == "transition") ? "forward.fill" : "checkmark")
                        .font(.system(size: 12, weight: .semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .background(Color.white.opacity(0.22), in: Capsule())
                        .foregroundStyle(.white)
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
    }
}

@available(iOS 16.1, *)
private struct WorkoutBadge: View {
    let state: WorkoutActivityAttributes.ContentState
    let size: CGFloat
    var showProgress: Bool = true

    var body: some View {
        ZStack {
            if showProgress && state.timerMode == "countdown" && !state.isPaused,
               let start = state.timerStartDate, let end = state.timerEndDate, end > start {
                ProgressView(timerInterval: start...end, countsDown: true) {
                    EmptyView()
                } currentValueLabel: {
                    EmptyView()
                }
                .progressViewStyle(.circular)
                .tint(.white)
                .scaleEffect(0.72)
            } else {
                Circle()
                    .stroke(Color.white.opacity(0.24), lineWidth: 3)
            }
            WorkoutSymbol(state: state, size: size * 0.42)
        }
        .frame(width: size, height: size)
    }
}

@available(iOS 16.1, *)
private struct WorkoutCompactBadge: View {
    let state: WorkoutActivityAttributes.ContentState

    var body: some View {
        ZStack {
            if state.timerMode == "countdown" && !state.isPaused,
               let start = state.timerStartDate, let end = state.timerEndDate, end > start {
                ProgressView(timerInterval: start...end, countsDown: true) {
                    EmptyView()
                } currentValueLabel: {
                    EmptyView()
                }
                .progressViewStyle(.circular)
                .tint(.white)
                .scaleEffect(0.52)
            } else {
                Circle()
                    .stroke(Color.white.opacity(0.24), lineWidth: 2)
            }
            WorkoutSymbol(state: state, size: 12)
        }
        .frame(width: 22, height: 22)
    }
}

@available(iOS 16.1, *)
private struct WorkoutSymbol: View {
    let state: WorkoutActivityAttributes.ContentState
    let size: CGFloat

    var body: some View {
        if #available(iOS 17.0, *) {
            Image(systemName: iconName)
                .font(.system(size: size, weight: .semibold))
                .foregroundStyle(.white)
                .symbolEffect(.pulse, options: state.isPaused ? .nonRepeating : .repeating)
        } else {
            Image(systemName: iconName)
                .font(.system(size: size, weight: .semibold))
                .foregroundStyle(.white)
        }
    }

    private var iconName: String {
        if state.isPaused { return "pause.fill" }
        switch state.phase {
        case "rest": return "hourglass"
        case "transition": return "arrow.right"
        case "prepare": return "figure.mind.and.body"
        default: return "figure.strengthtraining.traditional"
        }
    }
}

@available(iOS 16.1, *)
private struct WorkoutTimerText: View {
    let state: WorkoutActivityAttributes.ContentState

    var body: some View {
        Group {
            if state.isPaused {
                Text(Self.format(state.timerSeconds))
            } else if state.timerMode == "countdown" {
                if let start = state.timerStartDate, let end = state.timerEndDate, end > start {
                    Text(timerInterval: start...end, countsDown: true)
                } else if let end = state.timerEndDate {
                    Text(end, style: .timer)
                } else {
                    Text(Self.format(state.timerSeconds))
                }
            } else if let start = state.timerStartDate {
                Text(start, style: .timer)
            } else {
                Text(Self.format(state.timerSeconds))
            }
        }
    }

    static func format(_ seconds: Double) -> String {
        let total = max(0, Int(seconds.rounded(.up)))
        let hours = total / 3600
        let minutes = (total % 3600) / 60
        let secs = total % 60
        if hours > 0 {
            return String(format: "%d:%02d:%02d", hours, minutes, secs)
        }
        return String(format: "%d:%02d", minutes, secs)
    }
}

@available(iOS 16.1, *)
private struct WorkoutPhasePill: View {
    let state: WorkoutActivityAttributes.ContentState

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: pillIcon)
                .font(.system(size: 9, weight: .bold))
            Text(pillLabel)
                .font(.system(size: 10, weight: .bold))
                .lineLimit(1)
        }
        .foregroundStyle(pillColor)
        .padding(.horizontal, 7)
        .padding(.vertical, 3)
        .background(pillColor.opacity(0.16), in: Capsule())
    }

    private var pillLabel: String {
        if state.isPaused { return "Paused" }
        switch state.phase {
        case "rest": return "Rest"
        case "transition": return "Up next"
        case "prepare": return "Ready"
        default: return "Set \(state.setNumber) of \(state.setCount)"
        }
    }

    private var pillIcon: String {
        if state.isPaused { return "pause.fill" }
        switch state.phase {
        case "rest": return "hourglass"
        case "transition": return "arrow.right"
        case "prepare": return "figure.mind.and.body"
        default: return "flame.fill"
        }
    }

    private var pillColor: Color {
        if state.isPaused { return Color(red: 1.0, green: 0.78, blue: 0.32) }
        switch state.phase {
        case "rest": return Color(red: 0.55, green: 0.82, blue: 1.0)
        case "transition": return Color(red: 0.62, green: 0.86, blue: 0.64)
        default: return Color(red: 0.92, green: 0.98, blue: 0.72)
        }
    }
}
