-- Pre-production: one row per style (styles come from the app), filled in by the planner after the PP meeting.
-- pp_style_list is the light list the Pre-production tab reads: every style of every SO with buyer, season, item, qty and ship dates.
-- Everyone signed in can read; planners with write access change it (can_write + aa_read_only, like the other shared tables). Safe to run twice.
create table if not exists preproduction (
  style_id        uuid primary key references styles(id) on delete cascade,
  brand           text not null default '',
  mm              text not null default '',
  sample_approval text not null default '',
  pp_date         date,
  operations      text not null default '',
  remarks         text not null default '',
  pilot           text not null default '',
  pilot_line      text not null default '',
  pilot_start     date,
  pilot_end       date,
  remarks2        text not null default '',
  updated_by      uuid default auth.uid(),
  updated_at      timestamptz not null default now()
);

alter table preproduction enable row level security;
drop policy if exists read_all on preproduction;
drop policy if exists write_all on preproduction;
drop policy if exists update_all on preproduction;
drop policy if exists delete_all on preproduction;
create policy read_all on preproduction for select to authenticated using (true);
create policy write_all on preproduction for insert to authenticated with check (public.can_write());
create policy update_all on preproduction for update to authenticated using (true) with check (public.can_write());
create policy delete_all on preproduction for delete to authenticated using (true);
drop trigger if exists aa_read_only on preproduction;
create trigger aa_read_only before insert or update or delete on preproduction for each row execute function public.enforce_can_write();

create or replace view pp_style_list with (security_invoker = true) as
select s.id as style_id, so.so_no, so.status as so_status, b.name as buyer, s.sap_name, s.boss_style_no, s.season, s.item_type,
       coalesce(sum(l.qty), 0) as order_qty, min(l.delivery_date) as first_ship, max(l.delivery_date) as last_ship
from styles s
join sales_orders so on so.id = s.so_id
left join buyers b on b.id = so.buyer_id
left join sap_lines l on l.style_id = s.id
group by s.id, so.so_no, so.status, b.name, s.sap_name, s.boss_style_no, s.season, s.item_type;
grant select on pp_style_list to authenticated;
