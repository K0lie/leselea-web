import { createContext, type ComponentChildren } from "preact";
import { useContext, useState } from "preact/hooks";
import { STATUS_LABELS, type Book, type BookData, type Status } from "./types";

/** Whether this person wants to see prices, set on the account page. */
export const ShowPrice = createContext(false);

export function Notice({ children }: { children: ComponentChildren }) {
  return <div class="notice" role="status">{children}</div>;
}

/** Turns a failure into something a reader can act on. */
export function problem(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String((cause as { message?: string })?.message ?? cause);
  if (!navigator.onLine || /fetch|network|load failed/i.test(message)) {
    return "Keine Verbindung. Prüfe dein Internet und versuche es noch einmal.";
  }
  return `Das hat nicht geklappt: ${message}`;
}

export function Cover(props: {
  book: Pick<Book, "title" | "cover_url"> & { status?: Status };
  large?: boolean;
}) {
  const { book, large } = props;
  const [broken, setBroken] = useState(false);
  return (
    <span class={`cover ${large ? "large" : ""} ${book.status ?? ""}`} aria-hidden="true">
      {book.cover_url && !broken ? (
        <img src={book.cover_url} alt="" loading="lazy" onError={() => setBroken(true)} />
      ) : (
        <span class="plain">{book.title}</span>
      )}
    </span>
  );
}

export const LANGUAGES: Record<string, { name: string; tag: string }> = {
  ger: { name: "Deutsch", tag: "DE" },
  eng: { name: "Englisch", tag: "EN" },
  fre: { name: "Französisch", tag: "FR" },
  spa: { name: "Spanisch", tag: "ES" },
  ita: { name: "Italienisch", tag: "IT" },
};

/** Marks books that are not in German. */
export function LanguageTag({ language }: { language: string | null }) {
  if (!language || language === "ger") return null;
  const known = LANGUAGES[language];
  return <abbr class="language" title={known?.name ?? language}>{known?.tag ?? language.toUpperCase()}</abbr>;
}

export function BookFacts({ book }: { book: BookData }) {
  const showPrice = useContext(ShowPrice);
  const facts = [
    book.publisher,
    book.published_year,
    book.pages && `${book.pages} Seiten`,
    showPrice && book.price_eur !== null &&
      `Ladenpreis ${book.price_eur.toLocaleString("de-DE", { style: "currency", currency: "EUR" })}`,
    book.isbn && `ISBN ${book.isbn}`,
  ].filter(Boolean);
  return facts.length ? <p class="hint">{facts.join(" · ")}</p> : null;
}

export function seriesText(book: { series: string | null; series_number: string | null }): string {
  if (!book.series) return "";
  return book.series_number ? `${book.series}, Band ${book.series_number}` : book.series;
}

export function Stars({ value }: { value: number }) {
  return (
    <span class="stars" role="img" aria-label={`${value} von 5 Sternen`}>
      {"★".repeat(value)}
      <span class="off">{"★".repeat(5 - value)}</span>
    </span>
  );
}

export function RatingInput(props: { value: number | null; onChange: (value: number | null) => void }) {
  return (
    <div class="rating" role="group" aria-label="Bewertung">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          class={n <= (props.value ?? 0) ? "on" : ""}
          aria-label={`${n} ${n === 1 ? "Stern" : "Sterne"}`}
          aria-pressed={n === props.value}
          // Tapping the current rating removes it.
          onClick={() => props.onChange(n === props.value ? null : n)}
        >
          ★
        </button>
      ))}
    </div>
  );
}

export function StatusInput(props: { value: Status; onChange: (value: Status) => void }) {
  return (
    <div class="segments" role="group" aria-label="Lesestatus">
      {(Object.keys(STATUS_LABELS) as Status[]).map((status) => (
        <button
          key={status}
          type="button"
          aria-pressed={status === props.value}
          onClick={() => props.onChange(status)}
        >
          {STATUS_LABELS[status]}
        </button>
      ))}
    </div>
  );
}
