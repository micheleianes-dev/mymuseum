-- Museoon: ogni museo ha sempre un indirizzo col titolo (anche quelli già salvati).
-- Da eseguire una volta in Supabase: SQL Editor -> New query -> Run.

create or replace function public.museums_set_slug() returns trigger language plpgsql as $$
begin
  if new.slug is null or new.slug = '' then
    new.slug := public.unique_slug(new.title);
  end if;
  return new;
end $$;

drop trigger if exists museums_slug_trg on public.museums;
create trigger museums_slug_trg before insert or update on public.museums
  for each row execute function public.museums_set_slug();

update public.museums set slug = public.unique_slug(title) where slug is null or slug = '';

select id, title, slug, visibility, updated_at from public.museums order by updated_at desc limit 10;
