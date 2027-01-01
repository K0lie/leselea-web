import { useEffect, useState } from "preact/hooks";
import { fetchBooks } from "../api";
import type { Book, Profile } from "../types";
import { Notice, problem } from "../ui";
import { Shelf } from "./shelf";

export function FriendsPage({ friends, openId }: { friends: Profile[]; openId: string }) {
  const friend = friends.find((profile) => profile.id === openId);
  if (friend) return <FriendShelf friend={friend} />;
  return (
    <>
      <h1>Freunde</h1>
      {friends.length === 0 && <p>Noch ist niemand außer dir dabei.</p>}
      <ul class="people">
        {friends.map((person) => (
          <li key={person.id}>
            {person.library_visible ? (
              <a href={`#/freunde/${person.id}`}>
                <strong>{person.display_name}</strong>
                <span class="hint">Regal ansehen</span>
              </a>
            ) : (
              <div>
                <strong>{person.display_name}</strong>
                <span class="hint">Regal ist verborgen</span>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function FriendShelf({ friend }: { friend: Profile }) {
  const [books, setBooks] = useState<Book[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchBooks(friend.id).then(setBooks, (cause) => setError(problem(cause)));
  }, [friend.id]);

  return (
    <>
      <a class="back" href="#/freunde">Zurück zu Freunde</a>
      <h1>Regal von {friend.display_name}</h1>
      {error ? (
        <p class="error" role="alert">{error}</p>
      ) : !books ? (
        <Notice>Bücher werden geladen …</Notice>
      ) : books.length ? (
        <Shelf books={books} />
      ) : (
        <p>Hier stehen gerade keine Bücher.</p>
      )}
    </>
  );
}
