import { useEffect, useRef, useState } from "preact/hooks";
import { correctEdition, fetchPrivate, removeFromLibrary, savePrivate, updateEntry } from "../api";
import type { Book, PrivateDetails } from "../types";
import { BookFacts, Cover, LanguageTag, Menu, problem, RatingInput, seriesText, StatusInput } from "../ui";
import { BookForm, FIELDS } from "./form";

export function BookPage(props: {
  book: Book | undefined;
  onChange: (book: Book) => void;
  onDelete: (id: string) => void;
}) {
  const { book } = props;
  const [mode, setMode] = useState<"view" | "dates" | "details">("view");
  const question = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [mine, setMine] = useState<PrivateDetails | null>(null);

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

  const view = () => setMode("view");

  // Only gaps and what members filled in themselves can be changed.
  const locked = book.source === "manual" ? [] : FIELDS.filter((field) => {
    const value = book[field];
    const known = Array.isArray(value) ? value.length > 0 : value !== null;
    return known && !book.member_fields?.includes(field);
  });

  if (mode === "details") {
    return (
      <>
        <h1>Buchdaten ergänzen</h1>
        <p class="hint">
          {locked.length > 0 && "Graue Felder stammen aus der ISBN und sind fest. "}
          Deine Ergänzungen gelten für alle, die dieses Buch im Regal haben.
        </p>
        <BookForm
          book={book}
          action="Buchdaten speichern"
          locked={locked}
          onSave={async (data) => {
            props.onChange(await correctEdition(book, data));
            view();
          }}
          onCancel={view}
        />
      </>
    );
  }

  if (mode === "dates" && mine) {
    return (
      <>
        <h1>Lesedaten bearbeiten</h1>
        <p>{book.title}</p>
        <Dates
          book={book}
          mine={mine}
          onSaved={(next) => {
            setMine(next);
            view();
          }}
          onCancel={view}
        />
      </>
    );
  }

  return (
    <>
      <div class="topbar">
        <a class="back" href="#/">Zurück zum Regal</a>
        <Menu
          items={[
            { label: "Lesedaten bearbeiten", onSelect: () => setMode("dates"), disabled: !mine },
            { label: "Buchdaten ergänzen", onSelect: () => setMode("details") },
          ]}
        />
      </div>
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
      {mine && readingTime(mine) && <p>{readingTime(mine)}</p>}
      {mine && <Note bookId={book.id} initial={mine.note} onSaved={(note) => setMine((now) => now && { ...now, note })} />}
      <BookFacts book={book} />
      <button type="button" onClick={() => question.current?.showModal()}>Aus dem Regal löschen</button>
      <dialog ref={question} aria-labelledby="question">
        <h2 id="question">Buch wirklich löschen?</h2>
        <p>„{book.title}“ verschwindet mit Bewertung, Lesedaten und Notiz aus deinem Regal. Das lässt sich nicht rückgängig machen.</p>
        <button type="button" autofocus onClick={() => question.current?.close()}>Behalten</button>
        <button
          type="button"
          class="danger"
          onClick={() => {
            question.current?.close();
            void attempt(async () => {
              await removeFromLibrary(book.id);
              props.onDelete(book.id);
              location.replace("#/");
            });
          }}
        >
          Endgültig löschen
        </button>
      </dialog>
    </>
  );
}

function readingTime({ started_on, finished_on }: PrivateDetails): string {
  // Noon keeps the day the same in every time zone.
  const day = (date: string) => new Date(`${date}T12:00`).toLocaleDateString("de-DE");
  if (started_on && finished_on) return `Gelesen vom ${day(started_on)} bis ${day(finished_on)}`;
  if (started_on) return `Begonnen am ${day(started_on)}`;
  if (finished_on) return `Beendet am ${day(finished_on)}`;
  return "";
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
