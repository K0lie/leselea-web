// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { mergeBooks, parseDnb, parseOpenLibrary } from "../src/lookup";

const fixture = (name: string) => readFileSync(`tests/fixtures/${name}`, "utf8");

test("reads a real DNB record with its series", () => {
  expect(parseDnb(fixture("dnb-harry-potter.xml"), "9783551557414")).toEqual({
    isbn: "9783551557414",
    title: "Harry Potter und der Stein der Weisen",
    authors: ["J. K. Rowling"],
    series: "Die Harry-Potter-Serie",
    series_number: null,
    publisher: "Carlsen",
    published_year: 2018,
    pages: 334,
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
