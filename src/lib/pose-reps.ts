type Point = { x: number; y: number; z: number; visibility: number };
type Frame = 'top' | 'bottom' | 'middle' | 'missing';

export const poseExercises = {
  squat: { label: 'Squat', group: 'Thân dưới' },
  pushup: { label: 'Chống đẩy', group: 'Ngực, vai, tay sau' },
} as const;
export type PoseExercise = keyof typeof poseExercises;

function angle(a: Point, b: Point, c: Point) {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z];
  const v = [c.x - b.x, c.y - b.y, c.z - b.z];
  const size = Math.hypot(...u) * Math.hypot(...v);
  if (!size) return NaN;
  const cosine = u.reduce((dot, value, i) => dot + value * v[i], 0) / size;
  return Math.acos(Math.min(1, Math.max(-1, cosine))) * (180 / Math.PI);
}

export function posePhase(exercise: PoseExercise, world: Point[], image: Point[]): Frame {
  const joints = exercise === 'squat' ? [11, 23, 25, 27] : [11, 13, 15, 23, 27];
  const sides = [0, 1].map((side) => ({
    side,
    confidence: Math.min(
      ...joints.map((i) => {
        const p = image[i + side];
        return p && p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 0.99 ? p.visibility : 0;
      }),
    ),
  }));
  const best = sides.reduce((a, b) => (a.confidence >= b.confidence ? a : b));
  if (best.confidence < 0.65 || joints.some((i) => !world[i + best.side])) return 'missing';
  const get = (i: number) => world[i + best.side];
  const joint =
    exercise === 'squat' ? angle(get(23), get(25), get(27)) : angle(get(11), get(13), get(15));
  if (!Number.isFinite(joint)) return 'missing';
  if (exercise === 'pushup') {
    const body = angle(get(11), get(23), get(27));
    const shoulder = image[11 + best.side];
    const ankle = image[27 + best.side];
    if (!(body >= 145) || Math.abs(shoulder.x - ankle.x) < Math.abs(shoulder.y - ankle.y))
      return 'missing';
  }
  if (joint >= 155) return 'top';
  if (joint <= (exercise === 'squat' ? 110 : 105)) return 'bottom';
  return 'middle';
}

export function createRepCounter() {
  let phase: 'waiting' | 'top' | 'bottom' = 'waiting';
  let previous: Frame = 'missing';
  let stableSince = 0;
  let missingSince: number | null = null;
  return (frame: Frame, now: number) => {
    if (frame !== previous) {
      previous = frame;
      stableSince = now;
    }
    if (frame === 'missing') {
      missingSince ??= now;
      if (now - missingSince >= 350) phase = 'waiting';
      return false;
    }
    if (missingSince !== null && now - missingSince >= 350) phase = 'waiting';
    missingSince = null;
    if (now - stableSince < 110) return false;
    if (frame === 'bottom' && phase === 'top') phase = 'bottom';
    if (frame !== 'top') return false;
    const rep = phase === 'bottom';
    phase = 'top';
    return rep;
  };
}
