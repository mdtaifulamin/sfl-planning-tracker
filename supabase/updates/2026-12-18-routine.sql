-- Planner weekly routine: tasks that repeat by weekday (Sat–Thu), each planner's own (owner = the planner) or the team routine
-- (owner null, only an admin changes it). Ticks per planner, task, routine week (its Saturday) and weekday. Safe to run twice.
create table if not exists routine_tasks (
  id         uuid primary key default gen_random_uuid(),
  owner      uuid default auth.uid(),          -- null = team routine
  title      text not null check (length(trim(title)) between 1 and 200),
  days       smallint[] not null check (cardinality(days) between 1 and 7 and days <@ array[0,1,2,3,4,5,6]::smallint[]),
  time       text not null default '' check (time = '' or time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  screen     text not null default '',
  note       text not null default '',
  sort       integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists routine_tasks_owner on routine_tasks (owner);

create table if not exists routine_ticks (
  owner   uuid not null default auth.uid(),
  task_id uuid not null references routine_tasks(id) on delete cascade,
  week    date not null,
  day     smallint not null check (day between 0 and 6),
  primary key (owner, task_id, week, day)
);

alter table routine_tasks enable row level security;
alter table routine_ticks enable row level security;
drop policy if exists read_mine_or_team on routine_tasks;
drop policy if exists write_mine on routine_tasks;
drop policy if exists update_mine on routine_tasks;
drop policy if exists delete_mine on routine_tasks;
create policy read_mine_or_team on routine_tasks for select to authenticated using (owner = auth.uid() or owner is null);
create policy write_mine on routine_tasks for insert to authenticated with check (owner = auth.uid() or (owner is null and is_admin()));
create policy update_mine on routine_tasks for update to authenticated using (owner = auth.uid() or (owner is null and is_admin())) with check (owner = auth.uid() or (owner is null and is_admin()));
create policy delete_mine on routine_tasks for delete to authenticated using (owner = auth.uid() or (owner is null and is_admin()));
drop policy if exists ticks_mine on routine_ticks;
create policy ticks_mine on routine_ticks for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
