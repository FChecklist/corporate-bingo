// New-work plan step 11: one mobile-number field (country code list, then the number).
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";

const code = readFileSync(join(import.meta.dir, "../public/phonefield.js"), "utf8");
function page(html: string, loc?: string) {
  const win: any = new Window({ url: "http://localhost/" });
  win.document.body.innerHTML = html;
  win.fetch = async () => ({ ok: !!loc, text: async () => "fl=1\nloc=" + loc + "\n" });
  new Function("window", code)(win);
  win.PhoneField.scan();
  return win;
}
const box = (w: any) => w.document.getElementById("ph");
const list = (w: any) => w.document.querySelector("select[data-phonecc]");

test("India when the country is unknown, and the code is put in front of the number", () => {
  const w = page('<input id="ph">');
  expect(list(w).value).toBe("IN");
  box(w).value = "98765 43210";
  expect(w.PhoneField.value(box(w))).toBe("+91 98765 43210");
});

test("the visitor's country is preselected", async () => {
  const w = page('<input id="ph">', "GB");
  await new Promise((r) => setTimeout(r, 20));
  expect(list(w).value).toBe("GB");
  box(w).value = "07700 900123";
  expect(w.PhoneField.value(box(w))).toBe("+44 7700 900123");
});

test("a saved number, a number typed with +, and an empty box keep working", () => {
  const w = page('<input id="ph" value="+65 91234567">');
  expect(list(w).value).toBe("SG");
  expect(box(w).value).toBe("91234567");
  expect(w.PhoneField.value(box(w))).toBe("+65 91234567"); // untouched: as saved
  box(w).value = "+971 501234567";
  expect(w.PhoneField.value(box(w))).toBe("+971 501234567");
  box(w).value = "";
  expect(w.PhoneField.value(box(w))).toBe("");
});

test("a number already saved without a code keeps none, also when edited, unless the person picks a country", async () => {
  const w = page('<input id="ph" value="9876543210">', "US");
  await new Promise((r) => setTimeout(r, 20));
  expect(list(w).value).toBe("");
  expect(w.PhoneField.value(box(w))).toBe("9876543210");
  box(w).value = "9876543211";
  expect(w.PhoneField.value(box(w))).toBe("9876543211");
  list(w).value = "IN";
  list(w).dispatchEvent(new w.Event("change"));
  expect(w.PhoneField.value(box(w))).toBe("+91 9876543211");
});

test("a code typed without + is not doubled where numbers are short (United Arab Emirates, Singapore)", async () => {
  for (const [iso, typed] of [["AE", "971501234567"], ["SG", "6591234567"], ["IN", "919876543210"]]) {
    const w = page('<input id="ph">', iso);
    await new Promise((r) => setTimeout(r, 20));
    box(w).value = typed;
    expect(w.PhoneField.value(box(w))).toBe("+" + typed);
  }
});

test("a national number that begins like its own code still gets the code, and a leading 0 that is part of it stays", async () => {
  for (const [iso, typed, sent] of [["IN", "9123456789", "+91 9123456789"], ["IT", "3931234567", "+39 3931234567"], ["CI", "0701234567", "+225 0701234567"]]) {
    const w = page('<input id="ph">', iso);
    await new Promise((r) => setTimeout(r, 20));
    box(w).value = typed!;
    expect(w.PhoneField.value(box(w))).toBe(sent);
  }
});

test("only input boxes get the list: a heading with the same id is left alone", () => {
  const w = page('<h2 id="ph">Simple pricing</h2>');
  expect(list(w)).toBeNull();
});

test("the list can be found by the page while it is being used", () => {
  const w = page('<input id="ph">');
  expect(list(w).id).toBe("ph-cc");
});

test("a saved number written without a space is split and, untouched, sent as saved", () => {
  const w = page('<input id="ph" value="+447700900123">');
  expect(list(w).value).toBe("GB");
  expect(box(w).value).toBe("7700900123");
  expect(w.PhoneField.value(box(w))).toBe("+447700900123");
});

test("a number that is too short gets no code, so the page's check still refuses it", () => {
  const w = page('<input id="ph">');
  box(w).value = "12345678";
  expect(w.PhoneField.value(box(w))).toBe("12345678");
});

test("a page with its own country list is left alone", () => {
  const w = page('<select id="cc"></select><input id="ph">');
  expect(list(w)).toBeNull();
});
