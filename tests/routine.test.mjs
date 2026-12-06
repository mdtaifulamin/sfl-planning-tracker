import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORK_DAYS, routineWeek, tasksForDay, weekProgress, cleanTask, SCREENS } from '../src/lib/routine.js';

test('work week Saturday to Thursday; Friday is off', () => {
  assert.deepEqual(WORK_DAYS.map((d) => d.short), ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu']);
  assert.deepEqual(WORK_DAYS.map((d) => d.n), [6, 0, 1, 2, 3, 4]);
});

test('routine week is named by its Saturday (ticks start fresh every Saturday)', () => {
  assert.equal(routineWeek('2026-12-05'), '2026-12-05');   // Saturday
  assert.equal(routineWeek('2026-12-06'), '2026-12-05');   // Sunday
  assert.equal(routineWeek('2026-12-10'), '2026-12-05');   // Thursday
  assert.equal(routineWeek('2026-12-11'), '2026-12-05');   // Friday (off) still the same week
  assert.equal(routineWeek('2026-12-12'), '2026-12-12');
});

test('a day shows its tasks by time (no time last), then by order', () => {
  const tasks = [{ id: 'a', title: 'A', days: [0, 3], time: '12:00', sort: 2 }, { id: 'b', title: 'B', days: [0], time: '', sort: 1 },
    { id: 'c', title: 'C', days: [0, 1], time: '09:00', sort: 3 }, { id: 'd', title: 'D', days: [1], time: '08:00', sort: 0 }];
  assert.deepEqual(tasksForDay(tasks, 0).map((t) => t.id), ['c', 'a', 'b']);
  assert.deepEqual(tasksForDay(tasks, 1).map((t) => t.id), ['d', 'c']);
});

test('week progress counts each task on each of its working days; Friday never counts', () => {
  const tasks = [{ id: 'a', days: [6, 0, 1, 2, 3, 4] }, { id: 'b', days: [0, 3, 5] }];
  const ticks = [{ taskId: 'a', day: 6 }, { taskId: 'b', day: 0 }, { taskId: 'gone', day: 0 }];
  assert.deepEqual(weekProgress(tasks, ticks), { done: 2, total: 8 });
});

test('cleanTask: title trimmed and required, days kept to working days without repeats, time HH:MM or empty, screen from the list', () => {
  assert.deepEqual(cleanTask({ title: '  Upload buyer file ', days: [3, 0, 0, 5, 9], time: '12:00', screen: '#/shipments', note: ' x ' }),
    { title: 'Upload buyer file', days: [0, 3], time: '12:00', screen: '#/shipments', note: 'x' });
  assert.equal(cleanTask({ title: '', days: [0] }), null);
  assert.equal(cleanTask({ title: 'A', days: [5] }), null, 'needs at least one working day');
  assert.equal(cleanTask({ title: 'A', days: [1], time: '25:99', screen: 'http://evil' }).time, '');
  assert.equal(cleanTask({ title: 'A', days: [1], screen: 'http://evil' }).screen, '');
  assert.ok(SCREENS.some((s) => s.label === 'Missing POs' && s.hash === '#/shipments?missing=1'));
});
