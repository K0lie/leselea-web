import { expect, test } from "vitest";
import { arrange, isStack, seriesKey } from "../src/shelf";
import type { Book } from "../src/types";

const book = (title: string, more: Partial<Book> = {}): Book => ({
  id: title, edition_id: title, source: "lookup", isbn: null, title, authors: [], series: null, series_number: null,
  publisher: null, published_year: null, pages: null, language: null, price_eur: null, cover_url: null, status: "unread",
  rating: null, created_at: "2027-01-01", ...more,
});
const view = (books: Book[], options: Partial<Parameters<typeof arrange>[1]>) =>
  arrange(books, { sort: "title", status: null, search: "", ...options }).map((g) => [
    g.heading,
    ...g.items.map((item) => (isStack(item) ? { [item.series]: item.books.map((b) => b.title) } : item.title)),
  ]);

const series = [
  book("Zehn", { series: "Saat", series_number: "10", created_at: "2027-01-03" }),
  book("Mitte", { created_at: "2027-01-02" }),
  book("Zwei", { series: "Saat", series_number: "2" }),
  book("Allein", { series: "Andere" }),
];

test("sorts titles without their article", () => {
  expect(view([book("Die Wand"), book("Ärger"), book("Der Besuch")], {})).toEqual([
    [null, "Ärger", "Der Besuch", "Die Wand"],
  ]);
});

test("combines a series from two books on, in reading order", () => {
  expect(view(series, {})).toEqual([[null, "Allein", "Mitte", { Saat: ["Zwei", "Zehn"] }]]);
  // The newest volume decides where the series stands.
  expect(view(series, { sort: "added" })).toEqual([[null, { Saat: ["Zwei", "Zehn"] }, "Mitte", "Allein"]]);
});

test("shows single books when searching or sorting by rating", () => {
  expect(view(series, { search: "saat" })).toEqual([[null, "Zehn", "Zwei"]]);
  expect(view(series, { sort: "rating" })[0]).toHaveLength(5);
});

test("recognises a series in different spellings", () => {
  expect(seriesKey("Die Harry-Potter-Serie")).toBe(seriesKey("Harry Potter"));
  expect(seriesKey("Throne of glass")).toBe(seriesKey("Throne of Glass"));
  expect(seriesKey("Percy Jackson")).not.toBe(seriesKey("Percy Jackson erzählt"));
  expect(seriesKey("Die Serie")).toBe("serie");
});

test("lists authors by last name with all their books", () => {
  const books = [
    book("M", { authors: ["Anna Zweig"] }),
    book("N", { authors: ["Zoe Adler"] }),
    book("B", { authors: ["Anna Zweig"] }),
    book("Ohne"),
  ];
  expect(view(books, { sort: "author" })).toEqual([["Zoe Adler", "N"], ["Anna Zweig", "B", "M"], ["Ohne Autor", "Ohne"]]);
});

test("filters by status and every search word", () => {
  const books = [book("Momo", { authors: ["Michael Ende"], status: "read" }), book("Jim Knopf", { authors: ["Michael Ende"] })];
  expect(view(books, { search: "ende momo" })).toEqual([[null, "Momo"]]);
  expect(view(books, { status: "unread" })).toEqual([[null, "Jim Knopf"]]);
  expect(view(books, { search: "xyz" })).toEqual([]);
});
