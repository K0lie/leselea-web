import { useState } from "preact/hooks";
import { supabase } from "../api";
import { problem } from "../ui";

export function LoginPage() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    setBusy(true);
    setError("");
    const { error } = await supabase.auth.signInWithPassword({
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    });
    setBusy(false);
    if (error) {
      setError(
        error.code === "invalid_credentials"
          ? "E-Mail oder Passwort stimmt nicht."
          : problem(error),
      );
    }
  }

  return (
    <main class="login">
      <img src="./icon-512.png" alt="" width="160" height="160" />
      <h1>LeseLea</h1>
      <form onSubmit={submit}>
        <label>E-Mail<input name="email" type="email" autocomplete="username" required /></label>
        <label>
          Passwort
          <input name="password" type="password" autocomplete="current-password" required />
        </label>
        {error && <p class="error" role="alert">{error}</p>}
        <button class="primary" disabled={busy}>{busy ? "Wird angemeldet …" : "Anmelden"}</button>
      </form>
    </main>
  );
}
