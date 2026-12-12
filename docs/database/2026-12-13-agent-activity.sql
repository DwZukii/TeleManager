-- When each agent last worked a number
--
-- The Performance page puts the agent who worked most recently at the top. This
-- keeps the time for it: one row per agent, the moment they last did something
-- with one of their own numbers (a call, a WhatsApp or SMS, a status, a note or
-- a document).
--
-- leads.updated_at can't be used for this, because any change sets it. An agent
-- who was only handed numbers, or whose notes an admin marked as read, would
-- look like they had just worked.
--
--   agent_activity       email and last_active_at. Admins read every row,
--                        managers their own agents', general managers the
--                        agents' under their managers. Agents can't read it.
--                        Nobody can write to it: only the trigger does. A
--                        deleted account takes its row with it.
--   note_agent_activity  the trigger on leads. A change counts only when the
--                        person making it is the agent holding the number.
--                        Being handed a number, having it taken back and
--                        clearing the "new numbers" alert don't count.
--
-- Agents start with a best guess from leads.updated_at: their latest change to a
-- number that is no longer pending, leaving out moments when many numbers
-- changed at once (hand-outs, moves, marking a whole list as read). From then on
-- it is exact.
--
-- It only adds things. No existing table, rule or row is changed.
--
-- Order: run this, then release the app. Until it has run, the page still works
-- and lists the agents with the most numbers first.
--
-- To undo:
--   drop trigger note_agent_activity on public.leads;
--   drop function public.note_agent_activity();
--   drop table public.agent_activity;

create table public.agent_activity (
  email text primary key references public.profiles (email) on update cascade on delete cascade,
  last_active_at timestamptz not null
);

comment on table public.agent_activity is
  'When each agent last worked one of their own numbers. Kept by the note_agent_activity trigger on leads.';

alter table public.agent_activity enable row level security;
revoke all on public.agent_activity from anon, authenticated;
grant select on public.agent_activity to authenticated;

-- The same people whose numbers each role can already see in leads.
create policy agent_activity_read on public.agent_activity
  for select to authenticated
  using (
    (select public.get_my_role()) = 'super_admin'
    or (
      (select public.get_my_role()) = 'manager'
      and email in (select p.email from public.profiles p where p.manager_email = (select public.get_my_email()))
    )
    or (
      (select public.get_my_role()) = 'general_manager'
      and email in (
        select a.email
        from public.profiles a
        join public.profiles m on m.email = a.manager_email
        where m.general_manager_email = (select public.get_my_email())
      )
    )
  );


-- The best guess for work done before today. It runs before the trigger is
-- made, so agents can go on saving their calls while it reads.
insert into public.agent_activity (email, last_active_at)
select l.assigned_to, max(l.updated_at)
from (
  select assigned_to, status, updated_at, count(*) over (partition by updated_at) as changed_together
  from public.leads
  where assigned_to in (select email from public.profiles where role = 'agent')
) l
where l.status <> 'Pending' and l.changed_together = 1 and l.updated_at is not null
group by l.assigned_to;


create function public.note_agent_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if new.assigned_to = public.get_my_email() then
    insert into public.agent_activity (email, last_active_at)
    values (new.assigned_to, now())
    on conflict (email) do update set last_active_at = excluded.last_active_at;
  end if;
  return null;
end;
$fn$;

revoke execute on function public.note_agent_activity() from public, anon, authenticated;

-- The conditions are checked before the function is called, so handing out or
-- taking back thousands of numbers at once costs nothing extra.
create trigger note_agent_activity
  after update on public.leads
  for each row
  when (
    new.assigned_to <> 'unassigned'
    and new.assigned_to = old.assigned_to
    and new.staff_reviewed = old.staff_reviewed
  )
  execute function public.note_agent_activity();
