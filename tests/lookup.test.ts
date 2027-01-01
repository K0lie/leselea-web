// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { addSeries, getOpenLibrary, mergeBooks, parseDnb, parseOpenLibrary, pickSeries } from "../src/lookup";

const fixture = (name: string) => readFileSync(`tests/fixtures/${name}`, "utf8");

test("reads a real DNB record with its series", () => {
  expect(parseDnb(fixture("dnb-harry-potter.xml"), "9783551557414")).toEqual({
    isbn: "9783551557414",
    title: "Harry Potter und der Stein der Weisen",
    authors: ["J. K. Rowling"],
    series: "Die Harry-Potter-Serie",
    series_number: null,
    series_key: null,
    original_title: null,
    publisher: "Carlsen",
    published_year: 2018,
    pages: 334,
    language: "ger",
    price_eur: 16.99,
    cover_url: null,
  });
});

test("ignores translators, related works and the publisher's own numbering", () => {
  const book = parseDnb(fixture("dnb-hobbit.xml"), "9783423715669");
  expect(book).toMatchObject({
    title: "Der kleine Hobbit",
    authors: ["J. R. R. Tolkien"],
    series: null,
    pages: 397,
    price_eur: 8.95,
  });
});

test("reports an unknown book as missing and broken XML as an error", () => {
  expect(parseDnb(fixture("dnb-none.xml"), "9780143127741")).toBeNull();
  expect(() => parseDnb("<oops", "9780143127741")).toThrow();
});

test("splits a volume of a multi-volume work", () => {
  const xml = `<r xmlns="http://www.loc.gov/MARC21/slim"><record>
    <datafield tag="245"><subfield code="a">\u0098Der\u009c Herr der Ringe</subfield>
    <subfield code="n">Teil 1.</subfield><subfield code="p">\u0098Die\u009c Gefa\u0308hrten</subfield></datafield>
  </record></r>`;
  expect(parseDnb(xml, "9783608939811")).toMatchObject({
    title: "Die Gefährten",
    series: "Der Herr der Ringe",
    series_number: "1",
  });
});

test("adds the Open Library cover and spells authors the same way", () => {
  const isbn = "9783423715669";
  const other = parseOpenLibrary(JSON.parse(fixture("ol-hobbit.json")), isbn);
  expect(other?.authors).toEqual(["J. R. R. Tolkien"]);
  const merged = mergeBooks(parseDnb(fixture("dnb-hobbit.xml"), isbn), other);
  expect(merged?.pages).toBe(397);
  expect(merged?.cover_url).toMatch(/^https:\/\/covers\.openlibrary\.org\//);
  expect(parseOpenLibrary({}, isbn)).toBeNull();
});

test("reads language and series of an English edition", () => {
  const isbn = "9781649374042";
  expect(parseOpenLibrary(JSON.parse(fixture("ol-fourth-wing.json")), isbn)).toMatchObject({
    title: "Fourth Wing",
    language: "eng",
    series: "The Empyrean",
    series_number: "1",
  });
  const series = (name: string) => {
    const book = parseOpenLibrary({ [`ISBN:${isbn}`]: { details: { title: "T", series: [name] } } }, isbn);
    return [book?.language, book?.series, book?.series_number];
  };
  expect(series("Discworld, 5")).toEqual(["eng", "Discworld", "5"]);
  expect(series("Hunger Games Series")).toEqual(["eng", "Hunger Games Series", null]);
});

test("tells a real series from a publisher's imprint", () => {
  const series = (title: string, name: string, volume = "") =>
    parseDnb(
      `<r xmlns="http://www.loc.gov/MARC21/slim"><record>
        <datafield tag="245"><subfield code="a">${title}</subfield></datafield>
        <datafield tag="490"><subfield code="a">${name}</subfield><subfield code="v">${volume}</subfield></datafield>
      </record></r>`,
      "9783551557414",
    )?.series;
  expect(series("Die Tribute von Panem X. Der Tag bricht an", "Die Tribute von Panem")).toBe("Die Tribute von Panem");
  expect(series("Skandar und der letzte Widerstand", "Skandar", "5")).toBe("Skandar");
  expect(series("Helle Barden", "Goldmann", "48687")).toBeNull();
  expect(series("Die staubsaugende Schreckschraube", "Piper Fantasy")).toBeNull();
});

test("finds the series through the original title", () => {
  const hits = [
    { title: "Dune Complete Series, 6 Books" },
    { title: "Dune", series_key: ["OL331367L"], series_name: ["Dune"], series_position: ["1"] },
    { title: "Heretics of Dune", series_key: ["OL331367L"], series_name: ["Dune"], series_position: ["5"] },
  ];
  const found = pickSeries(hits, "Heretics of dune");
  expect(found).toEqual({ key: "OL331367L", name: "Dune", position: "5" });
  expect(pickSeries(hits, "Der Wüstenplanet")).toBeNull();

  const book = parseDnb(fixture("dnb-harry-potter.xml"), "9783551557414")!;
  expect(addSeries(book, found)).toMatchObject({
    series: "Die Harry-Potter-Serie",
    series_number: "5",
    series_key: "OL331367L",
  });
  expect(addSeries(book, null).series_key).toBe("");
  expect(addSeries(book, undefined).series_key).toBeNull();
});

test("asks Open Library at most once per second", async () => {
  const times: number[] = [];
  vi.stubGlobal("fetch", async () => (times.push(Date.now()), new Response("{}")));
  await Promise.all([1, 2, 3].map(() => getOpenLibrary("https://openlibrary.org/x")));
  vi.unstubAllGlobals();
  expect(times[1] - times[0]).toBeGreaterThanOrEqual(1000);
  expect(times[2] - times[1]).toBeGreaterThanOrEqual(1000);
});
