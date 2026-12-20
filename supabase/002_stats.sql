-- Museoon: guestbook e valutazioni anche per i musei di serie, conteggio visitatori, statistiche pubbliche.
-- Da eseguire una volta in Supabase: SQL Editor -> New query -> Run.

-- 1) guestbook anche per i musei di serie (campo slug al posto di museum_id)
alter table public.guestbook alter column museum_id drop not null;
alter table public.guestbook add column if not exists slug text;
alter table public.guestbook drop constraint if exists gb_target;
alter table public.guestbook add constraint gb_target check (
  (museum_id is not null and slug is null) or
  (museum_id is null and slug in ('angelico','modigliani','tizvec','renoir','s11','tiziano'))
);

drop policy if exists "leggo guestbook dei musei visibili" on public.guestbook;
drop policy if exists "firmo musei visibili" on public.guestbook;
drop policy if exists "elimino la mia firma o nel mio museo" on public.guestbook;
drop policy if exists "leggo guestbook" on public.guestbook;
drop policy if exists "firmo guestbook" on public.guestbook;

create policy "leggo guestbook" on public.guestbook for select
  using (slug is not null or exists (select 1 from public.museums m where m.id = museum_id and (m.visibility = 'public' or m.owner = auth.uid())));
create policy "firmo guestbook" on public.guestbook for insert
  with check (slug is not null or exists (select 1 from public.museums m where m.id = museum_id and (m.visibility = 'public' or m.owner = auth.uid())));
create policy "elimino la mia firma o nel mio museo" on public.guestbook for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.museums m where m.id = museum_id and m.owner = auth.uid()));

-- 2) visitatori: una riga per museo e per browser (il registro non è leggibile da fuori)
create table if not exists public.visits (
  key text not null check (char_length(key) between 1 and 64),
  visitor text not null check (char_length(visitor) between 4 and 64),
  created_at timestamptz default now(),
  primary key (key, visitor)
);
alter table public.visits enable row level security;
drop policy if exists "registro una visita" on public.visits;
create policy "registro una visita" on public.visits for insert with check (true);

-- 3) statistiche pubbliche: solo conteggi e medie
create or replace function public.museum_stats()
returns table(key text, visitors bigint, votes bigint, avg numeric)
language sql stable security definer set search_path = public as $$
  select k.key,
    (select count(*) from public.visits v where v.key = k.key),
    (select count(*) from public.guestbook g where coalesce(g.slug, g.museum_id::text) = k.key and g.stars is not null),
    (select round(avg(g.stars)::numeric, 2) from public.guestbook g where coalesce(g.slug, g.museum_id::text) = k.key and g.stars is not null)
  from (select v.key from public.visits v union select coalesce(g.slug, g.museum_id::text) from public.guestbook g) k;
$$;
grant execute on function public.museum_stats() to anon, authenticated;
