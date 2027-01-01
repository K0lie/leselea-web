import { useEffect, useState } from "preact/hooks";
import { addToLibrary, findEdition } from "../api";
import { checkBookBarcode } from "../isbn";
import { emptyBook, lookupBook, type LookupResult } from "../lookup";
import type { Book, BookData, Source } from "../types";
import { BookFacts, Cover, LanguageTag, Notice, problem, seriesText } from "../ui";
import { doneWaiting, keepForLater, waitingIsbns } from "../waiting";
import { BookForm } from "./form";

/** The shared table first, then the book databases. */
async function search(isbn: string): Promise<LookupResult> {
  try {
    const known = await findEdition(isbn);
    return known ? { kind: "found", book: known } : await lookupBook(isbn);
  } catch {
    return { kind: "unavailable" };
  }
}

export function AddPage(props: {
  isbn: string | null;
  books: Book[];
  onAdded: (book: Book) => void;
}) {
  const isbn = props.isbn && checkBookBarcode(props.isbn).ok ? props.isbn : null;
  const owned = isbn ? props.books.find((book) => book.isbn === isbn) : undefined;
  const [result, setResult] = useState<LookupResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [manual, setManual] = useState(!isbn);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isbn || owned) return;
    let active = true;
    setResult(null);
    void search(isbn).then((next) => active && setResult(next));
    return () => {
      active = false;
    };
  }, [isbn, attempt]);

  async function add(data: BookData, source: Source) {
    const book = await addToLibrary(data, source);
    if (book.isbn) doneWaiting(book.isbn);
    props.onAdded(book);
    location.replace(`#/buch/${book.id}`);
  }

  const forget = isbn && waitingIsbns().includes(isbn) && (
    <button
      type="button"
      onClick={() => {
        doneWaiting(isbn);
        location.hash = "#/";
      }}
    >
      Nicht mehr merken
    </button>
  );

  if (owned && !busy) {
    return (
      <>
        <h1>Steht schon in deinem Regal</h1>
        <Found book={owned} />
        <a class="button primary" href={`#/buch/${owned.id}`}>Buch öffnen</a>
        <a class="button" href="#/scan">Nächstes Buch scannen</a>
        {forget}
      </>
    );
  }

  if (!manual && !result) return <Notice>Buchdaten werden gesucht …</Notice>;

  if (!manual && result?.kind === "found") {
    return (
      <>
        <h1>Ist es dieses Buch?</h1>
        <Found book={result.book} />
        {error && <p class="error" role="alert">{error}</p>}
        <button
          type="button"
          class="primary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setError("");
            add(result.book, "lookup").catch((cause) => {
              setError(problem(cause));
              setBusy(false);
            });
          }}
        >
          {busy ? "Wird gespeichert …" : "Ins Regal stellen"}
        </button>
        <a class="button" href="#/scan">Nein, noch einmal scannen</a>
        {forget}
      </>
    );
  }

  if (!manual && result?.kind === "unavailable" && isbn) {
    return (
      <>
        <h1>Buchdaten nicht erreichbar</h1>
        <p>Die Nummer {isbn} ist gelesen, aber die Buchdaten lassen sich gerade nicht laden.</p>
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

  return (
    <>
      <h1>Buch eintragen</h1>
      {result?.kind === "not-found" && (
        <p class="callout">Zu {isbn} gibt es keine Buchdaten. Trag das Buch bitte von Hand ein.</p>
      )}
      <BookForm
        book={emptyBook(isbn)}
        action="Ins Regal stellen"
        askIsbn
        onSave={async (data) => {
          if (data.isbn && props.books.some((book) => book.isbn === data.isbn)) {
            location.hash = `#/neu/${data.isbn}`;
            return;
          }
          await add(data, "manual");
        }}
        onCancel={() => {
          location.hash = "#/";
        }}
      />
      {forget}
    </>
  );
}

function Found({ book }: { book: BookData }) {
  return (
    <>
      <div class="bookhead">
        <Cover book={{ title: book.title, cover_url: book.cover_url }} large />
        <div>
          <h2>{book.title} <LanguageTag language={book.language} /></h2>
          {book.authors.length > 0 && <p>{book.authors.join(", ")}</p>}
          {book.series && <p class="hint">{seriesText(book)}</p>}
        </div>
      </div>
      <BookFacts book={book} />
    </>
  );
}
