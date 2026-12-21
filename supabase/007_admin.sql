-- Museoon: amministratore del sito (login + cancellazione musei).
-- La password NON è in questo file: la scegli tu al passo 2.

-- PASSO 1: tabelle e funzioni
create extension if not exists pgcrypto with schema extensions;
create table if not exists public.admin_users(username text primary key, hash text not null);
create table if not exists public.admin_sessions(token text primary key, username text not null, expires timestamptz not null);
alter table public.admin_users enable row level security;
alter table public.admin_sessions enable row level security;

create or replace function public.admin_login(p_user text, p_pass text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_hash text; v_tok text;
begin
  select hash into v_hash from admin_users where username = p_user;
  if v_hash is null or crypt(p_pass, v_hash) <> v_hash then
    perform pg_sleep(1);
    return null;
  end if;
  v_tok := encode(gen_random_bytes(24), 'hex');
  delete from admin_sessions where expires < now();
  insert into admin_sessions values (v_tok, p_user, now() + interval '12 hours');
  return v_tok;
end $$;

create or replace function public.admin_check(p_token text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from admin_sessions where token = p_token and expires > now())
$$;

create or replace function public.admin_delete_museum(p_token text, p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not admin_check(p_token) then raise exception 'Non autorizzato'; end if;
  delete from museum_secrets where museum_id = p_id;
  delete from museums where id = p_id;
  return true;
end $$;

grant execute on function public.admin_login(text, text) to anon, authenticated;
grant execute on function public.admin_check(text) to anon, authenticated;
grant execute on function public.admin_delete_museum(text, uuid) to anon, authenticated;

-- PASSO 2 (da eseguire da solo): crea l'utente. Sostituisci LA_TUA_PASSWORD con la password che vuoi.
-- insert into public.admin_users values ('admin1983', extensions.crypt('LA_TUA_PASSWORD', extensions.gen_salt('bf')))
--   on conflict (username) do update set hash = excluded.hash;
