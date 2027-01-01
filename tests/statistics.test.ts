import { expect, test } from "vitest";
import { addedOverTime, scale } from "../src/statistics";
import type { Book } from "../src/types";

const now = new Date(2027, 0, 1, 14);
const at = (...date: [number, number, number, number?]) =>
  ({ id: date.join("-"), created_at: new Date(...date).toISOString() }) as Book;
const counts = (books: Book[], span: 1 | 6 | 12) =>
  addedOverTime(books, span, now).map((period) => period.books.length);

test("counts one bar per calendar month", () => {
  const books = [at(2027, 0, 1), at(2026, 11, 31, 23), at(2026, 11, 1), at(2026, 7, 1), at(2026, 6, 31, 23)];
  expect(counts(books, 6)).toEqual([1, 0, 0, 0, 2, 1]);
  expect(counts(books, 12).reduce((a, b) => a + b)).toBe(5);
  expect(addedOverTime(books, 12, now)[0].start).toEqual(new Date(2026, 1, 1));
});

test("counts one bar per day for a month, newest book first", () => {
  const books = [at(2026, 11, 3), at(2026, 11, 2), at(2027, 0, 1, 8), at(2027, 0, 1, 12)];
  const days = addedOverTime(books, 1, now);
  expect(days).toHaveLength(30);
  expect(days[0].start).toEqual(new Date(2026, 11, 3));
  expect(days[0].books).toHaveLength(1);
  expect(days[29].books.map((book) => book.id)).toEqual(["2027-0-1-12", "2027-0-1-8"]);
});

test("labels the axis in even whole steps", () => {
  expect(scale(0)).toEqual([0, 1]);
  expect(scale(3)).toEqual([0, 1, 2, 3]);
  expect(scale(7)).toEqual([0, 2, 4, 6, 8]);
  expect(scale(35)).toEqual([0, 10, 20, 30, 40]);
  expect(scale(70)).toEqual([0, 20, 40, 60, 80]);
});
