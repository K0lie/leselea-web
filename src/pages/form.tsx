import { useContext, useState } from "preact/hooks";
import { checkBookBarcode } from "../isbn";
import type { BookData } from "../types";
import { LANGUAGES, problem, ShowPrice } from "../ui";

/** The shared details of a book. With `gapsOnly`, known details are locked. */
export function BookForm(props: {
  book: BookData;
  action: string;
  gapsOnly?: boolean;
  askIsbn?: boolean;
  onSave: (book: BookData) => Promise<void>;
  onCancel: () => void;
}) {
  const { book } = props;
  const showPrice = useContext(ShowPrice);
  const locked = (value: unknown) => Boolean(props.gapsOnly && value);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const text = (name: string) => String(form.get(name) ?? "").trim() || null;
    const number = (name: string) => (text(name) ? Number(text(name)) : null);

    const isbn = book.isbn ?? text("isbn")?.replace(/[\s-]/g, "") ?? null;
    if (isbn && !checkBookBarcode(isbn).ok) {
      setError("Diese ISBN stimmt nicht. Sie hat 13 Ziffern und beginnt mit 978 oder 979. Du kannst das Feld auch leer lassen.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await props.onSave({
        isbn,
        title: text("title") ?? book.title,
        authors: (text("authors") ?? "").split(",").map((name) => name.trim()).filter(Boolean),
        series: text("series"),
        series_number: text("series_number"),
        publisher: text("publisher"),
        published_year: number("published_year"),
        pages: number("pages"),
        language: text("language"),
        price_eur: showPrice ? number("price_eur") : book.price_eur,
        series_key: book.series_key,
        cover_url: book.cover_url,
      });
    } catch (cause) {
      setError(problem(cause));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      {/* The browser refuses a title of spaces only. */}
      <label>
        Titel
        <input name="title" required pattern=".*\S.*" maxLength={500} defaultValue={book.title} disabled={locked(book.title)} />
      </label>
      <label>
        Autoren, mit Komma getrennt
        <input name="authors" defaultValue={book.authors.join(", ")} disabled={locked(book.authors.length)} />
      </label>
      <div class="pair">
        <label>Reihe<input name="series" defaultValue={book.series ?? ""} disabled={locked(book.series)} /></label>
        <label>
          Band
          <input name="series_number" defaultValue={book.series_number ?? ""} disabled={locked(book.series_number)} />
        </label>
      </div>
      <label>Verlag<input name="publisher" defaultValue={book.publisher ?? ""} disabled={locked(book.publisher)} /></label>
      <div class="pair even">
        <label>
          Jahr
          <input name="published_year" type="number" inputMode="numeric" min={1000} max={2200} defaultValue={book.published_year ?? ""} disabled={locked(book.published_year)} />
        </label>
        <label>
          Seiten
          <input name="pages" type="number" inputMode="numeric" min={1} max={100000} defaultValue={book.pages ?? ""} disabled={locked(book.pages)} />
        </label>
      </div>
      <div class="pair even">
        <label>
          Sprache
          <select name="language" defaultValue={book.language ?? ""} disabled={locked(book.language)}>
            <option value="">Unbekannt</option>
            {Object.entries(LANGUAGES).map(([code, { name }]) => (
              <option key={code} value={code} selected={code === book.language}>{name}</option>
            ))}
            {book.language && !(book.language in LANGUAGES) && (
              <option value={book.language} selected>{book.language}</option>
            )}
          </select>
        </label>
        {showPrice && (
          <label>
            Preis in Euro
            <input name="price_eur" type="number" inputMode="decimal" min={0} max={99999} step="0.01" defaultValue={book.price_eur ?? ""} disabled={locked(book.price_eur)} />
          </label>
        )}
      </div>
      {!book.isbn && props.askIsbn && (
        <label>ISBN, falls vorhanden<input name="isbn" inputMode="numeric" /></label>
      )}
      {error && <p class="error" role="alert">{error}</p>}
      <button class="primary" disabled={busy}>{busy ? "Wird gespeichert …" : props.action}</button>
      <button type="button" onClick={props.onCancel}>Abbrechen</button>
    </form>
  );
}
