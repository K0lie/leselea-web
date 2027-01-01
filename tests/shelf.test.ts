import { expect, test } from "vitest";
import { arrange } from "../src/shelf";
import type { Book } from "../src/types";

const book = (title: string, more: Partial<Book> = {}): Book => ({
  id: title, edition_id: title, source: "lookup", isbn: null, title, authors: [], series: null, series_number: null,
  publisher: null, published_year: null, pages: null, language: null, price_eur: null, cover_url: null, status: "unread",
  rating: null, created_at: "2027-01-01", ...more,
});
const view = (books: Book[], options: Partial<Parameters<typeof arrange>[1]>) =>
  arrange(books, { sort: "title", status: null, search: "", ...options }).map((g) => [
    g.heading,
    ...g.books.map((b) => b.title),
  ]);

test("sorts titles without their article", () => {
  expect(view([book("Die Wand"), book("Ärger"), book("Der Besuch")], {})).toEqual([
    [null, "Ärger", "Der Besuch", "Die Wand"],
  ]);
});

test("groups by series in reading order, books without a series last", () => {
  const books = [
    book("Solo"),
    book("Zehn", { series: "S", series_number: "10" }),
    book("Zwei", { series: "S", series_number: "2" }),
  ];
  expect(view(books, { sort: "series" })).toEqual([["S", "Zwei", "Zehn"], ["Ohne Reihe", "Solo"]]);
});

test("groups authors by last name", () => {
  const books = [book("M", { authors: ["Anna Zweig"] }), book("N", { authors: ["Zoe Adler"] })];
  expect(view(books, { sort: "author" }).map((g) => g[0])).toEqual(["Zoe Adler", "Anna Zweig"]);
});

test("filters by status and every search word", () => {
  const books = [book("Momo", { authors: ["Michael Ende"], status: "read" }), book("Jim Knopf", { authors: ["Michael Ende"] })];
  expect(view(books, { search: "ende momo" })).toEqual([[null, "Momo"]]);
  expect(view(books, { status: "unread" })).toEqual([[null, "Jim Knopf"]]);
  expect(view(books, { search: "xyz" })).toEqual([]);
});
