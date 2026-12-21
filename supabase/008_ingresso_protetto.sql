-- Museoon: i musei con password non consegnano i dati a chi non la conosce.

-- PASSO 1: funzione che apre un museo (chiede la password se è protetto)
create or replace function public.museum_get(p_id uuid, p_secret text default null)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare r record;
begin
  select data, title, age, protected into r from museums where id = p_id;
  if not found then raise exception 'Museo non trovato'; end if;
  if r.protected then
    if p_secret is null or p_secret = '' then raise exception 'PASSWORD_RICHIESTA'; end if;
    if not public.museum_check(p_id, p_secret) then raise exception 'PASSWORD_ERRATA'; end if;
  end if;
  return jsonb_build_object('data', r.data, 'title', r.title, 'age', r.age);
end $$;
grant execute on function public.museum_get(uuid, text) to anon, authenticated;

-- PASSO 2 (da eseguire dopo che il sito è aggiornato): nasconde la colonna dei dati dalla lettura diretta
revoke select on public.museums from anon, authenticated;
do $$ declare c text; begin
  select string_agg(quote_ident(column_name), ',') into c from information_schema.columns
   where table_schema = 'public' and table_name = 'museums' and column_name <> 'data';
  execute 'grant select (' || c || ') on public.museums to anon, authenticated';
end $$;
