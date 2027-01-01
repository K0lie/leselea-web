# LeseLea

Digitale Bibliothek als Web-App: Bücher per Strichcode scannen und ins eigene Regal stellen.

Jede Person hat ein eigenes Regal und entscheidet, ob die anderen es sehen. Notizen bleiben immer privat.

## Einrichten

1. `supabase/schema.sql` einmal im SQL-Editor des Supabase-Projekts ausführen.
2. Projekt-URL und öffentlichen Schlüssel in `src/config.ts` eintragen. Niemals den geheimen Schlüssel.
3. Konten in Supabase unter Authentication > Users anlegen. Die freie Registrierung bleibt aus.

Buchdaten kommen von der Deutschen Nationalbibliothek und Open Library.

## Entwickeln

- `npm install`: Abhängigkeiten installieren
- `npm run dev`: lokal starten
- `npm test`: Tests ausführen
- `npm run build`: fertige Seite nach `dist/` bauen

Die Kamera funktioniert nur über HTTPS oder auf `localhost`.

