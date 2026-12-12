-- Notifications on phones and computers
--
-- Lets Tele Manager send a notification even when the app is closed:
--
--   * straight away, when numbers are handed to an agent or moved into a
--     manager's pool (the app asks supabase/functions/notify to send it)
--   * each morning at 9:00 Malaysia time, one message to anyone with reminders
--     due or customer birthdays that day
--
-- It only adds things. No existing table, rule or row is changed.
--
--   push_devices   one row per phone or computer where someone turned
--                  notifications on: the address its browser gave us, whose it
--                  is and their language. People see and remove only their own.
--                  A deleted account takes its devices with it.
--   push_queue     the morning messages waiting to go out. The function empties
--                  it. Nobody signed in can see it.
--   push_keys      the one key pair that proves messages come from us. The
--                  function makes it the first time it is needed. Nobody signed
--                  in can see it. Don't delete the row: every device would go
--                  quiet until its owner turned notifications off and on again.
--
-- Two Supabase extensions are switched on: pg_cron (runs the daily job) and
-- pg_net (lets that job call the function).
--
-- Order: run this, then deploy the function
-- (supabase functions deploy notify --no-verify-jwt), then release the app.
--
-- To undo:
--   select cron.unschedule('morning-notifications');
--   drop function public.send_morning_notifications();
--   drop function public.save_push_device(text, text, text, text);
--   drop function public.remove_push_device(text);
--   drop table public.push_queue, public.push_devices, public.push_keys;
--   drop extension pg_net;
--   drop extension pg_cron;

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;


-- Devices ---------------------------------------------------------------------

create table public.push_devices (
  -- Only the real push services, so the function can't be pointed anywhere else.
  endpoint text primary key
    check (
      length(endpoint) <= 2000
      and endpoint ~ '^https://([a-z0-9-]+\.)+(googleapis\.com|google\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'
    ),
  email text not null references public.profiles (email) on update cascade on delete cascade,
  p256dh text not null check (length(p256dh) between 80 and 100),
  auth text not null check (length(auth) between 20 and 30),
  lang text not null default 'en' check (lang in ('en', 'ms')),
  saved_at timestamptz not null default now()
);

comment on table public.push_devices is
  'Phones and computers that get notifications: one row per browser, saved by save_push_device.';

create index push_devices_email_idx on public.push_devices (email);

alter table public.push_devices enable row level security;
revoke all on public.push_devices from anon, authenticated;
grant select on public.push_devices to authenticated;

create policy push_devices_select on public.push_devices
  for select to authenticated
  using (email = (select public.get_my_email()) and (select public.get_my_role()) is not null);


-- Saves this browser as the caller's. If it was someone else's, it moves to the
-- caller: whoever signed in last is the one holding it. A person keeps their
-- ten newest devices.
create function public.save_push_device(p_endpoint text, p_p256dh text, p_auth text, p_lang text)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  me text := public.get_my_email();
begin
  if public.get_my_role() is null then
    raise exception 'Not allowed for this account.' using errcode = '42501';
  end if;
  insert into public.push_devices (endpoint, email, p256dh, auth, lang)
  values (p_endpoint, me, p_p256dh, p_auth, case when p_lang = 'ms' then 'ms' else 'en' end)
  on conflict (endpoint) do update
    set email = excluded.email, p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang, saved_at = now();
  delete from public.push_devices
  where email = me
    and endpoint not in (select d.endpoint from public.push_devices d where d.email = me order by d.saved_at desc limit 10);
end;
$fn$;

create function public.remove_push_device(p_endpoint text)
returns void
language sql
security definer
set search_path = public
as $fn$
  delete from public.push_devices where endpoint = p_endpoint and email = public.get_my_email();
$fn$;

revoke execute on function public.save_push_device(text, text, text, text) from public, anon;
revoke execute on function public.remove_push_device(text) from public, anon;
grant execute on function public.save_push_device(text, text, text, text) to authenticated;
grant execute on function public.remove_push_device(text) to authenticated;


-- Keys --------------------------------------------------------------------------

create table public.push_keys (
  id boolean primary key default true check (id), -- never more than one row
  public_key text not null,
  private_key jsonb not null,
  created_at timestamptz not null default now()
);

comment on table public.push_keys is
  'The key pair notifications are signed with. Only the notify function reads it. Do not delete the row.';

alter table public.push_keys enable row level security;
revoke all on public.push_keys from anon, authenticated;


-- The morning message ------------------------------------------------------------

create table public.push_queue (
  id bigint generated always as identity primary key,
  email text not null references public.profiles (email) on update cascade on delete cascade,
  data jsonb not null, -- { role, reminders, birthdays }
  created_at timestamptz not null default now()
);

comment on table public.push_queue is
  'Morning notifications waiting to be sent. Filled by send_morning_notifications, emptied by the notify function.';

alter table public.push_queue enable row level security;
revoke all on public.push_queue from anon, authenticated;

-- Lines up one message for each person with something on today, and asks the
-- function to send them. Answers how many. Only people with a device are
-- counted, and on a day with nothing to say nothing is called.
create function public.send_morning_notifications()
returns integer
language plpgsql
security definer
set search_path = public
as $fn$
declare
  today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  queued integer;
begin
  -- Left over from a morning the function could not be reached.
  delete from public.push_queue;

  insert into public.push_queue (email, data)
  select p.email, jsonb_build_object('role', p.role, 'reminders', coalesce(r.total, 0), 'birthdays', coalesce(b.total, 0))
  from public.profiles p
  left join (
    select agent_email, count(*) as total
    from public.customer_reminders
    where reminder_date = today and not dismissed
    group by agent_email
  ) r on r.agent_email = p.email
  left join (
    select agent_email, count(*) as total
    from public.customers
    where extract(month from date_of_birth) = extract(month from today)
      and extract(day from date_of_birth) = extract(day from today)
    group by agent_email
  ) b on b.agent_email = p.email
  where (r.total > 0 or b.total > 0)
    and exists (select 1 from public.push_devices d where d.email = p.email);
  get diagnostics queued = row_count;

  if queued > 0 then
    -- Sent once this commits, so the function finds the queue filled.
    perform net.http_post(
      url := 'https://zzxlgfffbgiexecfxbmd.supabase.co/functions/v1/notify',
      body := '{"action": "flush"}'::jsonb,
      timeout_milliseconds := 60000
    );
  end if;
  return queued;
end;
$fn$;

revoke execute on function public.send_morning_notifications() from public, anon, authenticated;

-- 01:00 UTC is 9:00 in Malaysia, all year round.
select cron.schedule('morning-notifications', '0 1 * * *', 'select public.send_morning_notifications()');
