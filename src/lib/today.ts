import { dateKey, taskBuckets } from './domain';
import type { ConnectedItem } from './integration-model';
import type { Task } from './types';

export function tasksForToday(tasks: Task[], day: string) {
  const { overdue, today } = taskBuckets(tasks, day);
  const priority = { high: 0, medium: 1, low: 2 };
  return {
    open: [...overdue, ...today].sort(
      (a, b) =>
        Number(a.due_date === day) - Number(b.due_date === day) ||
        priority[a.priority] - priority[b.priority] ||
        (a.due_date || '').localeCompare(b.due_date || ''),
    ),
    completed: tasks.filter(
      (task) =>
        !task.archived_at &&
        task.status === 'done' &&
        task.done_at &&
        dateKey(new Date(task.done_at)) === day,
    ),
  };
}

export function calendarForToday(items: ConnectedItem[], day: string, now?: Date | null) {
  const start = Date.parse(day + 'T00:00:00+07:00');
  const end = start + 86_400_000;
  const from = Math.max(start, now?.getTime() ?? start);
  return items
    .filter((item) => {
      if (item.kind !== 'event' || !item.starts_at || item.status === 'cancelled') return false;
      if (item.all_day)
        return (
          item.starts_at <= day && (item.ends_at ? item.ends_at > day : item.starts_at === day)
        );
      const begins = Date.parse(item.starts_at);
      return begins < end && (item.ends_at ? Date.parse(item.ends_at) > from : begins >= from);
    })
    .sort(
      (a, b) =>
        Number(b.all_day) - Number(a.all_day) ||
        (a.all_day && b.all_day
          ? a.starts_at!.localeCompare(b.starts_at!)
          : Date.parse(a.starts_at!) - Date.parse(b.starts_at!)),
    );
}
