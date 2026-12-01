export type MediaPreferences = {
  music: boolean;
  motion: boolean;
  volume: number;
  background: 'night' | 'sunset';
};
export const mediaPreferencesKey = 'jarvis-background-media-v1';
export function mediaPreferences(
  value: unknown,
  reduceMotion = false,
  saveData = false,
): MediaPreferences {
  const p = value && typeof value === 'object' ? (value as Partial<MediaPreferences>) : {};
  return {
    background: p.background === 'sunset' ? 'sunset' : 'night',
    music: typeof p.music === 'boolean' ? p.music : true,
    motion: typeof p.motion === 'boolean' ? p.motion : !reduceMotion && !saveData,
    volume:
      typeof p.volume === 'number' && Number.isFinite(p.volume)
        ? Math.max(0, Math.min(0.5, p.volume))
        : 0.15,
  };
}
export function backgroundPeriod(date = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      hourCycle: 'h23',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(date),
  );
  return hour >= 5 && hour < 11
    ? 'morning'
    : hour < 14 && hour >= 11
      ? 'noon'
      : hour >= 14 && hour < 18
        ? 'afternoon'
        : 'night';
}
