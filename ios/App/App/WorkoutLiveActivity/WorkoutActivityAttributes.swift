import Foundation
import ActivityKit

@available(iOS 16.1, *)
public struct WorkoutActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var exerciseName: String
        public var detail: String
        public var phase: String
        public var isPaused: Bool
        public var timerMode: String
        public var timerSeconds: Double
        public var timerTotalSeconds: Double
        public var timerStartDate: Date?
        public var timerEndDate: Date?
        public var exerciseIndex: Int
        public var exerciseCount: Int
        public var setNumber: Int
        public var setCount: Int

        public init(
            exerciseName: String,
            detail: String,
            phase: String,
            isPaused: Bool,
            timerMode: String,
            timerSeconds: Double,
            timerTotalSeconds: Double,
            timerStartDate: Date?,
            timerEndDate: Date?,
            exerciseIndex: Int,
            exerciseCount: Int,
            setNumber: Int,
            setCount: Int
        ) {
            self.exerciseName = exerciseName
            self.detail = detail
            self.phase = phase
            self.isPaused = isPaused
            self.timerMode = timerMode
            self.timerSeconds = timerSeconds
            self.timerTotalSeconds = timerTotalSeconds
            self.timerStartDate = timerStartDate
            self.timerEndDate = timerEndDate
            self.exerciseIndex = exerciseIndex
            self.exerciseCount = exerciseCount
            self.setNumber = setNumber
            self.setCount = setCount
        }
    }

    public var workoutTitle: String

    public init(workoutTitle: String) {
        self.workoutTitle = workoutTitle
    }
}
