-- Protects what came from the ISBN, and lets members change what they added.
-- Run once in the SQL editor, after 003. Replaces 004, whether or not that has
-- been run. If anything fails, nothing is changed.

begin;

alter table public.editions add column member_fields text[] not null default '{}';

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

-- Saves details typed in by someone who owns the book, for everyone who has it.
-- What came from a book database stays as it is. Gaps can be filled, and what
-- a member filled in can be changed again. Books without a lookup are all open.
create or replace function public.correct_edition(p_id uuid, p_edition jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e public.editions;
  n public.editions;
  known jsonb;
  field text;
begin
  if not exists (select 1 from public.library where edition_id = p_id and owner_id = auth.uid()) then
    raise exception 'This book is not in your library';
  end if;
  select * into strict e from public.editions where id = p_id for update;
  known := to_jsonb(e);
  n := e;
  foreach field in array array['title', 'authors', 'series', 'series_number', 'publisher',
    'published_year', 'pages', 'language', 'price_eur']
  loop
    continue when e.source = 'lookup' and not field = any(e.member_fields)
      and known->field not in ('null', '[]');
    n := jsonb_populate_record(n, jsonb_build_object(field, p_edition->field));
    n.member_fields := array_remove(n.member_fields, field);
    if coalesce(p_edition->field, 'null') not in ('null', '[]') then
      n.member_fields := n.member_fields || field;
    end if;
  end loop;
  update public.editions set
    title = coalesce(n.title, e.title), authors = coalesce(n.authors, '{}'),
    series = n.series, series_number = n.series_number,
    -- A series typed in by a member overrules the one that was detected.
    series_key = case when n.series is distinct from e.series then '' else e.series_key end,
    publisher = n.publisher, published_year = n.published_year, pages = n.pages,
    language = n.language, price_eur = n.price_eur, member_fields = n.member_fields
  where id = p_id;
end;
$$;

revoke execute on function public.correct_edition(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.correct_edition(uuid, jsonb) to authenticated;

commit;
