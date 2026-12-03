import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkCaseSearchSafety, checkCaseShape } from "../src/lib/searchSafety";
import type { CaseData } from "../src/lib/types";

const sample = (): CaseData =>
  JSON.parse(readFileSync(new URL("../src/content/packs/practice/practice-1.json", import.meta.url), "utf8"));

function withExhibit(label: "A" | "B" | "C" | "D", text: string): CaseData {
  const c = sample();
  c.questions[0].exhibits.find((e) => e.label === label)!.text = text;
  return c;
}

const errors = (c: CaseData) => checkCaseSearchSafety(c).filter((f) => f.severity === "error");

test("sample case is search-safe and well formed", () => {
  const c = sample();
  assert.deepEqual(errors(c), []);
  assert.deepEqual(checkCaseShape(c), []);
});

test("the spec's original Exhibit B ('London, 2015.') is rejected", () => {
  const found = errors(withExhibit("B", "London, 2015."));
  assert.ok(found.some((f) => f.match === "2015"));
  assert.ok(found.some((f) => f.match.toLowerCase() === "london"));
});

const searchable = [
  ["a year", "It happened in 1987, just before dawn."],
  ["a decade", "Back in the 1960s nobody locked their doors."],
  ["a number", "They got away with 14 boxes."],
  ["money", "Around £14 was missing from the till."],
  ["a month", "It was a cold night in March."],
  ["a holiday", "Staff were away for Easter."],
  ["a quote", 'A witness said "they looked like workmen".'],
  ["a name mid-sentence", "The guard said Reggie had a key."],
  ["a case search term", "The street was full of jewellers in hatton garden."],
] as const;

for (const [what, text] of searchable) {
  test(`free exhibit with ${what} is an error`, () => {
    assert.ok(errors(withExhibit("A", text)).length > 0, text);
  });
}

test("paid exhibits with searchable details are warnings, not errors", () => {
  const findings = checkCaseSearchSafety(withExhibit("D", "It happened in 1987."));
  assert.equal(findings.filter((f) => f.severity === "error").length, 0);
  assert.ok(findings.some((f) => f.severity === "warning" && f.where === "Q1 Exhibit D"));
});

test("sentence-initial capitals and apostrophes are fine", () => {
  assert.deepEqual(errors(withExhibit("A", "Nobody came. The guard's radio was off. CCTV was down.")), []);
});

test("an exhibit that names the answer outright is rejected", () => {
  const problems = checkCaseShape(withExhibit("D", "It was a safe deposit burglary."));
  assert.ok(problems.some((p) => p.includes("names the answer")));
});
