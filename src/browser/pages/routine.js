// routine.js — "Routine": each planner's weekly routine, day-wise (Saturday–Thursday, Friday off), repeating every week. Tick a task
// for a day; ticks start fresh every Saturday. Add / edit / remove your own tasks; copy the team routine; an admin edits the team routine.
// Depends on: db, ui, lib/routine. Route: #/routine.
import { db } from '../db.js';
import { h, clear, helpNote } from '../ui.js';
import { WORK_DAYS, SCREENS, routineWeek, tasksForDay, weekProgress } from '../../lib/routine.js';

const todayIso = () => new Date().toLocaleDateString('en-CA');
const screenLabel = (hash) => SCREENS.find((s) => s.hash === hash)?.label ?? '';

export async function render(el, _params, me) {
  const isAdmin = !!me?.is_admin;
  let mode = 'mine';   // 'mine' | 'team' (admin)
  let routine = { mine: [], team: [] }, ticks = [];
  const week = routineWeek(todayIso());
  const today = new Date().getDay();
  const msg = h('div');
  const head = h('div.row.compact.routine-head');
  const board = h('div.routine-board', { id: 'routine-board' });
  const dialog = h('dialog.risk-dialog.routine-dialog', { id: 'routine-dialog' });
  el.append(h('h1', 'My weekly routine'), head, msg, board, dialog,
    helpNote('Tasks repeat by weekday, not by date. Tap a task to tick it for that day; ticks start fresh every Saturday. Friday is off. Your routine is yours only; an admin keeps a team routine that anyone can copy as a start.'));

  async function load() {
    try {
      [routine, ticks] = await Promise.all([db.listRoutine(), db.listRoutineTicks(week)]);
      msg.replaceChildren();
    } catch (ex) {
      msg.replaceChildren(h('div.notice.error', /routine_/.test(ex.message) ? 'The database update for the routine has not been run yet (supabase/updates/2026-12-18-routine.sql). Ask the admin.' : ex.message));
    }
    draw();
  }

  const tasks = () => (mode === 'team' ? routine.team : routine.mine);
  const ticked = (id, d) => ticks.some((k) => k.taskId === id && k.day === d);

  function draw() {
    const list = tasks();
    const p = weekProgress(routine.mine, ticks);
    const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
    clear(head).append(
      h('span.muted', mode === 'team' ? 'Team routine: the start every planner can copy' : 'Repeats every week · ticks clear each Saturday'),
      mode === 'mine' ? h('div.routine-progress', h('div.bar', h('div', { style: { width: `${pct}%` } })), h('b', { id: 'routine-count' }, `${p.done} of ${p.total} done this week`)) : '',
      h('span.tool-sep'),
      h('button.primary', { id: 'routine-add', type: 'button', 'data-icon': 'plus', onclick: () => openEdit(null) }, 'Add task'),
      mode === 'mine' && routine.team.length ? h('button', { id: 'routine-copy', type: 'button', onclick: copyTeam }, routine.mine.length ? 'Add team routine' : 'Use team routine') : '',
      isAdmin ? h('button', { id: 'routine-mode', type: 'button', onclick: () => { mode = mode === 'team' ? 'mine' : 'team'; draw(); } }, mode === 'team' ? 'Back to my routine' : 'Edit team routine') : '');
    if (!list.length) {
      clear(board).append(h('div.card.routine-empty', h('p', mode === 'team' ? 'The team routine is empty. Add the tasks every planner should start from.' : 'Your routine is empty.'),
        mode === 'mine' && routine.team.length ? h('p.muted', 'Tip: press "Use team routine" to start from the team\'s tasks, then change them as you like.') : ''));
      return;
    }
    clear(board).append(...WORK_DAYS.map((d) => {
      const mine = tasksForDay(list, d.n);
      const left = mine.filter((t) => !ticked(t.id, d.n)).length;
      const isToday = d.n === today && mode === 'mine';
      return h('section.routine-day', { className: `routine-day${isToday ? ' today' : ''}`, 'data-day': d.n },
        h('div.rd-head', h('b', d.name), mode === 'mine' ? h('span', { className: isToday ? 'rd-today' : left ? 'muted' : 'rd-done' }, isToday ? `Today · ${left} left` : left ? `${left} left` : mine.length ? 'All done' : '') : ''),
        h('div.rd-list', mine.length ? mine.map((t) => taskCard(t, d.n)) : h('p.muted.small', 'No tasks')));
    }));
  }

  function taskCard(t, day) {
    const on = mode === 'mine' && ticked(t.id, day);
    const meta = [t.time, screenLabel(t.screen)].filter(Boolean).join(' · ');
    return h('div.routine-task', { className: `routine-task${on ? ' on' : ''}`, 'data-task': t.id },
      h('button.rt-tick', { type: 'button', disabled: mode !== 'mine', 'aria-label': `${on ? 'Untick' : 'Tick'} ${t.title}`, onclick: () => toggle(t.id, day, !on) }, h('span.box', on ? '✓' : ''),
        h('span.rt-text', h('span.rt-title', t.title), meta ? h('span.rt-meta', meta) : '', t.note ? h('span.rt-note', t.note) : '')),
      h('span.rt-actions', t.screen ? h('a.small', { href: t.screen, title: `Open ${screenLabel(t.screen)}` }, 'Open') : '',
        h('button.rt-edit', { type: 'button', title: 'Edit task', 'aria-label': `Edit ${t.title}`, onclick: () => openEdit(t) }, 'Edit')));
  }

  async function toggle(id, day, on) {
    ticks = on ? [...ticks, { taskId: id, day }] : ticks.filter((k) => !(k.taskId === id && k.day === day));
    draw();
    try { await db.setRoutineTick(id, week, day, on); } catch (ex) { msg.replaceChildren(h('div.notice.error', ex.message)); await load(); }
  }
  async function copyTeam() {
    try { const n = await db.copyTeamRoutine(); msg.replaceChildren(h('div.notice.ok', `${n} task(s) from the team routine added to yours. Change them as you like.`)); await load(); }
    catch (ex) { msg.replaceChildren(h('div.notice.error', ex.message)); }
  }

  function openEdit(t) {
    const days = new Set(t?.days ?? (today === 5 ? [] : [today]));
    const title = h('input', { id: 'rt-title', type: 'text', value: t?.title ?? '', placeholder: 'e.g. Upload buyer ex-factory file', required: true });
    const time = h('input', { id: 'rt-time', type: 'time', value: t?.time ?? '' });
    const screen = h('select', { id: 'rt-screen' }, SCREENS.map((s) => h('option', { value: s.hash, selected: s.hash === (t?.screen ?? '') }, s.label)));
    const note = h('textarea', { id: 'rt-note', rows: 2, placeholder: 'Optional' }, t?.note ?? '');
    const err = h('div');
    const chips = h('div.chips.rt-days');
    const drawChips = () => clear(chips).append(...WORK_DAYS.map((d) => h('button.chip', { type: 'button', className: `chip${days.has(d.n) ? ' on' : ''}`, 'data-day': d.n, 'aria-pressed': String(days.has(d.n)),
      onclick: () => { if (days.has(d.n)) days.delete(d.n); else days.add(d.n); drawChips(); } }, d.short)),
      h('button.chip', { type: 'button', onclick: () => { WORK_DAYS.forEach((d) => days.add(d.n)); drawChips(); } }, 'Every working day'));
    drawChips();
    const save = async () => {
      try {
        await db.saveRoutineTask({ id: t?.id, title: title.value, days: [...days], time: time.value, screen: screen.value, note: note.value, sort: t?.sort ?? tasks().length }, { team: mode === 'team' });
        dialog.close(); await load();
      } catch (ex) { err.replaceChildren(h('div.notice.error', ex.message)); }
    };
    const remove = async () => { if (!confirm(`Remove "${t.title}" from ${mode === 'team' ? 'the team routine' : 'your routine'}?`)) return; await db.deleteRoutineTask(t.id); dialog.close(); await load(); };
    clear(dialog).append(
      h('div.risk-head', h('h2', t ? 'Edit routine task' : `Add a task to ${mode === 'team' ? 'the team routine' : 'your routine'}`), h('button.risk-close', { type: 'button', onclick: () => dialog.close() }, 'Close')),
      h('div.risk-body.rt-form',
        h('label', 'Task', title), h('div', h('span.rt-label', 'Which days'), chips),
        h('div.rt-two', h('label', 'Time (optional)', time), h('label', 'Opens which screen', screen)),
        h('label', 'Note (optional)', note), err,
        h('div.row.compact', t ? h('button.danger', { id: 'rt-delete', type: 'button', onclick: remove }, 'Remove') : '', h('span', { style: { flex: '1' } }),
          h('button', { type: 'button', onclick: () => dialog.close() }, 'Cancel'), h('button.primary', { id: 'rt-save', type: 'button', onclick: save }, 'Save task'))));
    dialog.showModal(); title.focus();
  }

  await load();
}
