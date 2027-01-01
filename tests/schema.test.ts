import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, expect, test } from "vitest";

const ANNA = "00000000-0000-0000-0000-00000000000a";
const BEN = "00000000-0000-0000-0000-00000000000b";
const EARLY = "00000000-0000-0000-0000-00000000000e";
const ISBN = "9780143127741";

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

const add = (user: string, edition: object) =>
  as<{ id: string }>(
    user,
    `select add_to_library('${JSON.stringify({ source: "lookup", ...edition })}') as id`,
  ).then((rows) => rows[0].id);
const complete = (user: string, edition: object) =>
  as(user, `select complete_edition(edition_id, '${JSON.stringify(edition)}') from library where owner_id = '${user}'`);
const correct = (user: string, edition: object) =>
  as(user, `select correct_edition(edition_id, '${JSON.stringify(edition)}') from library`);
const share = () => as(ANNA, `update profiles set library_visible = true where id = '${ANNA}'`);

beforeAll(async () => {
  db = new PGlite();
  // The parts of Supabase the schema relies on, including its open default grants.
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users (id) values ('${EARLY}');
  `);
  await db.exec(readFileSync("supabase/schema.sql", "utf8"));
  await db.exec(`insert into auth.users values ('${ANNA}', '{"display_name":"Anna"}'), ('${BEN}', null)`);
});

let momo: string;
beforeEach(async () => {
  await db.exec("delete from library; delete from editions; update profiles set library_visible = false");
  momo = await add(ANNA, { isbn: ISBN, title: "Momo", pages: 300 });
  await as(ANNA, `update library set rating = 5 where id = '${momo}'`);
  await as(ANNA, `insert into private_details values ('${momo}', 'geheim', '2027-01-01', '2027-01-05')`);
});

test("every account gets a hidden profile", async () => {
  expect(await as(BEN, "select display_name, library_visible from profiles order by id")).toEqual([
    { display_name: "Anna", library_visible: false },
    { display_name: "Neu dabei", library_visible: false },
    { display_name: "Neu dabei", library_visible: false },
  ]);
});

test("the same ISBN is stored once and identical for everyone", async () => {
  await add(BEN, { isbn: ISBN, title: "Something else", pages: 1 });
  expect((await db.query("select count(*)::int as n from editions")).rows).toEqual([{ n: 1 }]);
  expect(await as(BEN, "select title, pages from editions")).toEqual([{ title: "Momo", pages: 300 }]);
  expect(await as(BEN, "select rating from library")).toEqual([{ rating: null }]);
});

test("a book can only be in a library once", async () => {
  await expect(add(ANNA, { isbn: ISBN, title: "Momo" })).rejects.toThrow(/duplicate key/);
});

test("a hidden library gives away neither its books nor its ratings", async () => {
  expect(await as(BEN, "select * from library")).toEqual([]);
  expect(await as(BEN, "select * from editions")).toEqual([]);
});

test("a shared library shows books and ratings but never notes or dates", async () => {
  await share();
  expect(await as(BEN, "select title, rating from library join editions e on e.id = edition_id")).toEqual([
    { title: "Momo", rating: 5 },
  ]);
  expect(await as(BEN, "select * from private_details")).toEqual([]);
  expect(await as(ANNA, "select note from private_details")).toEqual([{ note: "geheim" }]);
});

test("others cannot change, delete or annotate a shared library", async () => {
  await share();
  expect(await as(BEN, "update library set rating = 1 returning id")).toEqual([]);
  expect(await as(BEN, "delete from library returning id")).toEqual([]);
  await expect(as(BEN, `insert into private_details values ('${momo}', 'x')`)).rejects.toThrow();
  await expect(
    as(BEN, `select complete_edition(edition_id, '{"series":"x"}') from library`),
  ).rejects.toThrow(/not in your library/);
  await expect(correct(BEN, { title: "X" })).rejects.toThrow(/not in your library/);
  await expect(as(ANNA, `update library set owner_id = '${BEN}'`)).rejects.toThrow(/permission denied/);
  expect(await as(BEN, `update profiles set library_visible = false where id = '${ANNA}' returning id`)).toEqual([]);
});

test("a later lookup fills gaps but changes nothing", async () => {
  await complete(ANNA, { title: "X", pages: 1, series: "Reihe", authors: ["Michael Ende"] });
  await complete(ANNA, { series: "Andere", authors: ["Y"] });
  expect(await as(ANNA, "select title, pages, series, authors from editions")).toEqual([
    { title: "Momo", pages: 300, series: "Reihe", authors: ["Michael Ende"] },
  ]);
  await expect(as(ANNA, "update editions set title = 'X'")).rejects.toThrow(/permission denied/);
  await expect(as(ANNA, "insert into editions (title, source) values ('X', 'lookup')")).rejects.toThrow(/permission denied/);
});

test("details from the ISBN stay fixed, added ones can be changed again", async () => {
  const details = "select title, pages, series, series_key, authors, member_fields from editions";
  await complete(ANNA, { series: "Reihe", series_key: "OL1L" });
  await correct(ANNA, { title: "X", pages: 1, series: null, authors: ["Michael Ende"] });
  const fixed = { title: "Momo", pages: 300, series: "Reihe", series_key: "OL1L" };
  expect(await as(ANNA, details)).toEqual([{ ...fixed, authors: ["Michael Ende"], member_fields: ["authors"] }]);
  await correct(ANNA, { authors: ["M. Ende"] });
  expect(await as(ANNA, details)).toEqual([{ ...fixed, authors: ["M. Ende"], member_fields: ["authors"] }]);
  await correct(ANNA, { authors: [] });
  expect(await as(ANNA, details)).toEqual([{ ...fixed, authors: [], member_fields: [] }]);
  await expect(as(null, "select correct_edition(null, '{}')")).rejects.toThrow(/permission denied/);
});

test("books typed in by hand can be corrected and vanish with their last owner", async () => {
  await add(BEN, { title: "Altes Buhc", source: "manual" });
  await correct(BEN, { title: "Altes Buch", pages: 90 });
  expect(await as(BEN, "select title, pages from editions")).toEqual([{ title: "Altes Buch", pages: 90 }]);
  await as(BEN, "delete from library");
  await as(ANNA, "delete from library");
  expect((await db.query("select title from editions")).rows).toEqual([{ title: "Momo" }]);
});

test("the end of reading cannot be before its start", async () => {
  await expect(as(ANNA, "update private_details set finished_on = '2026-12-31'")).rejects.toThrow(/check constraint/);
});

test("visitors without a login get nothing", async () => {
  await share();
  for (const table of ["profiles", "editions", "library", "private_details"]) {
    await expect(as(null, `select * from ${table}`)).rejects.toThrow(/permission denied/);
  }
  await expect(as(null, `select find_edition('${ISBN}')`)).rejects.toThrow(/permission denied/);
  await expect(as(null, `select add_to_library('{}')`)).rejects.toThrow(/permission denied/);
});
