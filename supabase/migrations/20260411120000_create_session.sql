-- Run via Supabase CLI (`supabase db push`) or paste into Dashboard -> SQL Editor -> Run once.

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  instructor_name text,
  session_date date,
  start_time time without time zone,
  "Seat_Limited" integer,
  thumbnail_url text,
  recording_url text,
  meeting_url text,
  recorded_url text,
  status text default 'not started',
  description text
);

comment on table public.sessions is 'Meeting sessions synced from admin Create Meeting page';

alter table public.sessions
  alter column id set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint 
    where conrelid = 'public.sessions'::regclass 
      and contype = 'p'
  ) then
    alter table public.sessions add primary key (id);
  end if;
end $$;

create unique index if not exists sessions_id_key on public.sessions (id);

alter table public.sessions
  add column if not exists description text;

alter table public.sessions
  add column if not exists "Seat_Limited" integer;

alter table public.sessions
  add column if not exists seat_limited integer;

alter table public.sessions
  add column if not exists seat_limit integer;

alter table public.sessions
  add column if not exists status text default 'not started';

alter table public.sessions
  add column if not exists meeting_url text;

alter table public.sessions
  add column if not exists recorded_url text;

alter table public.sessions
  add column if not exists recording_url text;

-- Compatibility: older deployments may have used `public.session` instead.
alter table if exists public.session
  add column if not exists recording_url text;

alter table if exists public.session
  add column if not exists meeting_url text;

alter table if exists public.session
  add column if not exists recorded_url text;

alter table if exists public.session
  add column if not exists status text default 'not started';

alter table if exists public.session
  alter column status set default 'not started';

update public.sessions
set status = case
  when status is null then 'not started'
  when lower(status) in ('upcoming', 'not started') then 'not started'
  when lower(status) in ('starting', 'active', 'on live', 'live') then 'on live'
  when lower(status) in ('finished', 'past') then 'finished'
  else status
end
where status is null;

update public.sessions
set status = case
  when lower(status) in ('upcoming', 'not started') then 'not started'
  when lower(status) in ('starting', 'active', 'on live', 'live') then 'on live'
  when lower(status) in ('finished', 'past') then 'finished'
  else status
end;

update public.sessions
set meeting_url = coalesce(nullif(meeting_url, ''), nullif(recording_url, ''))
where coalesce(meeting_url, '') = '';

update public.sessions
set recorded_url = coalesce(nullif(recorded_url, ''), nullif(recording_url, ''), nullif(meeting_url, ''))
where lower(coalesce(status, '')) in ('finished', 'past')
  and coalesce(recorded_url, '') = '';

do $$
begin
  if to_regclass('public.session') is not null then
    execute $sql$
      insert into public.sessions (
        id,
        title,
        instructor_name,
        session_date,
        start_time,
        "Seat_Limited",
        thumbnail_url,
        recording_url,
        meeting_url,
        recorded_url,
        status,
        description
      )
      select
        id,
        title,
        instructor_name,
        session_date,
        start_time,
        "Seat_Limited",
        thumbnail_url,
        recording_url,
        meeting_url,
        recorded_url,
        case
          when status is null then 'not started'
          when lower(status) in ('upcoming', 'not started') then 'not started'
          when lower(status) in ('starting', 'active', 'on live', 'live') then 'on live'
          when lower(status) in ('finished', 'past') then 'finished'
          else status
        end,
        description
      from public.session
      on conflict (id) do update set
        title = excluded.title,
        instructor_name = excluded.instructor_name,
        session_date = excluded.session_date,
        start_time = excluded.start_time,
        "Seat_Limited" = excluded."Seat_Limited",
        thumbnail_url = excluded.thumbnail_url,
        recording_url = excluded.recording_url,
        meeting_url = excluded.meeting_url,
        recorded_url = excluded.recorded_url,
        status = excluded.status,
        description = excluded.description
    $sql$;
  end if;
end $$;

alter table public.sessions enable row level security;

drop policy if exists "session_select_all" on public.sessions;
drop policy if exists "session_insert_all" on public.sessions;
drop policy if exists "session_update_all" on public.sessions;
drop policy if exists "session_delete_all" on public.sessions;

-- Open policies for anon/authenticated clients using the publishable key (tighten for production).
create policy "session_select_all" on public.sessions for select using (true);
create policy "session_insert_all" on public.sessions for insert with check (true);
create policy "session_update_all" on public.sessions for update using (true) with check (true);
create policy "session_delete_all" on public.sessions for delete using (true);
