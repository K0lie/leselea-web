import { useState } from "preact/hooks";
import { arrange, isStack, type SortKey, type Stack } from "../shelf";
import { STATUS_LABELS, type Book, type Status } from "../types";
import { Cover, LanguageTag, seriesText, Stars } from "../ui";
import { waitingIsbns } from "../waiting";

const SORT_KEY = "leselea.sort";
const SORT_KEYS: SortKey[] = ["added", "title", "author", "rating"];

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
    const saved = localStorage.getItem(SORT_KEY) as SortKey;
    return SORT_KEYS.includes(saved) ? saved : "added";
  });
  const alphabetical = sort === "title" || sort === "author";
  const [status, setStatus] = useState<Status | null>(null);
  const [search, setSearch] = useState("");
  const choose = (next: SortKey) => {
    localStorage.setItem(SORT_KEY, next);
    setSort(next);
  };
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
          value={alphabetical ? "title" : sort}
          onChange={(event) => choose(event.currentTarget.value as SortKey)}
        >
          <option value="added">Zuletzt hinzugefügt</option>
          <option value="title">Alphabetisch</option>
          <option value="rating">Beste Bewertung</option>
        </select>
        {alphabetical && (
          <div class="segments" role="group" aria-label="Alphabetisch nach">
            <button type="button" aria-pressed={sort === "title"} onClick={() => choose("title")}>Buchtitel</button>
            <button type="button" aria-pressed={sort === "author"} onClick={() => choose("author")}>Autor</button>
          </div>
        )}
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
            {group.items.map((item) =>
              isStack(item) ? (
                <SeriesItem key={`series ${item.series}`} stack={item} linked={linked} />
              ) : (
                <BookItem key={item.id} book={item} linked={linked} />
              ),
            )}
          </ul>
        </section>
      ))}
    </>
  );
}

function BookItem({ book, linked }: { book: Book; linked: boolean }) {
  return (
    <li>
      {linked ? <a href={`#/buch/${book.id}`}><Row book={book} /></a> : <div><Row book={book} /></div>}
    </li>
  );
}

const SPINE_COLORS = ["#0f1464", "#3f6e46", "#7a2e2b", "#6b4a00", "#4a3a78", "#1f5c70"];

/** A series as book spines. Tapping it lists the books. */
function SeriesItem({ stack, linked }: { stack: Stack; linked: boolean }) {
  const [open, setOpen] = useState(false);
  const hash = [...stack.series].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  return (
    <li>
      <button type="button" class="series" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="spines" aria-hidden="true" style={{ "--spine": SPINE_COLORS[hash % SPINE_COLORS.length] }}>
          {stack.books.map((book) => (
            <span
              key={book.id}
              class={`spine ${book.status}`}
              // Thicker books get wider spines.
              style={{ width: `${1.9 + Math.min(book.pages ?? 300, 1000) / 1000}rem` }}
            >
              <span class="name">{book.title}</span>
              <span class="volume">{book.series_number}</span>
            </span>
          ))}
        </span>
        <strong>{stack.series}</strong>
        <span class="hint">{stack.books.length} Bücher {open ? "ausblenden" : "anzeigen"}</span>
      </button>
      {open && (
        <ul class="books inside">
          {stack.books.map((book) => <BookItem key={book.id} book={book} linked={linked} />)}
        </ul>
      )}
    </li>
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
