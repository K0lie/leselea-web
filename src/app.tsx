import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "preact/hooks";
import { completeEdition, configured, fetchBooks, fetchProfiles, supabase } from "./api";
import { lookupBook } from "./lookup";
import { AccountPage } from "./pages/account";
import { AddPage } from "./pages/add";
import { BookPage } from "./pages/book";
import { FriendsPage } from "./pages/friends";
import { LoginPage } from "./pages/login";
import { ScanPage } from "./pages/scan";
import { ShelfPage } from "./pages/shelf";
import { StatisticsPage } from "./pages/statistics";
import type { Book, Profile } from "./types";
import { Notice, problem, ShowPrice } from "./ui";

function useRoute(): string[] {
  const read = () => location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const update = () => {
      setRoute(read());
      scrollTo(0, 0);
    };
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  return route;
}

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    if (!configured) return;
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!configured) return <Notice>LeseLea ist noch nicht mit der Datenbank verbunden.</Notice>;
  if (session === undefined) return <Notice>Einen Moment …</Notice>;
  if (!session) return <LoginPage />;
  return <Library key={session.user.id} userId={session.user.id} />;
}

function Library({ userId }: { userId: string }) {
  const route = useRoute();
  const [books, setBooks] = useState<Book[] | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [mine, everyone] = await Promise.all([fetchBooks(userId), fetchProfiles()]);
      setBooks(mine);
      setProfiles(everyone);
    } catch (cause) {
      setError(problem(cause));
    }
  }, [userId]);

  useEffect(() => void load(), [load]);

  // Books added by an earlier version lack details that are looked up today.
  const loaded = books !== null;
  useEffect(() => {
    const incomplete = (books ?? []).filter((b) => b.isbn && b.source === "lookup" && (!b.language || b.series_key === null));
    void (async () => {
      for (const book of incomplete) {
        try {
          const result = await lookupBook(book.isbn!);
          if (result.kind === "found") put(await completeEdition(book, result.book));
        } catch {
          return; // Tried again the next time the app opens.
        }
      }
    })();
  }, [loaded]);

  function put(book: Book) {
    setBooks((all) => {
      const others = (all ?? []).filter((other) => other.id !== book.id);
      return [book, ...others];
    });
  }

  if (error) {
    return (
      <Notice>
        {error}
        <button type="button" onClick={() => void load()}>Noch einmal versuchen</button>
      </Notice>
    );
  }
  const me = profiles.find((profile) => profile.id === userId);
  if (!books || !me) return <Notice>Deine Bücher werden geladen …</Notice>;

  const remove = (id: string) => setBooks((all) => (all ?? []).filter((book) => book.id !== id));

  const [page = "", id = ""] = route;
  return (
    <ShowPrice.Provider value={me.show_price}>
      <main>
        {page === "scan" ? (
          <ScanPage />
        ) : page === "neu" ? (
          <AddPage key={id} isbn={id || null} books={books} onAdded={put} />
        ) : page === "buch" ? (
          <BookPage key={id} book={books.find((book) => book.id === id)} onChange={put} onDelete={remove} />
        ) : page === "freunde" ? (
          <FriendsPage key={id} friends={profiles.filter((p) => p.id !== userId)} openId={id} />
        ) : page === "statistik" ? (
          <StatisticsPage books={books} />
        ) : page === "konto" ? (
          <AccountPage
            me={me}
            onChange={(next) => setProfiles((all) => all.map((p) => (p.id === next.id ? next : p)))}
          />
        ) : (
          <ShelfPage books={books} />
        )}
      </main>
      <nav aria-label="Hauptmenü">
        <Tab href="#/" active={page === "" || page === "buch"}>Regal</Tab>
        <Tab href="#/scan" active={page === "scan" || page === "neu"}>Scannen</Tab>
        <Tab href="#/freunde" active={page === "freunde"}>Freunde</Tab>
        <Tab href="#/konto" active={page === "konto" || page === "statistik"}>Konto</Tab>
      </nav>
    </ShowPrice.Provider>
  );
}

function Tab(props: { href: string; active: boolean; children: string }) {
  return (
    <a href={props.href} aria-current={props.active ? "page" : undefined}>{props.children}</a>
  );
}
