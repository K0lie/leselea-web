import type { Book } from "./types";

export const SPANS = [1, 6, 12] as const;
export type Span = (typeof SPANS)[number];

export interface Period {
  /** First day of the period, at midnight local time. */
  start: Date;
  /** Newest first. */
  books: Book[];
}

/**
 * Sorts books by when they were added: one period per day for the last 30 days,
 * or one per calendar month including the current one.
 */
export function addedOverTime(books: Book[], span: Span, now = new Date()): Period[] {
  const daily = span === 1;
  const periodOf = (date: Date, back = 0) =>
    daily
      ? new Date(date.getFullYear(), date.getMonth(), date.getDate() - back)
      : new Date(date.getFullYear(), date.getMonth() - back, 1);

  const count = daily ? 30 : span;
  const periods = Array.from({ length: count }, (_, i) => ({
    start: periodOf(now, count - 1 - i),
    books: [] as Book[],
  }));
  const byStart = new Map(periods.map((period) => [period.start.getTime(), period]));
  const newestFirst = [...books].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  for (const book of newestFirst) {
    byStart.get(periodOf(new Date(book.created_at)).getTime())?.books.push(book);
  }
  return periods;
}

/** Whole numbers from 0 up to at least `highest`, in at most four even steps. */
export function scale(highest: number): number[] {
  let step = 1;
  for (let size = 1; step * 4 < highest; size *= 10) {
    step = [2 * size, 5 * size, 10 * size].find((candidate) => candidate * 4 >= highest) ?? 10 * size;
  }
  const steps = Math.max(1, Math.ceil(highest / step));
  return Array.from({ length: steps + 1 }, (_, i) => i * step);
}
