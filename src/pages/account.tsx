import { useState } from "preact/hooks";
import { supabase, updateProfile } from "../api";
import type { Profile } from "../types";
import { problem } from "../ui";

export function AccountPage({ me, onChange }: { me: Profile; onChange: (me: Profile) => void }) {
  const [message, setMessage] = useState("");

  async function attempt(action: () => Promise<void>, done: string) {
    setMessage("");
    try {
      await action();
      setMessage(done);
    } catch (cause) {
      setMessage(problem(cause));
    }
  }

  const change = (changes: Partial<Profile>, done: string) =>
    attempt(async () => onChange(await updateProfile(me.id, changes)), done);

  return (
    <>
      <h1>Konto</h1>
      <a class="button" href="#/statistik">Statistik</a>
      <Switch
        label="Mein Regal den anderen zeigen"
        hint="Sie sehen dann Bücher, Lesestatus und Bewertungen. Notizen und Lesedaten bleiben immer privat."
        checked={me.library_visible}
        onChange={(visible) =>
          void change(
            { library_visible: visible },
            visible ? "Dein Regal ist jetzt für die anderen sichtbar." : "Dein Regal ist jetzt verborgen.",
          )
        }
      />
      <Switch
        label="Buchpreise anzeigen"
        hint="Deutscher Ladenpreis zum Zeitpunkt der Erfassung, soweit bekannt."
        checked={me.show_price}
        onChange={(show) =>
          void change({ show_price: show }, show ? "Preise werden angezeigt." : "Preise sind ausgeblendet.")
        }
      />
      <p role="status">{message}</p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get("name")).trim();
          void change({ display_name: name }, "Name gespeichert.");
        }}
      >
        <label>
          Name, den die anderen sehen
          <input name="name" required pattern=".*\S.*" maxLength={40} defaultValue={me.display_name} />
        </label>
        <button>Name speichern</button>
      </form>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const password = String(new FormData(form).get("password"));
          void attempt(async () => {
            const { error } = await supabase.auth.updateUser({ password });
            if (error) throw error;
            form.reset();
          }, "Passwort geändert.");
        }}
      >
        <label>
          Neues Passwort, mindestens 10 Zeichen
          <input name="password" type="password" autocomplete="new-password" minLength={10} required />
        </label>
        <button>Passwort ändern</button>
      </form>

      <button type="button" onClick={() => void supabase.auth.signOut({ scope: "local" })}>Abmelden</button>

      <p class="hint">
        Buchdaten: <a href="https://www.dnb.de">Deutsche Nationalbibliothek</a> und{" "}
        <a href="https://openlibrary.org">Open Library</a>. Cover: Open Library.
      </p>
    </>
  );
}

function Switch(props: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label class="switch">
      <input
        type="checkbox"
        role="switch"
        checked={props.checked}
        onChange={(event) => {
          const wanted = event.currentTarget.checked;
          // Shows the saved state again until the database has confirmed.
          event.currentTarget.checked = props.checked;
          props.onChange(wanted);
        }}
      />
      <span>
        <strong>{props.label}</strong>
        <span class="hint">{props.hint}</span>
      </span>
    </label>
  );
}
