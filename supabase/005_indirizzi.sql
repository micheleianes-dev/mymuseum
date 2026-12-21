-- Museoon: ogni museo ha un indirizzo descrittivo, ad es. https://museoon.com/#/il-mio-museo
-- Da eseguire una volta in Supabase: SQL Editor -> New query -> Run.

alter table public.museums add column if not exists slug text;

create or replace function public.make_slug(t text) returns text language sql immutable as $$
  select trim(both '-' from regexp_replace(translate(lower(t),'àáâäèéêëìíîïòóôöùúûüçñ','aaaaeeeeiiiioooouuuucn'),'[^a-z0-9]+','-','g'))
$$;

create or replace function public.unique_slug(t text) returns text language plpgsql as $$
declare b text := coalesce(nullif(left(public.make_slug(t),50),''),'museo'); s text; n int := 1;
begin
  if b in ('beato-angelico','amedeo-modigliani','tiziano-vecellio','renoir','11-settembre','tiziano-venezia','patagonia','crea','mine') then b := b || '-museo'; end if;
  s := b;
  while exists (select 1 from public.museums where slug = s) loop n := n + 1; s := b || '-' || n; end loop;
  return s;
end $$;

-- indirizzi per i musei già presenti
do $$ declare r record; begin
  for r in select id, title from public.museums where slug is null order by updated_at loop
    update public.museums set slug = public.unique_slug(r.title) where id = r.id;
  end loop;
end $$;
create unique index if not exists museums_slug_key on public.museums(slug);

create or replace function public.museum_save(
  p_id uuid, p_secret text, p_new_secret text,
  p_title text, p_subtitle text, p_category text, p_age text, p_author text,
  p_data jsonb, p_thumb text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_hash text; v_owner uuid; v_id uuid := p_id;
begin
  if p_title is null or char_length(btrim(p_title)) = 0 or char_length(p_title) > 80 then raise exception 'Titolo non valido'; end if;
  if p_secret is null or char_length(p_secret) < 4 then raise exception 'Chiave non valida'; end if;
  if p_new_secret is not null and char_length(p_new_secret) < 4 then raise exception 'La password deve avere almeno 4 caratteri'; end if;
  if pg_column_size(p_data) > 12000000 then raise exception 'Museo troppo grande'; end if;
  if v_id is not null then
    select owner into v_owner from museums where id = v_id;
    if not found then v_id := null; end if;
  end if;
  if v_id is null then
    insert into museums(owner, slug, title, subtitle, category, age, author, data, thumb, visibility, protected)
    values (null, public.unique_slug(p_title), btrim(p_title), left(p_subtitle,200), left(p_category,40), coalesce(nullif(p_age,''),'tutti'), left(p_author,40), p_data, p_thumb, 'public', p_new_secret is not null)
    returning id into v_id;
    insert into museum_secrets(museum_id, hash) values (v_id, crypt(coalesce(p_new_secret, p_secret), gen_salt('bf')));
    return v_id;
  end if;
  select hash into v_hash from museum_secrets where museum_id = v_id;
  if v_hash is not null then
    if crypt(p_secret, v_hash) <> v_hash then raise exception 'Password errata'; end if;
  elsif v_owner is not null and v_owner = auth.uid() then
    null; -- museo creato con il vecchio sistema: lo riconosco dall'account
  else
    raise exception 'Non puoi modificare questo museo';
  end if;
  update museums set title = btrim(p_title), subtitle = left(p_subtitle,200), category = left(p_category,40),
    age = coalesce(nullif(p_age,''),'tutti'), author = left(p_author,40), data = p_data, thumb = p_thumb,
    visibility = 'public', protected = protected or p_new_secret is not null, updated_at = now()
  where id = v_id;
  insert into museum_secrets(museum_id, hash) values (v_id, crypt(coalesce(p_new_secret, p_secret), gen_salt('bf')))
  on conflict (museum_id) do update set hash = case when p_new_secret is not null then excluded.hash else museum_secrets.hash end;
  return v_id;
end $$;


grant execute on function public.museum_save(uuid,text,text,text,text,text,text,text,jsonb,text) to anon, authenticated;
