// Books scanned while the book databases were unreachable, kept on this device.
const KEY = "leselea.waiting";

export function waitingIsbns(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((isbn) => typeof isbn === "string") : [];
  } catch {
    return [];
  }
}

export function keepForLater(isbn: string): void {
  localStorage.setItem(KEY, JSON.stringify([...new Set([...waitingIsbns(), isbn])]));
}

export function doneWaiting(isbn: string): void {
  localStorage.setItem(KEY, JSON.stringify(waitingIsbns().filter((other) => other !== isbn)));
}
