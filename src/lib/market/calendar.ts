import type { MarketSession } from './types';
export function settlementDate(date: string, calendar: MarketSession[], count = 2): string {
  if (!Number.isInteger(count) || count < 0) throw new Error('Invalid settlement count');
  if (!calendar.some((s) => s.date === date && s.open))
    throw new Error(`Trading calendar unavailable for ${date}`);
  if (count === 0) return date;
  const sessions = [
    ...new Set(
      calendar.filter((s) => (s.settlement_open ?? s.open) && s.date > date).map((s) => s.date),
    ),
  ].sort();
  if (!sessions[count - 1]) throw new Error(`Settlement calendar unavailable for ${date}`);
  return sessions[count - 1];
}
