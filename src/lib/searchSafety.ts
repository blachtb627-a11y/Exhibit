// Checks case text for anything a player could paste into a search engine
// to look up the real crime.
//
// Rules:
//  - "Free" text (question prompts, answer options, Exhibits A and B) must be
//    unsearchable. Any finding there is an ERROR and the case cannot ship.
//  - Paid Exhibits C and D may narrow things down (a rough era, a type of
//    place), but findings are reported as WARNINGS so a writer looks again:
//    exhibits stay on screen for later questions, so one searchable paid clue
//    can give away every remaining answer.
//  - The case file (shown after the case ends) is not checked.

import type { CaseData } from "./types";
import { OPTION_COUNT, QUESTION_COUNT, ROUND_KEYS } from "./game";

export type Severity = "error" | "warning";

export interface Finding {
  severity: Severity;
  where: string; // e.g. "Q2 Exhibit B"
  rule: string;
  match: string;
  text: string;
}

const MONTHS =
  "january|february|march|april|may|june|july|august|september|october|november|december";
const WEEKDAYS = "monday|tuesday|wednesday|thursday|friday|saturday|sunday";
const HOLIDAYS =
  "easter|christmas|thanksgiving|new year|hanukkah|halloween|ramadan|diwali|bank holiday|independence day|labor day|labour day|memorial day";

// Words that are fine with a capital letter mid-sentence.
const CAPITAL_ALLOWLIST = new Set(["I", "OK", "TV", "CCTV", "ID", "DNA", "ATM", "GPS"]);

interface Rule {
  name: string;
  test: (text: string) => string[];
}

function regexRule(name: string, re: RegExp): Rule {
  return {
    name,
    test: (text) => Array.from(text.matchAll(re), (m) => m[0]),
  };
}

const RULES: Rule[] = [
  regexRule("year or decade", /\b(1[0-9]|20)\d0s\b|\b'\d0s\b|\b(1[5-9]|20)\d\d\b/g),
  regexRule("number (amounts, ages, counts and addresses narrow a search)", /\d/g),
  regexRule("currency or money amount", /[$£€¥]|\b(dollars?|pounds?|euros?|francs?|marks|million|billion)\b/gi),
  regexRule("month", new RegExp(`\\b(${MONTHS})\\b`, "gi")),
  regexRule("named day or holiday", new RegExp(`\\b(${WEEKDAYS}|${HOLIDAYS})\\b`, "gi")),
  regexRule("quotation (quotes and headlines can be searched word for word)", /["“”«»]|(^|\s)'[^']{3,}'(\s|[.,!?]|$)/g),
  {
    // A capital letter that is not starting a sentence is usually a name:
    // a person, street, town, company, ship, gang nickname...
    name: "proper noun (names, places, companies, nicknames)",
    test: (text) => {
      const hits: string[] = [];
      const re = /\b[A-Z][\p{L}'’-]*/gu;
      for (const m of text.matchAll(re)) {
        const word = m[0];
        const before = text.slice(0, m.index).trimEnd();
        const sentenceStart = before === "" || /[.!?:]$/.test(before);
        if (sentenceStart) continue;
        if (CAPITAL_ALLOWLIST.has(word)) continue;
        hits.push(word);
      }
      return hits;
    },
  },
];

function termRule(terms: string[]): Rule {
  return {
    name: "case search term",
    test: (text) => {
      const lower = text.toLowerCase();
      return terms.filter((t) => t.trim() && lower.includes(t.toLowerCase()));
    },
  };
}

function checkText(text: string, where: string, severity: Severity, rules: Rule[]): Finding[] {
  const out: Finding[] = [];
  for (const rule of rules) {
    const matches = [...new Set(rule.test(text))];
    for (const match of matches) {
      out.push({ severity, where, rule: rule.name, match, text });
    }
  }
  return out;
}

export function checkCaseSearchSafety(c: CaseData): Finding[] {
  const rules = [...RULES, termRule(c.search_terms ?? [])];
  const findings: Finding[] = [];

  c.questions.forEach((q, qi) => {
    const qn = `Q${qi + 1}`;
    findings.push(...checkText(q.prompt, `${qn} prompt`, "error", rules));
    q.options.forEach((o, oi) => {
      findings.push(...checkText(o, `${qn} option ${oi + 1}`, "error", rules));
    });
    for (const ex of q.exhibits) {
      const free = ex.label === "A" || ex.label === "B";
      findings.push(
        ...checkText(ex.text, `${qn} Exhibit ${ex.label}`, free ? "error" : "warning", rules),
      );
    }
  });

  return findings;
}

/** Structural checks that are not about searchability. */
export function checkCaseShape(c: CaseData): string[] {
  const problems: string[] = [];
  const keys: readonly string[] = ROUND_KEYS;
  if (c.questions.length !== QUESTION_COUNT)
    problems.push(`expected ${QUESTION_COUNT} questions, found ${c.questions.length}`);
  c.questions.forEach((q, i) => {
    const qn = `Q${i + 1}`;
    if (q.key !== keys[i]) problems.push(`${qn}: key should be "${keys[i]}", found "${q.key}"`);
    if (q.options.length !== OPTION_COUNT)
      problems.push(`${qn}: needs ${OPTION_COUNT} options, found ${q.options.length}`);
    if (q.correct_index < 0 || q.correct_index >= q.options.length)
      problems.push(`${qn}: correct_index out of range`);
    const labels = q.exhibits.map((e) => e.label).join("");
    if (labels !== "ABCD") problems.push(`${qn}: exhibits must be A, B, C, D in order (found ${labels})`);
    const correct = q.options[q.correct_index]?.toLowerCase();
    for (const e of q.exhibits) {
      if (correct && e.text.toLowerCase().includes(correct))
        problems.push(`${qn} Exhibit ${e.label}: names the answer outright`);
    }
  });
  if (!c.search_terms || c.search_terms.length === 0)
    problems.push("search_terms is empty: list the names, places and years someone could search for");
  if (c.status !== "draft" && c.case_file.sources.length < 2)
    problems.push("case file needs at least 2 sources before it can be scheduled");
  return problems;
}
