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
    series_key: null,
    publisher: null,
    published_year: null,
    pages: null,
    language: null,
    price_eur: null,
    cover_url: null,
  };
}

/** Asks the German National Library and Open Library about a book. */
export async function lookupBook(isbn: string): Promise<LookupResult> {
  const [dnb, openLibrary, byIsbn] = await Promise.allSettled([
    fetchDnb(isbn),
    fetchOpenLibrary(isbn),
    searchSeries({ q: `isbn:${isbn}` }),
  ]);
  const primary = dnb.status === "fulfilled" ? dnb.value : null;
  const secondary = openLibrary.status === "fulfilled" ? openLibrary.value : null;
  const book = mergeBooks(primary, secondary);
  if (book) {
    const first = byIsbn.status === "fulfilled" ? byIsbn.value : undefined;
    return { kind: "found", book: addSeries(book, first || (await seriesByOriginal(primary, first))) };
  }
  // "Not found" is only certain when both databases answered.
  const bothAnswered = dnb.status === "fulfilled" && openLibrary.status === "fulfilled";
  return { kind: bothAnswered ? "not-found" : "unavailable" };
}

export interface WorkSeries {
  key: string;
  name: string;
  position: string | null;
}

/** `null` means looked up without a result, `undefined` that the lookup failed. */
type SeriesAnswer = WorkSeries | null | undefined;

/** Keeps the name from the edition's own language, and adds what is missing. */
export function addSeries(book: BookData, found: SeriesAnswer): BookData {
  if (!found) return { ...book, series_key: found === null ? "" : null };
  return {
    ...book,
    series: book.series ?? found.name,
    series_number: book.series_number ?? found.position,
    series_key: found.key,
  };
}

/** Translations are often missing at Open Library, but the original is known. */
async function seriesByOriginal(
  book: DnbBook | null,
  byIsbn: SeriesAnswer,
): Promise<SeriesAnswer> {
  if (!book?.original_title || !book.authors[0]) return byIsbn;
  const author = book.authors[0].split(" ").at(-1)!;
  try {
    return await searchSeries({ title: book.original_title, author }, book.original_title);
  } catch {
    return undefined;
  }
}

async function searchSeries(
  terms: Record<string, string>,
  exactTitle?: string,
): Promise<WorkSeries | null> {
  const query = new URLSearchParams({ ...terms, fields: "title,series*", limit: "10" });
  const response = await getOpenLibrary(`https://openlibrary.org/search.json?${query}`);
  return pickSeries((await response.json()).docs ?? [], exactTitle);
}

interface SearchHit {
  title: string;
  series_key?: string[];
  series_name?: string[];
  series_position?: string[];
}

export function pickSeries(hits: SearchHit[], exactTitle?: string): WorkSeries | null {
  const plain = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const hit = hits.find(
    (h) => h.series_key?.[0] && h.series_name?.[0] && (!exactTitle || plain(h.title) === plain(exactTitle)),
  );
  return hit
    ? { key: hit.series_key![0], name: hit.series_name![0], position: hit.series_position?.[0] || null }
    : null;
}

/** Takes each detail from the first source that has it. */
export function mergeBooks(a: BookData | null, b: BookData | null): BookData | null {
  if (!a || !b) return a ?? b;
  return {
    isbn: a.isbn ?? b.isbn,
    title: a.title || b.title,
    authors: a.authors.length ? a.authors : b.authors,
    // Name and number must come from the same source to fit together.
    series: a.series ?? b.series,
    series_number: a.series ? a.series_number : b.series_number,
    series_key: a.series_key ?? b.series_key,
    publisher: a.publisher ?? b.publisher,
    published_year: a.published_year ?? b.published_year,
    pages: a.pages ?? b.pages,
    language: a.language ?? b.language,
    price_eur: a.price_eur ?? b.price_eur,
    cover_url: a.cover_url ?? b.cover_url,
  };
}

