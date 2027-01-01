-- LeseLea database. Run once in the Supabase SQL editor.
-- Every rule about who may see what lives here, not in the web page.

begin;

create type public.reading_status as enum ('unread', 'reading', 'read');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  library_visible boolean not null default false
);

create table public.books (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  isbn text check (isbn ~ '^97[89][0-9]{10}$'),
  title text not null check (char_length(title) between 1 and 500),
  authors text[] not null default '{}',
  series text,
  series_number text,
  publisher text,
  published_year smallint check (published_year between 1000 and 2200),
  pages integer check (pages > 0),
  cover_url text check (cover_url ~ '^https://'),
  status public.reading_status not null default 'unread',
  rating smallint check (rating between 1 and 5),
  created_at timestamptz not null default now()
);

create index books_owner_isbn on public.books (owner_id, isbn);

-- Notes have their own table, so sharing a library can never expose them.
create table public.book_notes (
  book_id uuid primary key references public.books (id) on delete cascade,
  body text not null check (char_length(body) <= 10000)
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
alter table public.books enable row level security;
alter table public.book_notes enable row level security;

-- Nothing for visitors who are not logged in.
revoke all on public.profiles, public.books, public.book_notes from anon, authenticated;
grant select, update (display_name, library_visible) on public.profiles to authenticated;
grant select, insert, update, delete on public.books, public.book_notes to authenticated;

create policy "members see each other's names" on public.profiles
  for select to authenticated using (true);
create policy "edit own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "see own and shared books" on public.books
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = owner_id and p.library_visible)
  );
create policy "add own books" on public.books
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "edit own books" on public.books
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "delete own books" on public.books
  for delete to authenticated using (owner_id = (select auth.uid()));

create policy "only the owner uses notes" on public.book_notes
  for all to authenticated
  using (exists (select 1 from public.books b where b.id = book_id and b.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.books b where b.id = book_id and b.owner_id = (select auth.uid())));

commit;
