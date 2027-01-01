import { useState } from "preact/hooks";
import { addedOverTime, scale, SPANS, type Period, type Span } from "../statistics";
import type { Book } from "../types";

const format = (date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleDateString("de-DE", options);
const amount = (count: number) => (count === 1 ? "1 Buch" : `${count} Bücher`);

export function StatisticsPage({ books }: { books: Book[] }) {
  const [span, setSpan] = useState<Span>(6);
  const [selected, setSelected] = useState<number | null>(null);
  const periods = addedOverTime(books, span);
  const shown = selected === null ? periods.flatMap((period) => period.books).sort(newest) : periods[selected].books;

  return (
    <>
      <div class="topbar"><a class="back" href="#/konto">Zurück zum Konto</a></div>
      <h1>Statistik</h1>
      <div class="segments" role="group" aria-label="Zeitraum">
        {SPANS.map((months) => (
          <button
            key={months}
            type="button"
            aria-pressed={months === span}
            onClick={() => {
              setSpan(months);
              setSelected(null);
            }}
          >
            {months === 1 ? "1 Monat" : `${months} Monate`}
          </button>
        ))}
      </div>
      <p class="total" role="status">
        <strong>{amount(shown.length)}</strong>{" "}
        {selected === null
          ? `hinzugefügt seit dem ${format(periods[0].start, { day: "numeric", month: "long", year: "numeric" })}`
          : `hinzugefügt ${periodName(periods[selected], span)}`}
      </p>
      <Chart
        periods={periods}
        span={span}
        selected={selected}
        onSelect={(index) => setSelected(index === selected ? null : index)}
      />
      {shown.length > 0 && (
        <>
          <h2>Hinzugefügt am</h2>
          <ul class="added">
            {shown.map((book) => (
              <li key={book.id}>
                <a href={`#/buch/${book.id}`}>
                  <span>{book.title}</span>
                  <time dateTime={book.created_at}>
                    {format(new Date(book.created_at), { day: "2-digit", month: "2-digit", year: "numeric" })}
                  </time>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

const newest = (a: Book, b: Book) => Date.parse(b.created_at) - Date.parse(a.created_at);

function periodName({ start }: Period, span: Span): string {
  return span === 1
    ? `am ${format(start, { day: "numeric", month: "long", year: "numeric" })}`
    : `im ${format(start, { month: "long", year: "numeric" })}`;
}

/** One bar per day or month. Tapping a bar shows only its books. */
function Chart(props: {
  periods: Period[];
  span: Span;
  selected: number | null;
  onSelect: (index: number) => void;
}) {
  const { periods, span, selected } = props;
  const ticks = scale(Math.max(...periods.map((period) => period.books.length)));
  const top = ticks.at(-1)!;
  // Thirty dates do not fit side by side, so only every seventh is named.
  const named = (index: number) => span !== 1 || (periods.length - 1 - index) % 7 === 0;

  return (
    <div class="chart" role="group" aria-label="Hinzugefügte Bücher im Zeitverlauf">
      <div class="grid" aria-hidden="true">
        {ticks.map((tick) => (
          <div key={tick} style={{ bottom: `${(tick / top) * 100}%` }}><span>{tick}</span></div>
        ))}
      </div>
      <div class="bars">
        {periods.map((period, index) => (
          <button
            key={period.start.getTime()}
            type="button"
            disabled={!period.books.length}
            aria-pressed={index === selected}
            aria-label={`${amount(period.books.length)} ${periodName(period, span)}`}
            title={`${amount(period.books.length)} ${periodName(period, span)}`}
            class={selected !== null && index !== selected ? "faded" : ""}
            onClick={() => props.onSelect(index)}
          >
            <span class="bar" style={{ height: `${(period.books.length / top) * 100}%` }} />
            {named(index) && (
              <span class="tick">
                {span === 1
                  ? format(period.start, { day: "numeric", month: "numeric" })
                  : format(period.start, { month: "short" }).replace(".", "").slice(0, 3)}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
