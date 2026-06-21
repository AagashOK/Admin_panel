-- Post Updates & News admin page reads/writes this table.
-- Run via Supabase CLI (`supabase db push`) or paste into Dashboard → SQL Editor.

create table if not exists public.news (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  content text not null default '',
  created_at timestamptz not null default now()
);

comment on table public.news is 'News and announcements posted from admin Post Updates & News';

create index if not exists news_created_at_desc on public.news (created_at desc);

alter table public.news enable row level security;

drop policy if exists "news_select_all" on public.news;
drop policy if exists "news_insert_all" on public.news;
drop policy if exists "news_update_all" on public.news;
drop policy if exists "news_delete_all" on public.news;

create policy "news_select_all" on public.news for select using (true);
create policy "news_insert_all" on public.news for insert with check (true);
create policy "news_update_all" on public.news for update using (true) with check (true);
create policy "news_delete_all" on public.news for delete using (true);
