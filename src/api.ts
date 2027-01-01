import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "./config";
import type { Book, BookData, PrivateDetails, Profile, Source } from "./types";

export const configured = Boolean(SUPABASE_URL && SUPABASE_KEY);

// The placeholder is never contacted: the app stops earlier when not configured.
export const supabase = createClient(SUPABASE_URL || "https://unset.invalid", SUPABASE_KEY || "unset");

const PAGE = 1000;

function unwrap<T>({ data, error }: { data: T; error: unknown }): NonNullable<T> {
  if (error) throw error;
  return data as NonNullable<T>;
}

const ENTRY = "id, edition_id, status, rating, created_at, edition:editions(*)";

interface Edition extends BookData {
  id: string;
  source: Source;
  member_fields: string[];
}

type Entry = Pick<Book, "id" | "edition_id" | "status" | "rating" | "created_at"> & {
  edition: Edition;
};

function toBook({ edition, ...entry }: Entry): Book {
  return { ...edition, ...entry };
}

export async function fetchBooks(ownerId: string): Promise<Book[]> {
  const books: Book[] = [];
  // Supabase returns at most 1000 rows per request.
  for (let from = 0; ; from += PAGE) {
    const page = unwrap(
      await supabase
        .from("library")
        .select(ENTRY)
        .eq("owner_id", ownerId)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, from + PAGE - 1),
    ) as unknown as Entry[];
    books.push(...page.map(toBook));
    if (page.length < PAGE) return books;
  }
}

async function fetchBook(id: string): Promise<Book> {
  return toBook(
    unwrap(await supabase.from("library").select(ENTRY).eq("id", id).single()) as unknown as Entry,
  );
}

/** Returns the shared details if anyone has scanned this ISBN before. */
export async function findEdition(isbn: string): Promise<BookData | null> {
  const { data, error } = await supabase.rpc("find_edition", { p_isbn: isbn });
  if (error) throw error;
  return data as BookData | null;
}

export async function addToLibrary(book: BookData, source: Source): Promise<Book> {
  return fetchBook(
    unwrap(await supabase.rpc("add_to_library", { p_edition: { ...book, source } })) as string,
  );
}

/** Fills gaps in the shared details, see complete_edition in supabase/schema.sql. */
export async function completeEdition(book: Book, details: BookData): Promise<Book> {
  unwrap(await supabase.rpc("complete_edition", { p_id: book.edition_id, p_edition: details }));
  return fetchBook(book.id);
}

/** Saves typed-in details for everyone who has the book. The database keeps what came from the ISBN. */
export async function correctEdition(book: Book, details: BookData): Promise<Book> {
  unwrap(await supabase.rpc("correct_edition", { p_id: book.edition_id, p_edition: details }));
  return fetchBook(book.id);
}

export async function updateEntry(
  id: string,
  changes: Partial<Pick<Book, "status" | "rating">>,
): Promise<Book> {
  return toBook(
    unwrap(
      await supabase.from("library").update(changes).eq("id", id).select(ENTRY).single(),
    ) as unknown as Entry,
  );
}

export async function removeFromLibrary(id: string): Promise<void> {
  unwrap(await supabase.from("library").delete().eq("id", id).select("id").single());
}

export async function fetchPrivate(libraryId: string): Promise<PrivateDetails> {
  const { data, error } = await supabase
    .from("private_details")
    .select("note, started_on, finished_on")
    .eq("library_id", libraryId)
    .maybeSingle();
  if (error) throw error;
  return data ?? { note: "", started_on: null, finished_on: null };
}

export async function savePrivate(
  libraryId: string,
  changes: Partial<PrivateDetails>,
): Promise<void> {
  const { error } = await supabase
    .from("private_details")
    .upsert({ library_id: libraryId, ...changes });
  if (error) throw error;
}

export async function fetchProfiles(): Promise<Profile[]> {
  return unwrap(await supabase.from("profiles").select("*").order("display_name")) as Profile[];
}

export async function updateProfile(id: string, changes: Partial<Profile>): Promise<Profile> {
  return unwrap(
    await supabase.from("profiles").update(changes).eq("id", id).select().single(),
  ) as Profile;
}
