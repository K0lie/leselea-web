-- Adds language-independent series detection and the price switch.
-- Run once in the SQL editor. If anything fails, nothing is changed.

begin;

alter table public.editions add column series_key text;
alter table public.profiles add column show_price boolean not null default false;
grant update (show_price) on public.profiles to authenticated;

create or replace function public.add_to_library(p_edition jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.editions := jsonb_populate_record(null::public.editions, p_edition);
  v_edition uuid;
  v_entry uuid;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  insert into public.editions (isbn, title, authors, series, series_number, series_key, publisher,
    published_year, pages, language, price_eur, cover_url, source)
  values (v.isbn, v.title, coalesce(v.authors, '{}'), v.series, v.series_number, v.series_key, v.publisher,
    v.published_year, v.pages, v.language, v.price_eur, v.cover_url, v.source)
  on conflict (isbn) do nothing
  returning id into v_edition;
  if v_edition is null then
    select id into strict v_edition from public.editions where isbn = v.isbn;
  end if;
  insert into public.library (owner_id, edition_id) values (auth.uid(), v_edition)
  returning id into v_entry;
  return v_entry;
end;
$$;

create or replace function public.complete_edition(p_id uuid, p_edition jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.editions := jsonb_populate_record(null::public.editions, p_edition);
  e public.editions;
begin
  if not exists (select 1 from public.library where edition_id = p_id and owner_id = auth.uid()) then
    raise exception 'This book is not in your library';
  end if;
  select * into strict e from public.editions where id = p_id for update;
  if e.source = 'manual' then
    update public.editions set
      title = coalesce(v.title, e.title), authors = coalesce(v.authors, '{}'),
      series = v.series, series_number = v.series_number, publisher = v.publisher,
      published_year = v.published_year, pages = v.pages,
      language = v.language, price_eur = v.price_eur
    where id = p_id returning * into e;
  else
    update public.editions set
      authors = case when e.authors = '{}' then coalesce(v.authors, '{}') else e.authors end,
      series = coalesce(e.series, v.series),
      series_number = coalesce(e.series_number, v.series_number),
      series_key = coalesce(e.series_key, v.series_key),
      publisher = coalesce(e.publisher, v.publisher),
      published_year = coalesce(e.published_year, v.published_year),
      pages = coalesce(e.pages, v.pages),
      language = coalesce(e.language, v.language),
      price_eur = coalesce(e.price_eur, v.price_eur),
      cover_url = coalesce(e.cover_url, v.cover_url)
    where id = p_id returning * into e;
  end if;
  return to_jsonb(e);
end;
$$;

commit;
