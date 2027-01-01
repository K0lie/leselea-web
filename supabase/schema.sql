-- LeseLea database for a new Supabase project. Run once in the SQL editor.
-- Every rule about who may see what lives here, not in the web page.

begin;

create type public.reading_status as enum ('unread', 'reading', 'read');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  library_visible boolean not null default false,
  show_price boolean not null default false
);

-- Each account gets a profile, hidden until its owner shares it.
create function public.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(left(new.raw_user_meta_data ->> 'display_name', 40), ''), 'Neu dabei'));
  return new;
end;
$$;

revoke execute on function public.create_profile() from public, anon, authenticated;

create trigger on_account_created after insert on auth.users
  for each row execute function public.create_profile();

-- Accounts that already existed when this script ran.
insert into public.profiles (id, display_name)
select id, 'Neu dabei' from auth.users;

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select, update (display_name, library_visible, show_price) on public.profiles to authenticated;

create policy "members see each other's names" on public.profiles
  for select to authenticated using (true);
create policy "edit own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- One shared entry per ISBN. Everyone's library points here, so the details of
-- an edition are identical for all. Books without an ISBN get an entry too.
create table public.editions (
  id uuid primary key default gen_random_uuid(),
  isbn text unique check (isbn ~ '^97[89][0-9]{10}$'),
  title text not null check (char_length(title) between 1 and 500),
  authors text[] not null default '{}',
  series text,
  series_number text,
  -- Open Library's id of the series, the same in every language. Empty: looked up, none found.
  series_key text,
  publisher text,
  published_year smallint check (published_year between 1000 and 2200),
  pages integer check (pages > 0),
  language text check (language ~ '^[a-z]{3}$'),
  price_eur numeric(7, 2) check (price_eur >= 0),
  cover_url text check (cover_url ~ '^https://'),
  -- 'lookup' came from a book database, 'manual' was typed in by a member.
  source text not null check (source in ('lookup', 'manual')),
  -- The details that members filled in, as opposed to a book database.
  member_fields text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- One person's copy of an edition.
create table public.library (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  edition_id uuid not null references public.editions (id),
  status public.reading_status not null default 'unread',
  rating smallint check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  unique (owner_id, edition_id)
);

create index library_edition on public.library (edition_id);

-- Kept apart from the library, so sharing a library can never expose it.
create table public.private_details (
  library_id uuid primary key references public.library (id) on delete cascade,
  note text not null default '' check (char_length(note) <= 10000),
  started_on date,
  finished_on date,
  check (finished_on >= started_on)
);

alter table public.editions enable row level security;
alter table public.library enable row level security;
alter table public.private_details enable row level security;

revoke all on public.editions, public.library, public.private_details from anon, authenticated;
grant select on public.editions to authenticated;
grant select, delete, update (status, rating) on public.library to authenticated;
grant select, insert, update, delete on public.private_details to authenticated;
-- For the nightly backup.
grant select on public.profiles, public.editions, public.library, public.private_details to service_role;

create policy "see own and shared libraries" on public.library
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = owner_id and p.library_visible)
  );
create policy "edit own library" on public.library
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "remove from own library" on public.library
  for delete to authenticated using (owner_id = (select auth.uid()));

-- Uses the rule above, so a hidden library does not give away its books here.
create policy "see editions in visible libraries" on public.editions
  for select to authenticated
  using (exists (select 1 from public.library l where l.edition_id = editions.id));

create policy "only the owner uses private details" on public.private_details
  for all to authenticated
  using (exists (select 1 from public.library l where l.id = library_id and l.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.library l where l.id = library_id and l.owner_id = (select auth.uid())));

-- Members cannot write to editions directly, only through these functions.

create function public.find_edition(p_isbn text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(e) from public.editions e where e.isbn = p_isbn;
$$;

-- Puts a book into the caller's library. A known ISBN keeps its existing entry.
create function public.add_to_library(p_edition jsonb) returns uuid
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

-- Adds details from a later lookup. Only fills gaps, so corrections are kept.
create function public.complete_edition(p_id uuid, p_edition jsonb) returns jsonb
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
create function public.correct_edition(p_id uuid, p_edition jsonb) returns void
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

-- An entry without an ISBN can never be scanned again, so it goes with its last owner.
create function public.drop_unused_edition() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.editions e
  where e.id = old.edition_id and e.isbn is null
    and not exists (select 1 from public.library l where l.edition_id = e.id);
  return null;
end;
$$;

create trigger on_removed_from_library after delete on public.library
  for each row execute function public.drop_unused_edition();

revoke execute on function public.find_edition(text), public.add_to_library(jsonb),
  public.complete_edition(uuid, jsonb), public.correct_edition(uuid, jsonb), public.drop_unused_edition() from public, anon, authenticated;
grant execute on function public.find_edition(text), public.add_to_library(jsonb),
  public.complete_edition(uuid, jsonb), public.correct_edition(uuid, jsonb) to authenticated;

commit;
