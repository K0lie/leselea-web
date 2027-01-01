import { useEffect, useRef, useState } from "preact/hooks";
import { checkBookBarcode } from "../isbn";

export function ScanPage() {
  const video = useRef<HTMLVideoElement>(null);
  const [message, setMessage] = useState("Kamera startet …");
  const [stopped, setStopped] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [turn, setTurn] = useState(() => Number(localStorage.getItem("leselea.turn")) || 0);

  useEffect(() => {
    let active = true;
    let stopCamera = () => {};
    const end = (text: string) => {
      active = false;
      stopCamera();
      setStopped(true);
      setMessage(text);
    };
    const onHidden = () => {
      // iOS freezes the camera in the background, so release it cleanly.
      if (document.hidden && active) end("Der Scanner ist pausiert.");
    };
    document.addEventListener("visibilitychange", onHidden);
    setStopped(false);
    setMessage("Kamera startet …");

    void (async () => {
      try {
        // The decoder is large, so it only loads when someone scans.
        const { Scanner } = await import("../scanner");
        if (!active || !video.current) return;
        const scanner = new Scanner(
          video.current,
          (ean) => {
            const check = checkBookBarcode(ean);
            if (check.ok) {
              active = false;
              scanner.stop();
              location.hash = `#/neu/${check.isbn}`;
            } else if (check.reason === "not-a-book") {
              setMessage("Das ist keine Buchnummer. Suche den Code, der mit 978 oder 979 beginnt.");
            }
          },
          (error) => end(cameraProblem(error)),
        );
        stopCamera = () => scanner.stop();
        await scanner.start();
        if (active) setMessage("Halte den Strichcode auf der Buchrückseite in den Rahmen.");
      } catch (error) {
        if (active) end(cameraProblem(error));
      }
    })();

    return () => {
      active = false;
      stopCamera();
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [attempt]);

  function rotate() {
    const next = (turn + 90) % 360;
    localStorage.setItem("leselea.turn", String(next));
    setTurn(next);
  }

  return (
    <>
      <h1>Buch scannen</h1>
      <div class="camera">
        <video ref={video} playsInline muted style={{ transform: `rotate(${turn}deg)` }} />
        {!stopped && <div class="frame" />}
      </div>
      <p role="status">{message}</p>
      {stopped ? (
        <button type="button" class="primary" onClick={() => setAttempt(attempt + 1)}>Weiter scannen</button>
      ) : (
        <button type="button" onClick={rotate}>Bild steht schief? Drehen</button>
      )}
      <a class="button" href="#/neu">Ohne Strichcode eintragen</a>
    </>
  );
}

function cameraProblem(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError") return "LeseLea darf die Kamera nicht benutzen. Erlaube den Zugriff und versuche es noch einmal.";
  if (name === "NotFoundError") return "Dieses Gerät hat keine Kamera. Du kannst das Buch von Hand eintragen.";
  return "Die Kamera lässt sich nicht starten. Schließe andere Apps, die sie benutzen, und versuche es noch einmal.";
}
