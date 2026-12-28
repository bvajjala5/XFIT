import { Dumbbell, Flame, Zap, Activity, Medal, Trophy, Footprints, Wrench, Moon, Sunrise, Target, Award, Sparkles, CheckCircle2 } from 'lucide-react';

export const BADGE_ICONS = {
  Dumbbell,
  Flame,
  Zap,
  Activity,
  Medal,
  Trophy,
  Footprints,
  Wrench,
  Moon,
  Sunrise,
  Target,
  Award,
  Sparkles,
  CheckCircle2,
};

export function resolveBadgeIcon(name) {
  return BADGE_ICONS[name] || BADGE_ICONS.Award;
}
