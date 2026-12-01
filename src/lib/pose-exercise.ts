import { z } from 'zod';

export const poseJoints = {
  knee: { label: 'Gối', indices: [23, 25, 27] },
  hip: { label: 'Hông', indices: [11, 23, 25] },
  elbow: { label: 'Khuỷu tay', indices: [11, 13, 15] },
  shoulder: { label: 'Vai', indices: [23, 11, 13] },
  ankle: { label: 'Cổ chân', indices: [25, 27, 31] },
} as const;

export const poseExerciseSchema = z
  .object({
    label: z.string().trim().min(1).max(100),
    group: z.string().trim().max(80),
    joint: z.enum(['knee', 'hip', 'elbow', 'shoulder', 'ankle']),
    posture: z.enum(['any', 'horizontal']),
    startAngle: z.number().min(0).max(180),
    endAngle: z.number().min(0).max(180),
    source: z.string().trim().max(500),
    license: z.string().trim().max(100),
  })
  .strict()
  .refine((rule) => Math.abs(rule.startAngle - rule.endAngle) >= 20, {
    message: 'Hai ngưỡng góc cần cách nhau ít nhất 20° để phân biệt hai tư thế.',
  });

export type PoseRule = z.infer<typeof poseExerciseSchema>;
export const poseRuleFileSchema = z
  .object({ version: z.literal(1), rule: poseExerciseSchema })
  .strict();
const angleSamples = z.array(z.number().min(0).max(180)).min(3).max(100);
const poseSamplesFileSchema = z
  .object({
    version: z.literal(1),
    exercise: z
      .object({
        label: z.string().trim().min(1).max(100),
        group: z.string().trim().max(80),
        joint: z.enum(['knee', 'hip', 'elbow', 'shoulder', 'ankle']),
        posture: z.enum(['any', 'horizontal']),
        source: z.string().trim().min(1).max(500),
        license: z.string().trim().min(1).max(100),
      })
      .strict(),
    samples: z.object({ start: angleSamples, end: angleSamples }).strict(),
  })
  .strict();

export function importPoseRule(value: unknown): PoseRule {
  const direct = poseRuleFileSchema.safeParse(value);
  if (direct.success) return direct.data.rule;
  const file = poseSamplesFileSchema.safeParse(value);
  if (!file.success)
    throw new Error(
      'JSON cần có version: 1 và rule, hoặc exercise và samples có nguồn, giấy phép.',
    );
  function median(values: number[]) {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return (sorted[middle] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
  }
  const { start, end } = file.data.samples;
  const thresholds = thresholdsFromSamples(median(start), median(end));
  if (!thresholds) throw new Error('Dữ liệu mẫu không phân biệt rõ hai tư thế.');
  return poseExerciseSchema.parse({ ...file.data.exercise, ...thresholds });
}
export const poseLibrarySchema = z.record(
  z.string().regex(/^(squat|pushup|[0-9a-f-]{36})$/),
  poseExerciseSchema,
);

export const poseExercises: Record<'squat' | 'pushup', PoseRule> = {
  squat: {
    label: 'Squat',
    group: 'Thân dưới',
    joint: 'knee',
    posture: 'any',
    startAngle: 155,
    endAngle: 110,
    source: '',
    license: '',
  },
  pushup: {
    label: 'Chống đẩy',
    group: 'Ngực, vai, tay sau',
    joint: 'elbow',
    posture: 'horizontal',
    startAngle: 155,
    endAngle: 105,
    source: '',
    license: '',
  },
};

export function thresholdsFromSamples(start: number, end: number) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || Math.abs(start - end) < 28) return null;
  const tolerance = Math.min(10, Math.abs(start - end) * 0.14);
  const direction = Math.sign(end - start);
  return {
    startAngle: Math.round(start + direction * tolerance),
    endAngle: Math.round(end - direction * tolerance),
  };
}
