import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";

test("moves existing books without losing anything", async () => {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role; create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    grant usage on schema auth, public to authenticated;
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
  expect((await db.query("select count(*)::int as n from books_v1")).rows).toEqual([{ n: 4 }]);
  await db.exec("set role authenticated");
  await expect(db.query("select * from books_v1")).rejects.toThrow(/permission denied/);
});
