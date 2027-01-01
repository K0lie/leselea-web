import { useContext, useEffect, useState } from "preact/hooks";
import { completeEdition, fetchPrivate, removeFromLibrary, savePrivate, updateEntry } from "../api";
import type { Book, PrivateDetails } from "../types";
import { BookFacts, Cover, LanguageTag, problem, RatingInput, seriesText, ShowPrice, StatusInput } from "../ui";
import { BookForm } from "./form";

export function BookPage(props: {
  book: Book | undefined;
  onChange: (book: Book) => void;
  onDelete: (id: string) => void;
}) {
  const { book } = props;
  const [mode, setMode] = useState<"view" | "dates" | "details" | "delete">("view");
  const [error, setError] = useState("");
  const [mine, setMine] = useState<PrivateDetails | null>(null);
  const showPrice = useContext(ShowPrice);

  useEffect(() => {
    if (book) fetchPrivate(book.id).then(setMine, (cause) => setError(problem(cause)));
  }, [book?.id]);

  if (!book) {
    return (
      <>
        <h1>Buch nicht gefunden</h1>
        <p>Es steht nicht mehr in deinem Regal.</p>
        <a class="button" href="#/">Zum Regal</a>
      </>
    );
  }

  async function attempt(action: () => Promise<void>) {
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(problem(cause));
    }
  }
  const change = (changes: Partial<Pick<Book, "status" | "rating">>) =>
    attempt(async () => props.onChange(await updateEntry(book.id, changes)));

  if (mode === "details") {
    const typed = book.source === "manual";
    return (
      <>
        <h1>{typed ? "Buchdaten korrigieren" : "Buchdaten ergänzen"}</h1>
        <p class="hint">
          {typed
            ? "Diese Angaben gelten für alle, die dieses Buch im Regal haben."
            : "Du kannst leere Felder ausfüllen. Das gilt für alle, die dieses Buch im Regal haben."}
        </p>
        <BookForm
          book={book}
          action="Buchdaten speichern"
          gapsOnly={!typed}
          onSave={async (data) => {
            props.onChange(await completeEdition(book, data));
            setMode("view");
          }}
          onCancel={() => setMode("view")}
        />
      </>
    );
  }

  const hasGaps =
    !book.authors.length || !book.series || !book.series_number || !book.publisher ||
    !book.published_year || !book.pages || !book.language || (showPrice && book.price_eur === null);

  return (
    <>
      <a class="back" href="#/">Zurück zum Regal</a>
      <div class="bookhead">
        <Cover book={book} large />
        <div>
          <h1>{book.title} <LanguageTag language={book.language} /></h1>
          {book.authors.length > 0 && <p>{book.authors.join(", ")}</p>}
          {book.series && <p class="hint">{seriesText(book)}</p>}
        </div>
      </div>
      {error && <p class="error" role="alert">{error}</p>}
      <StatusInput value={book.status} onChange={(status) => void change({ status })} />
      <RatingInput value={book.rating} onChange={(rating) => void change({ rating })} />
      {mine && mode === "dates" ? (
        <Dates
          book={book}
          mine={mine}
          onSaved={(next) => {
            setMine(next);
            setMode("view");
          }}
          onCancel={() => setMode("view")}
        />
      ) : (
        mine && (
          <div class="dates">
            <p>{readingTime(mine)}</p>
            <button type="button" onClick={() => setMode("dates")}>Lesedaten bearbeiten</button>
          </div>
        )
      )}
      {mine && <Note bookId={book.id} initial={mine.note} onSaved={(note) => setMine((now) => now && { ...now, note })} />}
      <BookFacts book={book} />
      {mode === "delete" ? (
        <div class="callout">
          <p>„{book.title}“ mit Bewertung, Lesedaten und Notiz aus deinem Regal löschen? Das lässt sich nicht rückgängig machen.</p>
          <button
            type="button"
            class="danger"
            onClick={() =>
              void attempt(async () => {
                await removeFromLibrary(book.id);
                props.onDelete(book.id);
                location.replace("#/");
              })
            }
          >
            Buch löschen
          </button>
          <button type="button" onClick={() => setMode("view")}>Behalten</button>
        </div>
      ) : (
        <>
          {(book.source === "manual" || hasGaps) && (
            <button type="button" onClick={() => setMode("details")}>
              {book.source === "manual" ? "Buchdaten korrigieren" : "Fehlende Buchdaten ergänzen"}
            </button>
          )}
          <button type="button" onClick={() => setMode("delete")}>Aus dem Regal löschen</button>
        </>
      )}
    </>
  );
}

function readingTime({ started_on, finished_on }: PrivateDetails): string {
  // Noon keeps the day the same in every time zone.
  const day = (date: string) => new Date(`${date}T12:00`).toLocaleDateString("de-DE");
  if (started_on && finished_on) return `Gelesen vom ${day(started_on)} bis ${day(finished_on)}`;
  if (started_on) return `Begonnen am ${day(started_on)}`;
  if (finished_on) return `Beendet am ${day(finished_on)}`;
  return "Noch keine Lesedaten eingetragen.";
}

function Dates(props: {
  book: Book;
  mine: PrivateDetails;
  onSaved: (mine: PrivateDetails) => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState("");

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const dates = {
      started_on: String(form.get("started_on")) || null,
      finished_on: String(form.get("finished_on")) || null,
    };
    if (dates.started_on && dates.finished_on && dates.finished_on < dates.started_on) {
      setError("Das Ende liegt vor dem Beginn.");
      return;
    }
    setError("");
    try {
      await savePrivate(props.book.id, dates);
      props.onSaved({ ...props.mine, ...dates });
    } catch (cause) {
      setError(problem(cause));
    }
  }

  return (
    <form class="callout" onSubmit={submit}>
      <div class="pair even">
        <label>Begonnen am<input name="started_on" type="date" defaultValue={props.mine.started_on ?? ""} /></label>
        <label>Beendet am<input name="finished_on" type="date" defaultValue={props.mine.finished_on ?? ""} /></label>
      </div>
      <p class="hint">Nur für dich sichtbar.</p>
      {error && <p class="error" role="alert">{error}</p>}
      <button class="primary">Lesedaten speichern</button>
      <button type="button" onClick={props.onCancel}>Abbrechen</button>
    </form>
  );
}

function Note({ bookId, initial, onSaved }: {
  bookId: string;
  initial: string;
  onSaved: (note: string) => void;
}) {
  const [saved, setSaved] = useState(initial);
  const [text, setText] = useState(initial);
  const [message, setMessage] = useState("");

  async function save() {
    const note = text;
    setMessage("Wird gespeichert …");
    try {
      await savePrivate(bookId, { note });
      setSaved(note);
      onSaved(note);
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
          value={text}
          onInput={(event) => {
            setText(event.currentTarget.value);
            setMessage("");
          }}
        />
      </label>
      {text !== saved && (
        <button type="button" class="primary" onClick={() => void save()}>Notiz speichern</button>
      )}
      <p class="hint" role="status">{message}</p>
    </div>
  );
}
