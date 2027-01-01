import type { Book, Status } from "./types";

export type SortKey = "added" | "title" | "author" | "rating";

/** Several books of one series, shown together as spines. */
export interface Stack {
  series: string;
  books: Book[];
}

export type Item = Book | Stack;

export interface Group {
  heading: string | null;
  items: Item[];
}

export const isStack = (item: Item): item is Stack => "books" in item;

const compare = new Intl.Collator("de", { numeric: true, sensitivity: "base" }).compare;

const withoutArticle = (title: string) => title.replace(/^(der|die|das|ein|eine|the|a|an)\s+/i, "");
const byTitle = (a: Book, b: Book) => compare(withoutArticle(a.title), withoutArticle(b.title));
const byVolume = (a: Book, b: Book) =>
  compare(a.series_number ?? "9999", b.series_number ?? "9999") || byTitle(a, b);

/** Recognises one series in different spellings: "Die Harry-Potter-Serie", "Harry Potter". */
export function seriesKey(series: string): string {
  const words = withoutArticle(series).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const telling = words.filter((word) => !/^(serie|series|reihe|saga|trilogie|trilogy)$/.test(word));
  return (telling.length ? telling : words).join(" ");
}

function lastNameFirst(name: string): string {
  const words = name.split(" ");
  return `${words.at(-1)} ${words.slice(0, -1).join(" ")}`;
}

/**
 * Combines books of the same series as soon as there are two of them. Books
 * belong together if they share the series' id or its name, so a German and an
 * English volume meet even though their series are named differently.
 */
function stack(books: Book[]): Item[] {
  let groups: { marks: Set<string>; books: Book[] }[] = [];
  const items: Item[] = [];
  for (const book of books) {
    if (!book.series) {
      items.push(book);
      continue;
    }
    const joined = { marks: new Set([`name ${seriesKey(book.series)}`]), books: [book] };
    if (book.series_key) joined.marks.add(`id ${book.series_key}`);
    const separate = groups.filter((group) => {
      if (![...group.marks].some((mark) => joined.marks.has(mark))) return true;
      group.marks.forEach((mark) => joined.marks.add(mark));
      joined.books.push(...group.books);
      return false;
    });
    groups = [...separate, joined];
  }
  for (const { books: members } of groups) {
    if (members.length < 2) items.push(...members);
    else items.push({ series: commonName(members.sort(byVolume)), books: members });
  }
  return items;
}

function commonName(books: Book[]): string {
  const count = (name: string) => books.filter((book) => book.series === name).length;
  return books.map((book) => book.series!).reduce((best, name) => (count(name) > count(best) ? name : best));
}

const nameOf = (item: Item) => withoutArticle(isStack(item) ? item.series : item.title);
const addedAt = (item: Item) =>
  isStack(item) ? item.books.map((book) => book.created_at).sort().at(-1)! : item.created_at;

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

  // Someone searching wants to see the book itself, not the series it is in.
  const combine = (some: Book[]): Item[] => (words.length ? [...some] : stack(some));
  const byName = (a: Item, b: Item) => compare(nameOf(a), nameOf(b));

  switch (options.sort) {
    case "added":
      return [
        { heading: null, items: combine(shown).sort((a, b) => addedAt(b).localeCompare(addedAt(a))) },
      ];
    case "title":
      return [{ heading: null, items: combine(shown).sort(byName) }];
    case "rating":
      return [
        { heading: null, items: shown.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || byTitle(a, b)) },
      ];
    case "author": {
      const authors = new Map<string, Book[]>();
      for (const book of shown) {
        const name = book.authors[0] ?? "";
        authors.set(name, [...(authors.get(name) ?? []), book]);
      }
      return [...authors]
        .sort(([a], [b]) => (!a ? 1 : !b ? -1 : compare(lastNameFirst(a), lastNameFirst(b))))
        .map(([name, theirs]) => ({
          heading: name || "Ohne Autor",
          items: combine(theirs).sort(byName),
        }));
    }
  }
}
