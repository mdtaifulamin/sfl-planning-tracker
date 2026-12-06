// routine.js — the planner's weekly routine: tasks repeat by weekday (not by date), work week Saturday–Thursday (Friday off).
// Ticks belong to a routine week named by its Saturday, so they start fresh every Saturday without deleting anything.
// Depends on: nothing. Used by: pages/routine.js, dbSupabase / dbDemo.

export const WORK_DAYS = [[6, 'Sat', 'Saturday'], [0, 'Sun', 'Sunday'], [1, 'Mon', 'Monday'], [2, 'Tue', 'Tuesday'], [3, 'Wed', 'Wednesday'], [4, 'Thu', 'Thursday']]
  .map(([n, short, name]) => ({ n, short, name }));
const WORK = new Set(WORK_DAYS.map((d) => d.n));

/** screens a task can open */
export const SCREENS = [
  { label: 'None', hash: '' }, { label: 'Today', hash: '#/today' }, { label: 'Orders', hash: '#/orders' }, { label: 'Upload', hash: '#/upload' },
  { label: 'Daily uploads', hash: '#/daily' }, { label: 'Fabric received', hash: '#/received' }, { label: 'Shipments file', hash: '#/shipments' },
  { label: 'Missing POs', hash: '#/shipments?missing=1' }, { label: 'New in buyer file', hash: '#/shipments?new=1' }, { label: 'Forecast', hash: '#/forecast' },
  { label: 'Daily shipped', hash: '#/shipped' }, { label: 'Settings', hash: '#/settings' },
];

/** @param {string} iso 'YYYY-MM-DD' @returns {string} the Saturday on or before it */
export function routineWeek(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 1) % 7));
  return d.toISOString().slice(0, 10);
}

/** tasks of one weekday, by time (tasks without a time last), then by their order */
export function tasksForDay(tasks, day) {
  return tasks.filter((t) => (t.days ?? []).includes(day))
    .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99') || (a.sort ?? 0) - (b.sort ?? 0) || a.title?.localeCompare?.(b.title ?? '') || 0);
}

/** @param {{id:string, days:number[]}[]} tasks @param {{taskId:string, day:number}[]} ticks of this week */
export function weekProgress(tasks, ticks) {
  const slots = new Set();
  for (const t of tasks) for (const d of t.days ?? []) if (WORK.has(d)) slots.add(`${t.id}|${d}`);
  return { done: ticks.filter((k) => slots.has(`${k.taskId}|${k.day}`)).length, total: slots.size };
}

/** a task as typed, made safe; null when it has no title or no working day */
export function cleanTask(t) {
  const title = String(t?.title ?? '').trim();
  const days = [...new Set((t?.days ?? []).map(Number).filter((d) => WORK.has(d)))].sort((a, b) => WORK_DAYS.findIndex((x) => x.n === a) - WORK_DAYS.findIndex((x) => x.n === b));
  if (!title || !days.length) return null;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(t.time ?? '') ? t.time : '';
  const screen = SCREENS.some((s) => s.hash === t.screen) ? t.screen : '';
  return { title: title.slice(0, 200), days, time, screen, note: String(t.note ?? '').trim().slice(0, 500) };
}
