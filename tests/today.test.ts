import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calendarForToday, tasksForToday } from '../src/lib/today';
import type { ConnectedItem } from '../src/lib/integration-model';
import type { Task } from '../src/lib/types';

const day = '2026-12-01';

test('today includes overdue items and counts completions in Bangkok local time', () => {
  const task = (id: string, fields: Partial<Task>): Task => ({
    id,
    title: id,
    version: 1,
    due_date: day,
    project_id: null,
    priority: 'medium',
    status: 'todo',
    done_at: null,
    notes: '',
    created_at: '',
    updated_at: '',
    archived_at: null,
    ...fields,
  });
  const result = tasksForToday(
    [
      task('today', {}),
      task('overdue', { due_date: '2026-11-30' }),
      task('unscheduled', { due_date: null }),
      task('tomorrow', { due_date: '2026-12-02' }),
      task('done', { status: 'done', done_at: '2026-11-30T17:01:00Z' }),
      task('doneYesterday', { status: 'done', done_at: '2026-11-30T16:59:00Z' }),
      task('archived', { archived_at: '2026-12-01T06:00:00Z' }),
    ],
    day,
  );
  assert.deepEqual(
    result.open.map((item) => item.id),
    ['overdue', 'today'],
  );
  assert.deepEqual(
    result.completed.map((item) => item.id),
    ['done'],
  );
});

test('today calendar respects all-day exclusive end and includes ongoing events', () => {
  const event = (
    id: string,
    starts_at: string,
    ends_at: string,
    all_day = false,
  ): ConnectedItem => ({
    id,
    external_id: id,
    title: id,
    starts_at,
    ends_at,
    all_day,
    kind: 'event',
    status: 'confirmed',
    url: '',
    due_date: null,
    connection_id: 'calendar',
    checked_at: '',
    source_updated_at: '',
  });
  const result = calendarForToday(
    [
      event('endedAllDay', '2026-11-30', day, true),
      event('activeAllDay', '2026-11-30', '2026-12-02', true),
      event('past', '2026-12-01T03:00:00Z', '2026-12-01T04:00:00Z'),
      event('ongoing', '2026-12-01T04:00:00Z', '2026-12-01T06:00:00Z'),
      event('upcoming', '2026-12-01T08:00:00Z', '2026-12-01T09:00:00Z'),
      event('tomorrow', '2026-12-01T17:00:00Z', '2026-12-01T18:00:00Z'),
    ],
    day,
    new Date('2026-12-01T05:00:00Z'),
  );
  assert.deepEqual(
    result.map((item) => item.id),
    ['activeAllDay', 'ongoing', 'upcoming'],
  );
});
