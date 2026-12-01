import { z } from 'zod';

// Vault ciphertext and credentials remain in the existing encrypted-vault flow.
export const localEventSchema = z
  .object({
    id: z.uuid(),
    owner: z.string().min(1).max(128),
    entity: z.enum(['tasks', 'study_logs', 'workouts', 'ai_usage', 'projects', 'project_configs']),
    recordId: z.uuid(),
    operation: z.enum(['create', 'update', 'archive']),
    baseVersion: z.number().int().nonnegative(),
    fields: z.record(z.string(), z.unknown()),
    createdAt: z.iso.datetime(),
  })
  .strict();

export type LocalEvent = z.infer<typeof localEventSchema>;
