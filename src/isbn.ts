export type IsbnCheck =
  | { ok: true; isbn: string }
  | { ok: false; reason: "not-a-book" | "bad-checksum" };

/** Checks whether a scanned EAN-13 is a book number. */
export function checkBookBarcode(ean: string): IsbnCheck {
  // 9790 is sheet music (ISMN), not a book.
  if (!/^(978|979(?!0))\d{10}$/.test(ean)) {
    return { ok: false, reason: "not-a-book" };
  }
  const sum = [...ean].reduce(
    (total, digit, i) => total + Number(digit) * (i % 2 === 0 ? 1 : 3),
    0,
  );
  return sum % 10 === 0
    ? { ok: true, isbn: ean }
    : { ok: false, reason: "bad-checksum" };
}
