export type Status = "unread" | "reading" | "read";

export const STATUS_LABELS: Record<Status, string> = {
  unread: "Nicht gelesen",
  reading: "Angefangen",
  read: "Gelesen",
};

/** What the book databases can tell us. */
export interface BookData {
  isbn: string | null;
  title: string;
  authors: string[];
  series: string | null;
  series_number: string | null;
  publisher: string | null;
  published_year: number | null;
  pages: number | null;
  cover_url: string | null;
}

export interface Book extends BookData {
  id: string;
  owner_id: string;
  status: Status;
  rating: number | null;
  created_at: string;
}

export interface Profile {
  id: string;
  display_name: string;
  library_visible: boolean;
}
