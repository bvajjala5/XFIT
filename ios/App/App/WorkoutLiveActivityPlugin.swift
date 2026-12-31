import Foundation
import Capacitor
import ActivityKit

@objc(WorkoutLiveActivityPlugin)
public class WorkoutLiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WorkoutLiveActivityPlugin"
    public let jsName = "WorkoutLiveActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise)
    ]

    @objc public func isSupported(_ call: CAPPluginCall) {
        if #available(iOS 16.2, *) {
            call.resolve([
                "supported": true,
                "enabled": ActivityAuthorizationInfo().areActivitiesEnabled
            ])
        } else {
            call.resolve(["supported": false, "enabled": false])
        }
    }

    @objc public func start(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard #available(iOS 16.2, *) else {
                call.resolve(["started": false, "supported": false])
                return
            }
            guard ActivityAuthorizationInfo().areActivitiesEnabled else {
                call.resolve(["started": false, "supported": true, "enabled": false])
                return
            }
            guard let state = Self.makeState(from: call) else {
                call.reject("Missing workout activity state")
                return
            }
            let attributes = WorkoutActivityAttributes(
                workoutTitle: call.getString("workoutTitle") ?? "Workout"
            )
            let content = ActivityContent(state: state, staleDate: nil)
            do {
                if let existing = Activity<WorkoutActivityAttributes>.activities.first(where: { $0.activityState == .active }) {
                    await existing.update(content)
                    call.resolve(["started": true, "updated": true, "supported": true])
                } else {
                    for stale in Activity<WorkoutActivityAttributes>.activities {
                        await stale.end(nil, dismissalPolicy: .immediate)
                    }
                    let activity = try Activity.request(attributes: attributes, content: content)
                    call.resolve(["started": true, "updated": false, "supported": true, "id": activity.id])
                }
            } catch {
                call.reject("Could not start Live Activity", "LIVE_ACTIVITY_ERROR", error)
            }
        }
    }

    @objc public func update(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard #available(iOS 16.2, *) else {
                call.resolve(["updated": false, "supported": false])
                return
            }
            guard ActivityAuthorizationInfo().areActivitiesEnabled else {
                call.resolve(["updated": false, "supported": true, "enabled": false])
                return
            }
            guard let state = Self.makeState(from: call) else {
                call.reject("Missing workout activity state")
                return
            }
            let content = ActivityContent(state: state, staleDate: nil)
            let activities = Activity<WorkoutActivityAttributes>.activities
            if let existing = activities.first(where: { $0.activityState == .active }) {
                await existing.update(content)
                call.resolve(["updated": true, "supported": true])
            } else {
                let attributes = WorkoutActivityAttributes(
                    workoutTitle: call.getString("workoutTitle") ?? "Workout"
                )
                do {
                    for stale in activities {
                        await stale.end(nil, dismissalPolicy: .immediate)
                    }
                    let activity = try Activity.request(attributes: attributes, content: content)
                    call.resolve(["updated": true, "started": true, "supported": true, "id": activity.id])
                } catch {
                    call.reject("Could not start Live Activity", "LIVE_ACTIVITY_ERROR", error)
                }
            }
        }
    }

    @objc public func end(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard #available(iOS 16.2, *) else {
                call.resolve(["ended": true, "supported": false])
                return
            }
            for activity in Activity<WorkoutActivityAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            call.resolve(["ended": true, "supported": true])
        }
    }

    @available(iOS 16.2, *)
    private static func makeState(from call: CAPPluginCall) -> WorkoutActivityAttributes.ContentState? {
        guard let exerciseName = call.getString("exerciseName"), !exerciseName.isEmpty else {
            return nil
        }
        let now = Date()
        let remaining = max(0, call.getDouble("timerSeconds") ?? 0)
        let total = max(1, call.getDouble("timerTotalSeconds") ?? max(remaining, 1))
        let isPaused = call.getBool("isPaused") ?? false
        let mode = call.getString("timerMode") ?? "countdown"
        var startDate: Date? = nil
        var endDate: Date? = nil
        if !isPaused {
            if mode == "countdown" {
                let elapsed = max(0, total - remaining)
                startDate = now.addingTimeInterval(-elapsed)
                endDate = now.addingTimeInterval(remaining)
            } else {
                startDate = now.addingTimeInterval(-remaining)
            }
        }
        return WorkoutActivityAttributes.ContentState(
            exerciseName: exerciseName,
            detail: call.getString("detail") ?? "",
            phase: call.getString("phase") ?? "work",
            isPaused: isPaused,
            timerMode: mode,
            timerSeconds: remaining,
            timerTotalSeconds: total,
            timerStartDate: startDate,
            timerEndDate: endDate,
            exerciseIndex: call.getInt("exerciseIndex") ?? 0,
            exerciseCount: call.getInt("exerciseCount") ?? 1,
            setNumber: call.getInt("setNumber") ?? 1,
            setCount: call.getInt("setCount") ?? 1
        )
    }
}
