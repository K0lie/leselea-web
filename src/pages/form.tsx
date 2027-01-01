import { useState } from "preact/hooks";
import { checkBookBarcode } from "../isbn";
import type { BookData } from "../types";
import { problem } from "../ui";

/** The editable details of a book, for new and existing ones. */
export function BookForm(props: {
  book: BookData;
  action: string;
  onSave: (book: BookData) => Promise<void>;
  onCancel: () => void;
}) {
  const { book } = props;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const text = (name: string) => String(form.get(name) ?? "").trim() || null;
    const number = (name: string) => (text(name) ? Number(text(name)) : null);

    const isbn = text("isbn")?.replace(/[\s-]/g, "") ?? null;
    if (isbn && !checkBookBarcode(isbn).ok) {
      setError("Diese ISBN stimmt nicht. Sie hat 13 Ziffern und beginnt mit 978 oder 979. Du kannst das Feld auch leer lassen.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await props.onSave({
        isbn,
        title: text("title") ?? "",
        authors: (text("authors") ?? "").split(",").map((name) => name.trim()).filter(Boolean),
        series: text("series"),
        series_number: text("series_number"),
        publisher: text("publisher"),
        published_year: number("published_year"),
        pages: number("pages"),
        // A cover belongs to one edition.
        cover_url: isbn === book.isbn ? book.cover_url : null,
      });
    } catch (cause) {
      setError(problem(cause));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      {/* The browser refuses a title of spaces only. */}
      <label>Titel<input name="title" required pattern=".*\S.*" maxLength={500} defaultValue={book.title} /></label>
      <label>
        Autoren, mit Komma getrennt
        <input name="authors" defaultValue={book.authors.join(", ")} />
      </label>
      <div class="pair">
        <label>Reihe<input name="series" defaultValue={book.series ?? ""} /></label>
        <label>Band<input name="series_number" defaultValue={book.series_number ?? ""} /></label>
      </div>
      <label>Verlag<input name="publisher" defaultValue={book.publisher ?? ""} /></label>
      <div class="pair even">
        <label>
          Jahr
          <input name="published_year" type="number" inputMode="numeric" min={1000} max={2200} defaultValue={book.published_year ?? ""} />
        </label>
        <label>
          Seiten
          <input name="pages" type="number" inputMode="numeric" min={1} max={100000} defaultValue={book.pages ?? ""} />
        </label>
      </div>
      <label>ISBN<input name="isbn" inputMode="numeric" defaultValue={book.isbn ?? ""} /></label>
      {error && <p class="error" role="alert">{error}</p>}
      <button class="primary" disabled={busy}>{busy ? "Wird gespeichert …" : props.action}</button>
      <button type="button" onClick={props.onCancel}>Abbrechen</button>
    </form>
  );
}
