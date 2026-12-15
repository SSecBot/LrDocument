// ---------------------------------------------------------------------------
// Düzenli görevler (Görevler): tasks that come back every day or every week. A routine is never
// "completed" for good; it is done for today (or for this week) and returns on its next day.
// Shared by the client (Görevler) and the server (push reminders).
// ---------------------------------------------------------------------------

export type Repeat = 'gunluk' | 'haftalik';
export const REPEATS: readonly Repeat[] = ['gunluk', 'haftalik'];

/** 1 = Pazartesi … 7 = Pazar */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export const WEEKDAY_SHORT: Record<number, string> = { 1: 'Pzt', 2: 'Sal', 3: 'Çar', 4: 'Per', 5: 'Cum', 6: 'Cmt', 7: 'Paz' };

interface RoutineLike {
  repeat?: string | null;
  repeatDays?: string | null;
  doneOn?: string | null;
}

export const isRoutine = (t: RoutineLike): boolean => t.repeat === 'gunluk' || t.repeat === 'haftalik';

/** Day of the week of a YYYY-MM-DD date: 1 = Pazartesi … 7 = Pazar. */
export function weekday(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Monday of the week of a YYYY-MM-DD date. */
export function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (weekday(date) - 1));
  return d.toISOString().slice(0, 10);
}

/** "1,3,5" → [1, 3, 5]; anything else is dropped. */
export function parseDays(raw: string | null | undefined): number[] {
  if (!raw) return [];
  return [...new Set(raw.split(',').map(Number))].filter((n) => Number.isInteger(n) && n >= 1 && n <= 7).sort((a, b) => a - b);
}

/** Valid stored form of the days, or null (= any day of the week). */
export function cleanDays(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const days = parseDays(raw);
  return days.length && days.length < 7 ? days.join(',') : null;
}

/**
 * A weekly routine without chosen days is done once a week, on any day; with days, it is due on each of
 * them. A daily routine is due every day.
 */
const oncePerWeek = (t: RoutineLike) => t.repeat === 'haftalik' && parseDays(t.repeatDays).length === 0;

/** Is it one of this routine's days? */
export function isDueOn(t: RoutineLike, date: string): boolean {
  if (!isRoutine(t)) return false;
  if (t.repeat === 'gunluk' || oncePerWeek(t)) return true;
  return parseDays(t.repeatDays).includes(weekday(date));
}

/** Done for that day (or, once a week, for that week)? */
export function isDoneFor(t: RoutineLike, date: string): boolean {
  if (!t.doneOn) return false;
  return oncePerWeek(t) ? weekStart(t.doneOn) === weekStart(date) : t.doneOn === date;
}

/** Süre choices in the form, in minutes. */
export const DURATIONS = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480] as const;

/** "17:00" + 150 min → "19:30" (past midnight it wraps: "23:30" + 60 → "00:30"). */
export function endTime(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number);
  const end = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
}

/** Short Turkish description: "Her gün", "Her hafta", "Pzt, Çar". */
export function repeatLabel(t: RoutineLike, tr: (s: string) => string = (s) => s): string {
  if (t.repeat === 'gunluk') return tr('Her gün');
  const days = parseDays(t.repeatDays);
  if (!days.length) return tr('Haftada bir');
  if (days.join() === '1,2,3,4,5') return tr('Hafta içi');
  if (days.join() === '6,7') return tr('Hafta sonu');
  return days.map((d) => tr(WEEKDAY_SHORT[d])).join(', ');
}
