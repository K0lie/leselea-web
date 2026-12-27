import { expect, test } from "vitest";
import { checkBookBarcode } from "../src/isbn";

test("accepts 978 and 979 book numbers", () => {
  expect(checkBookBarcode("9780143127741")).toEqual({ ok: true, isbn: "9780143127741" });
  expect(checkBookBarcode("9791034304332").ok).toBe(true);
});

test("rejects a wrong check digit", () => {
  expect(checkBookBarcode("9780143127742")).toEqual({ ok: false, reason: "bad-checksum" });
});

test("rejects barcodes that are not books", () => {
  for (const code of ["4006381333931", "9790060115615", "", "978014312774"]) {
    expect(checkBookBarcode(code)).toEqual({ ok: false, reason: "not-a-book" });
  }
});