async function get(url: string): Promise<Response> {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

let nextTurn = 0;

/** Open Library allows one request per second: openlibrary.org/developers/api */
export async function getOpenLibrary(url: string): Promise<Response> {
  const wait = Math.max(0, nextTurn - Date.now());
  nextTurn = Date.now() + wait + 1100;
  await new Promise((resolve) => setTimeout(resolve, wait));
  return get(url);
}

/** The DNB also knows which book a translation is based on. */
type DnbBook = BookData & { original_title: string | null };

async function fetchDnb(isbn: string): Promise<DnbBook | null> {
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
  const query = new URLSearchParams({ bibkeys: `ISBN:${isbn}`, format: "json", jscmd: "details" });
  const response = await getOpenLibrary(`https://openlibrary.org/api/books?${query}`);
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

export function parseDnb(xml: string, isbn: string): DnbBook | null {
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
    language: fields(record, "041").map((f) => sub(f, "a")).find(Boolean) ?? null,
    price_eur: germanPrice(fields(record, "020").map((f) => sub(f, "c"))),
    original_title: fields(record, "240").map((f) => sub(f, "a")).find(Boolean) ?? null,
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

/** Reads "Festeinband : EUR 16.99 (DE), EUR 17.50 (AT)" as 16.99. */
function germanPrice(texts: (string | null)[]): number | null {
  const match = texts.join(" ").match(/EUR\s*(\d+)(?:[.,](\d{2}))?\s*\(DE\)/);
  return match ? Number(`${match[1]}.${match[2] ?? "00"}`) : null;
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
  const byAuthor = fields(record, "800").find((field) => {
    const name = sub(field, "t");
    // Some entries read "Der ... Band der Tintenwelt-Reihe".
    return name && !name.includes("...");
  });
  if (byAuthor) return pick(sub(byAuthor, "t"), sub(byAuthor, "v"));
  if (multiVolume) return pick(multiVolume.name, multiVolume.number);
  // Publishers also list their own imprints here ("dtv 71566", "Piper Fantasy").
  // A real series has a low volume number or shares a word with the title.
  const title = fields(record, "245").map((field) => sub(field, "a")).join(" ").toLowerCase();
  const other = fields(record, "490").find((field) => {
    const number = firstNumber(sub(field, "v"));
    if (number !== null) return number < 100;
    const words = sub(field, "a")?.toLowerCase().match(/\p{L}{5,}/gu) ?? [];
    return words.some((word) => title.includes(word));
  });
  return other ? pick(sub(other, "a"), sub(other, "v")) : pick(null, null);
}

interface OpenLibraryDetails {
  title?: string;
  authors?: { name: string }[];
  publishers?: string[];
  publish_date?: string;
  number_of_pages?: number;
  languages?: { key: string }[];
  series?: string[];
  covers?: number[];
}

export function parseOpenLibrary(
  json: Record<string, { details?: OpenLibraryDetails }>,
  isbn: string,
): BookData | null {
  const book = json[`ISBN:${isbn}`]?.details;
  if (!book?.title) return null;
  // For example "The Empyrean (#1)" or "Discworld, 5".
  const series = book.series?.[0]?.match(/^(.*?)(?:[\s,;(]*(?:#|vol\.?|book|bk\.?)?\s*(\d{1,2})\)?)?$/i);
  const cover = book.covers?.find((id) => id > 0);
  return {
    ...emptyBook(isbn),
    title: clean(book.title),
    authors: (book.authors ?? []).map((author) => tidyName(author.name)),
    series: (series && clean(series[1])) || null,
    series_number: series?.[2] ?? null,
    publisher: book.publishers?.[0] ?? null,
    published_year: firstNumber(book.publish_date ?? null, /\d{4}/),
    pages: book.number_of_pages || null,
    language: book.languages?.[0]?.key.match(/[a-z]{3}$/)?.[0] ?? languageOf(isbn),
    cover_url: cover ? `https://covers.openlibrary.org/b/id/${cover}-M.jpg` : null,
  };
}

/** The digits after 978 name the language area the ISBN was issued in. */
function languageOf(isbn: string): string | null {
  if (/^978[01]/.test(isbn) || isbn.startsWith("9798")) return "eng";
  return isbn.startsWith("9783") ? "ger" : null;
}
