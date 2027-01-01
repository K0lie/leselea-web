export type Status = "unread" | "reading" | "read";

export const STATUS_LABELS: Record<Status, string> = {
  unread: "Nicht gelesen",
  reading: "Angefangen",
  read: "Gelesen",
};

/** Details of an edition, shared by everyone who owns it. */
export interface BookData {
  isbn: string | null;
  title: string;
  authors: string[];
  series: string | null;
  series_number: string | null;
  /** Same for a series in every language. Empty: looked up, none found. */
  series_key: string | null;
  publisher: string | null;
  published_year: number | null;
  pages: number | null;
  /** Three-letter code such as "ger" or "eng". */
  language: string | null;
  price_eur: number | null;
  cover_url: string | null;
}

export type Source = "lookup" | "manual";

/** A book in someone's library together with its shared details. */
export interface Book extends BookData {
  id: string;
  edition_id: string;
  source: Source;
  /** The details members filled in themselves. Everything else came from the ISBN. */
  member_fields: string[];
  status: Status;
  rating: number | null;
  created_at: string;
}

/** Only ever visible to the owner. */
export interface PrivateDetails {
  note: string;
  started_on: string | null;
  finished_on: string | null;
}

export interface Profile {
  id: string;
  display_name: string;
  library_visible: boolean;
  show_price: boolean;
}
