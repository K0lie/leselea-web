import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";

async function emptyProject(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role; create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    grant usage on schema auth, public to authenticated;
  `);
  return db;
}

// Starts two databases, which takes a while on GitHub.
test.each([true, false])("moves existing books without losing anything, with 004: %s", { timeout: 30_000 }, async (with004) => {
  const db = await emptyProject();
  await db.exec(`
    insert into auth.users (id) values ('${A}'), ('${B}');
  `);
  await db.exec(readFileSync("tests/fixtures/schema-v1.sql", "utf8"));
  await db.exec(`
    insert into books (owner_id, isbn, title, series, status, rating, created_at) values
      ('${A}', '9780143127741', 'Momo', null, 'unread', 4, '2027-01-01'),
      ('${A}', '9780143127741', 'Momo', null, 'read', null, '2027-01-02'),
      ('${B}', '9780143127741', 'Momo', 'Reihe', 'reading', 2, '2027-01-03'),
      ('${B}', null, 'Altes Buch', null, 'unread', null, '2027-01-04');
    insert into book_notes select id, title || ' ' || status from books where status <> 'reading';
  `);
  await db.exec(readFileSync("supabase/002-shared-editions.sql", "utf8"));

  expect(
    (await db.query(`
      select right(owner_id::text, 1) as who, isbn, title, series, source, status, rating, note
      from library l join editions e on e.id = edition_id
      left join private_details on library_id = l.id order by l.created_at`)).rows,
  ).toEqual([
    { who: "a", isbn: "9780143127741", title: "Momo", series: "Reihe", source: "lookup", status: "read", rating: 4, note: "Momo unread\n\nMomo read" },
    { who: "b", isbn: "9780143127741", title: "Momo", series: "Reihe", source: "lookup", status: "reading", rating: 2, note: null },
    { who: "b", isbn: null, title: "Altes Buch", series: null, source: "manual", status: "unread", rating: null, note: "Altes Buch unread" },
  ]);
  await db.exec(readFileSync("supabase/003-series-and-price.sql", "utf8"));
  if (with004) await db.exec(readFileSync("supabase/004-correct-books.sql", "utf8"));
  await db.exec(readFileSync("supabase/005-lock-isbn-data.sql", "utf8"));
  const columns = `select table_name, column_name, data_type, column_default, is_nullable
    from information_schema.columns where table_schema = 'public' and table_name not like '%_v1'
    order by table_name, column_name`;
  const functions = `select proname, regexp_replace(prosrc, '\\s+', ' ', 'g') as body, proacl::text
    from pg_proc where pronamespace = 'public'::regnamespace order by proname`;
  const fresh = await emptyProject();
  await fresh.exec(readFileSync("supabase/schema.sql", "utf8"));
  // An upgraded project ends up the same as a new one.
  expect((await db.query(columns)).rows).toEqual((await fresh.query(columns)).rows);
  expect((await db.query(functions)).rows).toEqual((await fresh.query(functions)).rows);

  expect((await db.query("select count(*)::int as n from books_v1")).rows).toEqual([{ n: 4 }]);
  await db.exec("set role authenticated");
  await expect(db.query("select * from books_v1")).rejects.toThrow(/permission denied/);
});
