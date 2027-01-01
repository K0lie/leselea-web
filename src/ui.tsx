import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { STATUS_LABELS, type Book, type Status } from "./types";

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

export function Cover({ book, large = false }: { book: Book; large?: boolean }) {
  const [broken, setBroken] = useState(false);
  return (
    <span class={`cover ${large ? "large" : ""} ${book.status}`} aria-hidden="true">
      {book.cover_url && !broken ? (
        <img src={book.cover_url} alt="" loading="lazy" onError={() => setBroken(true)} />
      ) : (
        <span class="plain">{book.title}</span>
      )}
    </span>
  );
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
