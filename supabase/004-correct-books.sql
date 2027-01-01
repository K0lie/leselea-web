-- Lets members correct book details that came from a book database.
-- Run once in the SQL editor. If anything fails, nothing is changed.

begin;

-- Adds details from a later lookup. Only fills gaps, so corrections are kept.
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
  return to_jsonb(e);
end;
$$;

-- Lets anyone who owns the book correct it, for everyone who has it.
create or replace function public.correct_edition(p_id uuid, p_edition jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.editions := jsonb_populate_record(null::public.editions, p_edition);
begin
  if not exists (select 1 from public.library where edition_id = p_id and owner_id = auth.uid()) then
    raise exception 'This book is not in your library';
  end if;
  update public.editions e set
    title = coalesce(v.title, e.title), authors = coalesce(v.authors, '{}'),
    series = v.series, series_number = v.series_number,
    -- A changed series name overrules the series that was detected.
    series_key = case when v.series is distinct from e.series then '' else e.series_key end,
    publisher = v.publisher, published_year = v.published_year, pages = v.pages,
    language = v.language, price_eur = v.price_eur
  where e.id = p_id;
end;
$$;

revoke execute on function public.correct_edition(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.correct_edition(uuid, jsonb) to authenticated;

commit;
