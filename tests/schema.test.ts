import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, expect, test } from "vitest";

const ANNA = "00000000-0000-0000-0000-00000000000a";
const BEN = "00000000-0000-0000-0000-00000000000b";
const EARLY = "00000000-0000-0000-0000-00000000000e";

let db: PGlite;

/** Runs SQL the way the web page would, logged in as the given person. */
async function as<T = Record<string, unknown>>(user: string | null, sql: string): Promise<T[]> {
  await db.exec(
    `set role ${user ? "authenticated" : "anon"}; select set_config('test.uid', '${user ?? ""}', false);`,
  );
  try {
    return (await db.query<T>(sql)).rows;
  } finally {
    await db.exec("reset role");
  }
}

beforeAll(async () => {
  db = new PGlite();
  // The parts of Supabase the schema relies on, including its open default grants.
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    insert into auth.users (id) values ('${EARLY}');
  `);
  await db.exec(readFileSync("supabase/schema.sql", "utf8"));
  await db.exec(`insert into auth.users values ('${ANNA}', '{"display_name":"Anna"}'), ('${BEN}', null)`);
});

beforeEach(async () => {
  await db.exec("delete from public.books; update public.profiles set library_visible = false");
  await as(ANNA, "insert into books (title, rating) values ('Momo', 5)");
  await as(ANNA, "insert into book_notes select id, 'geheim' from books");
});

const share = () => as(ANNA, `update profiles set library_visible = true where id = '${ANNA}'`);

test("every account gets a hidden profile", async () => {
  expect(await as(BEN, "select display_name, library_visible from profiles order by id")).toEqual([
    { display_name: "Anna", library_visible: false },
    { display_name: "Neu dabei", library_visible: false },
    { display_name: "Neu dabei", library_visible: false },
  ]);
});

test("a hidden library is invisible to others, including its ratings", async () => {
  expect(await as(BEN, "select * from books")).toEqual([]);
  expect(await as(ANNA, "select title from books")).toEqual([{ title: "Momo" }]);
});

test("a shared library shows books and ratings but never notes", async () => {
  await share();
  expect(await as(BEN, "select title, rating from books")).toEqual([{ title: "Momo", rating: 5 }]);
  expect(await as(BEN, "select * from book_notes")).toEqual([]);
  expect(await as(ANNA, "select body from book_notes")).toEqual([{ body: "geheim" }]);
});

test("others cannot change, delete or annotate a shared library", async () => {
  await share();
  const [{ id }] = await as<{ id: string }>(BEN, "select id from books");
  expect(await as(BEN, "update books set rating = 1 returning id")).toEqual([]);
  expect(await as(BEN, "delete from books returning id")).toEqual([]);
  await expect(as(BEN, `insert into book_notes values ('${id}', 'x')`)).rejects.toThrow();
  await expect(as(BEN, `insert into books (title, owner_id) values ('x', '${ANNA}')`)).rejects.toThrow(/row-level security/);
  expect(await as(ANNA, "select rating from books")).toEqual([{ rating: 5 }]);
});

test("nobody can share someone else's library or hand over a book", async () => {
  expect(await as(BEN, `update profiles set library_visible = true where id = '${ANNA}' returning id`)).toEqual([]);
  await expect(as(ANNA, `update books set owner_id = '${BEN}'`)).rejects.toThrow(/row-level security/);
});

test("visitors without a login get nothing", async () => {
  await share();
  for (const table of ["profiles", "books", "book_notes"]) {
    await expect(as(null, `select * from ${table}`)).rejects.toThrow(/permission denied/);
  }
});

test("the same book can be owned twice, invalid data is refused", async () => {
  await as(ANNA, "insert into books (title, isbn) values ('A', '9780143127741'), ('A', '9780143127741')");
  await expect(as(ANNA, "insert into books (title, rating) values ('A', 6)")).rejects.toThrow();
  await expect(as(ANNA, "insert into books (title, isbn) values ('A', '123')")).rejects.toThrow();
});
