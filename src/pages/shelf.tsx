import { useState } from "preact/hooks";
import { arrange, SORT_LABELS, type SortKey } from "../shelf";
import { STATUS_LABELS, type Book, type Status } from "../types";
import { Cover, LanguageTag, seriesText, Stars } from "../ui";
import { waitingIsbns } from "../waiting";

const SORT_KEY = "leselea.sort";

export function ShelfPage({ books }: { books: Book[] }) {
  const waiting = waitingIsbns();
  return (
    <>
      <h1>Mein Regal</h1>
      {waiting.length > 0 && (
        <section class="waiting">
          <h2>Gescannt, aber noch ohne Buchdaten</h2>
          <ul>
            {waiting.map((isbn) => (
              <li key={isbn}><a href={`#/neu/${isbn}`}>{isbn} jetzt nachladen</a></li>
            ))}
          </ul>
        </section>
      )}
      {books.length ? (
        <Shelf books={books} linked />
      ) : (
        <div class="empty">
          <p>Hier ist noch Platz. Scanne den Strichcode auf der Rückseite deines ersten Buches.</p>
          <a class="button primary" href="#/scan">Buch scannen</a>
        </div>
      )}
    </>
  );
}

export function Shelf({ books, linked = false }: { books: Book[]; linked?: boolean }) {
  const [sort, setSort] = useState<SortKey>(() => {
    const saved = localStorage.getItem(SORT_KEY);
    return saved && saved in SORT_LABELS ? (saved as SortKey) : "added";
  });
  const [status, setStatus] = useState<Status | null>(null);
  const [search, setSearch] = useState("");
  const groups = arrange(books, { sort, status, search });

  return (
    <>
      <div class="tools">
        <input
          type="search"
          aria-label="Regal durchsuchen"
          placeholder="Titel, Autor oder Reihe"
          value={search}
          onInput={(event) => setSearch(event.currentTarget.value)}
        />
        <select
          aria-label="Sortieren nach"
          value={sort}
          onChange={(event) => {
            const next = event.currentTarget.value as SortKey;
            localStorage.setItem(SORT_KEY, next);
            setSort(next);
          }}
        >
          {Object.entries(SORT_LABELS).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
      </div>
      <div class="chips" role="group" aria-label="Nach Lesestatus filtern">
        <button type="button" aria-pressed={!status} onClick={() => setStatus(null)}>Alle</button>
        {(Object.keys(STATUS_LABELS) as Status[]).map((key) => (
          <button key={key} type="button" aria-pressed={status === key} onClick={() => setStatus(key)}>
            {STATUS_LABELS[key]}
          </button>
        ))}
      </div>
      {groups.length === 0 && <p class="hint">Kein Buch passt zu dieser Auswahl.</p>}
      {groups.map((group) => (
        <section key={group.heading ?? ""}>
          {group.heading && <h2>{group.heading}</h2>}
          <ul class="books">
            {group.books.map((book) => (
              <li key={book.id}>
                {linked ? <a href={`#/buch/${book.id}`}><Row book={book} /></a> : <div><Row book={book} /></div>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Row({ book }: { book: Book }) {
  return (
    <>
      <Cover book={book} />
      <span class="about">
        <strong>{book.title} <LanguageTag language={book.language} /></strong>
        {book.authors.length > 0 && <span>{book.authors.join(", ")}</span>}
        {book.series && <span class="hint">{seriesText(book)}</span>}
        <span class="hint">{STATUS_LABELS[book.status]}</span>
        {book.rating !== null && <Stars value={book.rating} />}
      </span>
    </>
  );
}
