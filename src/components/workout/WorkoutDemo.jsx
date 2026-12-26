import ExerciseDemo from '@/components/workout/ExerciseDemo';

/** Exercise demo shown during a workout. */
export default function WorkoutDemo({ exerciseName, compact = false, paused }) {
  return <ExerciseDemo exerciseName={exerciseName} compact={compact} paused={paused} />;
}
