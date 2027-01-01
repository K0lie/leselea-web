import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "./config";
import type { Book, BookData, Profile } from "./types";

export const configured = Boolean(SUPABASE_URL && SUPABASE_KEY);

// The placeholder is never contacted: the app stops earlier when not configured.
export const supabase = createClient(SUPABASE_URL || "https://unset.invalid", SUPABASE_KEY || "unset");

const PAGE = 1000;

function unwrap<T>({ data, error }: { data: T; error: unknown }): NonNullable<T> {
  if (error) throw error;
  return data as NonNullable<T>;
}

export async function fetchBooks(ownerId: string): Promise<Book[]> {
  const books: Book[] = [];
  // Supabase returns at most 1000 rows per request.
  for (let from = 0; ; from += PAGE) {
    const page = unwrap(
      await supabase
        .from("books")
        .select("*")
        .eq("owner_id", ownerId)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, from + PAGE - 1),
    ) as Book[];
    books.push(...page);
    if (page.length < PAGE) return books;
  }
}

export async function addBook(book: BookData): Promise<Book> {
  return unwrap(await supabase.from("books").insert(book).select().single()) as Book;
}

export async function updateBook(id: string, changes: Partial<Book>): Promise<Book> {
  return unwrap(
    await supabase.from("books").update(changes).eq("id", id).select().single(),
  ) as Book;
}

export async function deleteBook(id: string): Promise<void> {
  unwrap(await supabase.from("books").delete().eq("id", id).select().single());
}

export async function fetchNote(bookId: string): Promise<string> {
  const { data, error } = await supabase
    .from("book_notes")
    .select("body")
    .eq("book_id", bookId)
    .maybeSingle();
  if (error) throw error;
  return data?.body ?? "";
}

export async function saveNote(bookId: string, body: string): Promise<void> {
  const { error } = await supabase.from("book_notes").upsert({ book_id: bookId, body });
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
