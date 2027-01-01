import { useEffect, useState } from "preact/hooks";
import { deleteBook, fetchNote, saveNote, updateBook } from "../api";
import type { Book } from "../types";
import { Cover, problem, RatingInput, seriesText, StatusInput } from "../ui";
import { BookForm } from "./form";

export function BookPage(props: {
  book: Book | undefined;
  onChange: (book: Book) => void;
  onDelete: (id: string) => void;
}) {
  const { book } = props;
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const [error, setError] = useState("");

  if (!book) {
    return (
      <>
        <h1>Buch nicht gefunden</h1>
        <p>Es steht nicht mehr in deinem Regal.</p>
        <a class="button" href="#/">Zum Regal</a>
      </>
    );
  }

  async function change(changes: Partial<Book>) {
    setError("");
    try {
      props.onChange(await updateBook(book!.id, changes));
    } catch (cause) {
      setError(problem(cause));
    }
  }

  async function remove() {
    setError("");
    try {
      await deleteBook(book!.id);
      props.onDelete(book!.id);
      location.replace("#/");
    } catch (cause) {
      setError(problem(cause));
    }
  }

  if (mode === "edit") {
    return (
      <>
        <h1>Buch bearbeiten</h1>
        <BookForm
          book={book}
          action="Änderungen speichern"
          onSave={async (data) => {
            props.onChange(await updateBook(book.id, data));
            setMode("view");
          }}
          onCancel={() => setMode("view")}
        />
      </>
    );
  }

  const details = [
    book.publisher,
    book.published_year,
    book.pages && `${book.pages} Seiten`,
    book.isbn && `ISBN ${book.isbn}`,
  ].filter(Boolean);

  return (
    <>
      <a class="back" href="#/">Zurück zum Regal</a>
      <div class="bookhead">
        <Cover book={book} large />
        <div>
          <h1>{book.title}</h1>
          {book.authors.length > 0 && <p>{book.authors.join(", ")}</p>}
          {book.series && <p class="hint">{seriesText(book)}</p>}
        </div>
      </div>
      {error && <p class="error" role="alert">{error}</p>}
      <StatusInput value={book.status} onChange={(status) => void change({ status })} />
      <RatingInput value={book.rating} onChange={(rating) => void change({ rating })} />
      <Note bookId={book.id} />
      <p class="hint">{details.join(" · ")}</p>
      {mode === "delete" ? (
        <div class="callout">
          <p>„{book.title}“ mit Bewertung und Notiz löschen? Das lässt sich nicht rückgängig machen.</p>
          <button type="button" class="danger" onClick={() => void remove()}>Buch löschen</button>
          <button type="button" onClick={() => setMode("view")}>Behalten</button>
        </div>
      ) : (
        <div class="pair even">
          <button type="button" onClick={() => setMode("edit")}>Bearbeiten</button>
          <button type="button" onClick={() => setMode("delete")}>Löschen</button>
        </div>
      )}
    </>
  );
}

function Note({ bookId }: { bookId: string }) {
  const [saved, setSaved] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetchNote(bookId).then(
      (body) => {
        setSaved(body);
        setText(body);
      },
      (cause) => setMessage(problem(cause)),
    );
  }, [bookId]);

  async function save() {
    const body = text;
    setMessage("Wird gespeichert …");
    try {
      await saveNote(bookId, body);
      setSaved(body);
      setMessage("Gespeichert.");
    } catch (cause) {
      setMessage(problem(cause));
    }
  }

  return (
    <div class="note">
      <label>
        Notiz, nur für dich sichtbar
        <textarea
          rows={5}
          maxLength={10000}
          // Not editable until loaded, so an existing note can't be overwritten.
          disabled={saved === null}
          value={text}
          onInput={(event) => {
            setText(event.currentTarget.value);
            setMessage("");
          }}
        />
      </label>
      {saved !== null && text !== saved && (
        <button type="button" class="primary" onClick={() => void save()}>Notiz speichern</button>
      )}
      <p class="hint" role="status">{message}</p>
    </div>
  );
}
