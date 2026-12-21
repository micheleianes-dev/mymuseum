-- Museoon: ogni museo creato è salvato sul server e visibile a tutti, senza registrazione.
-- La password (facoltativa) protegge solo la MODIFICA e l'eliminazione.
-- Da eseguire una volta in Supabase: SQL Editor -> New query -> Run.

create extension if not exists pgcrypto with schema extensions;

-- 1) i musei non hanno più bisogno di un proprietario; tutti pubblici
alter table public.museums alter column owner drop not null;
alter table public.museums add column if not exists protected boolean not null default false;
update public.museums set visibility = 'public';
alter table public.museums alter column visibility set default 'public';

-- 2) le chiavi di modifica stanno in una tabella che nessuno può leggere dall'esterno
create table if not exists public.museum_secrets (
  museum_id uuid primary key references public.museums(id) on delete cascade,
  hash text not null
);
alter table public.museum_secrets enable row level security;

-- 3) tutti leggono i musei; nessuno scrive direttamente (si passa dalle funzioni qui sotto)
drop policy if exists "tutti leggono i musei" on public.museums;
create policy "tutti leggono i musei" on public.museums for select using (true);
revoke insert, update, delete on public.museums from anon, authenticated;

-- 4) salva (crea o modifica)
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
    insert into museums(owner, title, subtitle, category, age, author, data, thumb, visibility, protected)
    values (null, btrim(p_title), left(p_subtitle,200), left(p_category,40), coalesce(nullif(p_age,''),'tutti'), left(p_author,40), p_data, p_thumb, 'public', p_new_secret is not null)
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

-- 5) verifica password
create or replace function public.museum_check(p_id uuid, p_secret text)
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from museum_secrets s where s.museum_id = p_id and crypt(p_secret, s.hash) = s.hash);
$$;

-- 6) elimina
create or replace function public.museum_delete(p_id uuid, p_secret text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.museum_check(p_id, p_secret) then raise exception 'Password errata'; end if;
  delete from museums where id = p_id;
end $$;

grant execute on function public.museum_save(uuid,text,text,text,text,text,text,text,jsonb,text) to anon, authenticated;
grant execute on function public.museum_check(uuid,text) to anon, authenticated;
grant execute on function public.museum_delete(uuid,text) to anon, authenticated;

-- 7) foto: chiunque può caricarle nella cartella pub/ (sola aggiunta)
drop policy if exists "caricamento pubblico foto" on storage.objects;
create policy "caricamento pubblico foto" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'museum-images' and name like 'pub/%');

-- 8) libro dei visitatori dei musei: lettura e firma per tutti
drop policy if exists "leggo guestbook" on public.guestbook;
drop policy if exists "firmo guestbook" on public.guestbook;
create policy "leggo guestbook" on public.guestbook for select using (true);
create policy "firmo guestbook" on public.guestbook for insert
  with check (slug is not null or exists (select 1 from public.museums m where m.id = museum_id));
