-- Museoon: abilita guestbook e valutazioni per il museo "Patagonia".
-- Da eseguire una volta in Supabase: SQL Editor -> New query -> Run.
alter table public.guestbook drop constraint if exists gb_target;
alter table public.guestbook add constraint gb_target check (
  (museum_id is not null and slug is null) or
  (museum_id is null and slug in ('angelico','modigliani','tizvec','renoir','s11','tiziano','patagonia'))
);
