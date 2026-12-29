import { memo } from 'react';
import ExerciseDemo from '@/components/workout/ExerciseDemo';

/** Exercise demo shown during a workout. */
function WorkoutDemo({ exerciseName, compact = false, paused }) {
  return <ExerciseDemo exerciseName={exerciseName} compact={compact} paused={paused} />;
}

export default memo(WorkoutDemo);
