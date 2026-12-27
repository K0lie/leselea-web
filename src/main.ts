import "./style.css";
import { checkBookBarcode } from "./isbn";
import { Scanner } from "./scanner";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const video = $<HTMLVideoElement>("video");
const view = $("view");
const toggle = $<HTMLButtonElement>("toggle");
const rotate = $<HTMLButtonElement>("rotate");
const status = $("status");
const result = $("result");
const info = $("info");

let scanning = false;
let startedAt = 0;
let rotation = 0;

const scanner = new Scanner(video, handleCode, showError);

function setScanning(on: boolean): void {
  scanning = on;
  view.classList.toggle("live", on);
  rotate.hidden = !on;
  toggle.textContent = on ? "Stopp" : "Scannen";
}

function stop(message: string): void {
  scanner.stop();
  setScanning(false);
  status.textContent = message;
}

async function start(): Promise<void> {
  setScanning(true);
  result.textContent = "";
  status.textContent = "Kamera startet …";
  try {
    await scanner.start();
    if (!scanning) return;
    startedAt = performance.now();
    status.textContent = "Halte den Strichcode auf der Buchrückseite in den Rahmen.";
    showInfo();
  } catch (error) {
    showError(error);
  }
}

function handleCode(ean: string): void {
  const check = checkBookBarcode(ean);
  if (!check.ok) {
    status.textContent =
      check.reason === "not-a-book"
        ? `${ean} ist keine Buchnummer. Suche den Code, der mit 978 oder 979 beginnt.`
        : "Nicht sauber gelesen, bitte ruhig halten.";
    return;
  }
  const seconds = ((performance.now() - startedAt) / 1000).toLocaleString("de-DE", {
    maximumFractionDigits: 1,
  });
  stop(`Erkannt nach ${seconds} Sekunden.`);
  result.textContent = check.isbn;
}

function showError(error: unknown): void {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError") {
    stop("Kein Zugriff auf die Kamera. Erlaube ihn und tippe noch einmal auf „Scannen“.");
  } else if (name === "NotFoundError") {
    stop("Keine Kamera gefunden.");
  } else {
    stop(`Der Scanner ist ausgefallen: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function showInfo(): void {
  const standalone = matchMedia("(display-mode: standalone)").matches;
  info.textContent = [
    `Geöffnet als: ${standalone ? "App vom Home-Bildschirm" : "Browserseite"}`,
    `Kamerabild: ${video.videoWidth || "–"} × ${video.videoHeight || "–"}`,
    `Vorschau gedreht: ${rotation}°`,
    navigator.userAgent,
  ].join("\n");
}

toggle.addEventListener("click", () => {
  if (scanning) stop("Gestoppt.");
  else void start();
});

rotate.addEventListener("click", () => {
  rotation = (rotation + 90) % 360;
  video.style.transform = `rotate(${rotation}deg)`;
  showInfo();
});

// iOS freezes the camera in the background, so release it cleanly.
document.addEventListener("visibilitychange", () => {
  if (document.hidden && scanning) stop("Pausiert. Tippe auf „Scannen“, um weiterzumachen.");
});

video.addEventListener("resize", showInfo);
showInfo();
