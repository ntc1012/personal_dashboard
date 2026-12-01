import { poseJoints, type PoseRule } from './pose-exercise';

type Point = { x: number; y: number; z: number; visibility: number };
type Frame = 'top' | 'bottom' | 'middle' | 'missing';

function angle(a: Point, b: Point, c: Point) {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z];
  const v = [c.x - b.x, c.y - b.y, c.z - b.z];
  const size = Math.hypot(...u) * Math.hypot(...v);
  if (!size) return NaN;
  const cosine = u.reduce((dot, value, i) => dot + value * v[i], 0) / size;
  return Math.acos(Math.min(1, Math.max(-1, cosine))) * (180 / Math.PI);
}

export function measurePose(
  rule: Pick<PoseRule, 'joint' | 'posture'>,
  world: Point[],
  image: Point[],
): number | null {
  const primary = poseJoints[rule.joint].indices;
  const joints = rule.posture === 'horizontal' ? [...new Set([...primary, 11, 23, 27])] : primary;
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
  if (best.confidence < 0.65 || joints.some((i) => !world[i + best.side])) return null;
  const get = (i: number) => world[i + best.side];
  const joint = angle(get(primary[0]), get(primary[1]), get(primary[2]));
  if (!Number.isFinite(joint)) return null;
  if (rule.posture === 'horizontal') {
    const body = angle(get(11), get(23), get(27));
    const shoulder = image[11 + best.side];
    const ankle = image[27 + best.side];
    if (!(body >= 145) || Math.abs(shoulder.x - ankle.x) < Math.abs(shoulder.y - ankle.y))
      return null;
  }
  return joint;
}

export function posePhase(rule: PoseRule, measured: number | null): Frame {
  if (measured === null) return 'missing';
  if (rule.startAngle > rule.endAngle) {
    if (measured >= rule.startAngle) return 'top';
    if (measured <= rule.endAngle) return 'bottom';
  } else {
    if (measured <= rule.startAngle) return 'top';
    if (measured >= rule.endAngle) return 'bottom';
  }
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
