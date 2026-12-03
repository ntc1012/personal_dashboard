export function isDemoEnabled(env: Record<string, string | undefined> = process.env): boolean {
  if (env.VERCEL) return env.VERCEL_ENV === 'preview';
  return env.JARVIS_ENABLE_DEMO === 'true';
}
