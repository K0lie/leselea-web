import type { BookData } from "./types";

export type LookupResult =
  | { kind: "found"; book: BookData }
  | { kind: "not-found" }
  | { kind: "unavailable" };

const TIMEOUT_MS = 10_000;
const MARC = "http://www.loc.gov/MARC21/slim";

export function emptyBook(isbn: string | null): BookData {
  return {
    isbn,
    title: "",
    authors: [],
    series: null,
    series_number: null,
    publisher: null,
    published_year: null,
    pages: null,
    cover_url: null,
  };
}

/** Asks the German National Library and Open Library about a book. */
export async function lookupBook(isbn: string): Promise<LookupResult> {
  const [dnb, openLibrary] = await Promise.allSettled([fetchDnb(isbn), fetchOpenLibrary(isbn)]);
  const primary = dnb.status === "fulfilled" ? dnb.value : null;
  const secondary = openLibrary.status === "fulfilled" ? openLibrary.value : null;
  const book = mergeBooks(primary, secondary);
  if (book) return { kind: "found", book };
  // "Not found" is only certain when both databases answered.
  const bothAnswered = dnb.status === "fulfilled" && openLibrary.status === "fulfilled";
  return { kind: bothAnswered ? "not-found" : "unavailable" };
}

/** Takes each detail from the first source that has it. */
export function mergeBooks(a: BookData | null, b: BookData | null): BookData | null {
  if (!a || !b) return a ?? b;
  return {
    isbn: a.isbn ?? b.isbn,
    title: a.title || b.title,
    authors: a.authors.length ? a.authors : b.authors,
    series: a.series ?? b.series,
    series_number: a.series_number ?? b.series_number,
    publisher: a.publisher ?? b.publisher,
    published_year: a.published_year ?? b.published_year,
    pages: a.pages ?? b.pages,
    cover_url: a.cover_url ?? b.cover_url,
  };
}

async function get(url: string): Promise<Response> {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

async function fetchDnb(isbn: string): Promise<BookData | null> {
  const query = new URLSearchParams({
    version: "1.1",
    operation: "searchRetrieve",
    query: `num=${isbn}`,
    recordSchema: "MARC21-xml",
    maximumRecords: "5",
  });
  const response = await get(`https://services.dnb.de/sru/dnb?${query}`);
  return parseDnb(await response.text(), isbn);
}

async function fetchOpenLibrary(isbn: string): Promise<BookData | null> {
  const query = new URLSearchParams({ bibkeys: `ISBN:${isbn}`, format: "json", jscmd: "data" });
  const response = await get(`https://openlibrary.org/api/books?${query}`);
  return parseOpenLibrary(await response.json(), isbn);
}

/** Drops the DNB's invisible sorting marks and composes umlauts. */
function clean(text: string): string {
  return text.replace(/[\u0080-\u009f]/g, "").normalize("NFC").replace(/\s+/g, " ").trim();
}

/** Same spelling for initials in both sources: "J.R.R." becomes "J. R. R.". */
function tidyName(name: string): string {
  return clean(name).replace(/\.(?=\p{Lu})/gu, ". ");
}

function displayName(name: string): string {
  const [last, first] = clean(name).split(/,\s*/, 2);
  return tidyName(first ? `${first} ${last}` : last);
}

function firstNumber(text: string | null, pattern = /\d+/): number | null {
  const match = text?.match(pattern);
  return match ? Number(match[0]) : null;
}

export function parseDnb(xml: string, isbn: string): BookData | null {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  if (doc.querySelector("parsererror")) throw new Error("Unreadable answer from the DNB");
  const records = [...doc.getElementsByTagNameNS(MARC, "record")];
  const record =
    records.find((r) => fields(r, "020").some((f) => sub(f, "a") === isbn)) ?? records[0];
  if (!record) return null;

  const titleField = fields(record, "245")[0];
  if (!titleField) return null;
  const mainTitle = sub(titleField, "a") ?? "";
  const partTitle = sub(titleField, "p");
  const partNumber = sub(titleField, "n");

  const publication = fields(record, "264")[0];
  return {
    ...emptyBook(isbn),
    title: partTitle ?? mainTitle,
    authors: authorsOf(record),
    ...seriesOf(record, partTitle ? { name: mainTitle, number: partNumber } : null),
    publisher: publication ? sub(publication, "b") : null,
    published_year: firstNumber(publication ? sub(publication, "c") : null, /\d{4}/),
    pages: firstNumber(
      fields(record, "300").map((f) => sub(f, "a")).find(Boolean) ?? null,
      /\d+(?=\]?\s*(S\.|Seiten|pages|p\.))/,
    ),
  };
}

function fields(record: Element, tag: string): Element[] {
  return [...record.getElementsByTagNameNS(MARC, "datafield")].filter(
    (field) => field.getAttribute("tag") === tag,
  );
}

function sub(field: Element, code: string): string | null {
  const found = [...field.children].find((child) => child.getAttribute("code") === code);
  return clean(found?.textContent ?? "") || null;
}

function authorsOf(record: Element): string[] {
  const people = [...fields(record, "100"), ...fields(record, "700")]
    // A title here means a related work, not a contributor.
    .filter((field) => !sub(field, "t"))
    .map((field) => ({ name: sub(field, "a"), role: sub(field, "4") }));
  const named = (role: string) =>
    people.filter((p) => p.role === role && p.name).map((p) => displayName(p.name!));
  const authors = named("aut");
  return [...new Set(authors.length ? authors : named("edt"))];
}

function seriesOf(
  record: Element,
  multiVolume: { name: string; number: string | null } | null,
): Pick<BookData, "series" | "series_number"> {
  const pick = (name: string | null, number: string | null) => ({
    series: name,
    series_number: firstNumber(number)?.toString() ?? null,
  });
  const byAuthor = fields(record, "800").find((field) => sub(field, "t"));
  if (byAuthor) return pick(sub(byAuthor, "t"), sub(byAuthor, "v"));
  if (multiVolume) return pick(multiVolume.name, multiVolume.number);
  // Publishers' own lists (dtv 71566, "Hobbit Presse") have no or very high numbers.
  const other = fields(record, "490").find((field) => {
    const number = firstNumber(sub(field, "v"));
    return number !== null && number < 100;
  });
  return other ? pick(sub(other, "a"), sub(other, "v")) : pick(null, null);
}

interface OpenLibraryBook {
  title?: string;
  authors?: { name: string }[];
  publishers?: { name: string }[];
  publish_date?: string;
  number_of_pages?: number;
  cover?: { medium?: string };
}

export function parseOpenLibrary(
  json: Record<string, OpenLibraryBook>,
  isbn: string,
): BookData | null {
  const book = json[`ISBN:${isbn}`];
  if (!book?.title) return null;
  return {
    ...emptyBook(isbn),
    title: clean(book.title),
    authors: (book.authors ?? []).map((author) => tidyName(author.name)),
    publisher: book.publishers?.[0]?.name ?? null,
    published_year: firstNumber(book.publish_date ?? null, /\d{4}/),
    pages: book.number_of_pages || null,
    cover_url: book.cover?.medium?.replace(/^http:/, "https:") ?? null,
  };
}
