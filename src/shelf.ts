import type { Book, Status } from "./types";

export type SortKey = "added" | "title" | "author" | "series" | "rating";

export const SORT_LABELS: Record<SortKey, string> = {
  added: "Zuletzt hinzugefügt",
  title: "Titel",
  author: "Autor",
  series: "Reihe",
  rating: "Bewertung",
};

export interface Group {
  heading: string | null;
  books: Book[];
}

const compare = new Intl.Collator("de", { numeric: true, sensitivity: "base" }).compare;

const sortTitle = (title: string) => title.replace(/^(der|die|das|ein|eine|the|a|an)\s+/i, "");
const byTitle = (a: Book, b: Book) => compare(sortTitle(a.title), sortTitle(b.title));
const bySeriesOrder = (a: Book, b: Book) =>
  compare(a.series_number ?? "9999", b.series_number ?? "9999") || byTitle(a, b);

function lastNameFirst(name: string): string {
  const words = name.split(" ");
  return `${words.at(-1)} ${words.slice(0, -1).join(" ")}`;
}

/** Filters, sorts and groups a library for display. */
export function arrange(
  books: Book[],
  options: { sort: SortKey; status: Status | null; search: string },
): Group[] {
  const words = options.search.toLocaleLowerCase("de").split(/\s+/).filter(Boolean);
  const shown = books.filter((book) => {
    if (options.status && book.status !== options.status) return false;
    const text = [book.title, ...book.authors, book.series, book.isbn]
      .join(" ")
      .toLocaleLowerCase("de");
    return words.every((word) => text.includes(word));
  });
  if (!shown.length) return [];

  switch (options.sort) {
    case "added":
      return [{ heading: null, books: shown.sort((a, b) => b.created_at.localeCompare(a.created_at)) }];
    case "title":
      return [{ heading: null, books: shown.sort(byTitle) }];
    case "rating":
      return [
        { heading: null, books: shown.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || byTitle(a, b)) },
      ];
    case "author":
      return group(shown, (b) => b.authors[0] ?? null, "Ohne Autor", lastNameFirst, (a, b) =>
        compare(a.series ?? "", b.series ?? "") || (a.series ? bySeriesOrder(a, b) : byTitle(a, b)),
      );
    case "series":
      return group(shown, (b) => b.series, "Ohne Reihe", sortTitle, bySeriesOrder);
  }
}

function group(
  books: Book[],
  nameOf: (book: Book) => string | null,
  otherwise: string,
  sortName: (name: string) => string,
  order: (a: Book, b: Book) => number,
): Group[] {
  const groups = new Map<string | null, Book[]>();
  for (const book of books) {
    const name = nameOf(book);
    groups.set(name, [...(groups.get(name) ?? []), book]);
  }
  return [...groups]
    .sort(([a], [b]) =>
      a === null ? 1 : b === null ? -1 : compare(sortName(a), sortName(b)),
    )
    .map(([name, members]) => ({ heading: name ?? otherwise, books: members.sort(order) }));
}
