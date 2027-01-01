import { useEffect, useState } from "preact/hooks";
import { addBook } from "../api";
import { checkBookBarcode } from "../isbn";
import { emptyBook, lookupBook, type LookupResult } from "../lookup";
import type { Book } from "../types";
import { Notice } from "../ui";
import { doneWaiting, keepForLater, waitingIsbns } from "../waiting";
import { BookForm } from "./form";

export function AddPage(props: {
  isbn: string | null;
  books: Book[];
  onAdded: (book: Book) => void;
}) {
  const isbn = props.isbn && checkBookBarcode(props.isbn).ok ? props.isbn : null;
  const [result, setResult] = useState<LookupResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [manual, setManual] = useState(!isbn);

  useEffect(() => {
    if (!isbn) return;
    let active = true;
    setResult(null);
    void lookupBook(isbn).then((next) => active && setResult(next));
    return () => {
      active = false;
    };
  }, [isbn, attempt]);

  if (!manual && !result) return <Notice>Buchdaten werden gesucht …</Notice>;

  if (!manual && result?.kind === "unavailable" && isbn) {
    return (
      <>
        <h1>Buchdaten nicht erreichbar</h1>
        <p>Die Nummer {isbn} ist gelesen, aber die Buchdatenbanken antworten gerade nicht.</p>
        <button type="button" class="primary" onClick={() => setAttempt(attempt + 1)}>Noch einmal versuchen</button>
        <button
          type="button"
          onClick={() => {
            keepForLater(isbn);
            location.hash = "#/";
          }}
        >
          Für später merken
        </button>
        <button type="button" onClick={() => setManual(true)}>Von Hand eintragen</button>
      </>
    );
  }

  const owned = isbn ? props.books.filter((book) => book.isbn === isbn).length : 0;
  const found = result?.kind === "found" ? result.book : null;
  return (
    <>
      <h1>{found ? "Ist es dieses Buch?" : "Buch eintragen"}</h1>
      {owned > 0 && (
        <p class="callout">Dieses Buch steht schon in deinem Regal. Speichere nur, wenn du ein weiteres Exemplar hast.</p>
      )}
      {result?.kind === "not-found" && (
        <p class="callout">Zu {isbn} gibt es keine Buchdaten. Trag das Buch bitte von Hand ein.</p>
      )}
      {found?.cover_url && <img class="found" src={found.cover_url} alt="" />}
      <BookForm
        book={found ?? emptyBook(isbn)}
        action="Ins Regal stellen"
        onSave={async (data) => {
          const book = await addBook(data);
          if (isbn) doneWaiting(isbn);
          props.onAdded(book);
          location.replace(`#/buch/${book.id}`);
        }}
        onCancel={() => {
          location.hash = "#/";
        }}
      />
      {isbn && waitingIsbns().includes(isbn) && (
        <button
          type="button"
          onClick={() => {
            doneWaiting(isbn);
            location.hash = "#/";
          }}
        >
          Nicht mehr merken
        </button>
      )}
    </>
  );
}
