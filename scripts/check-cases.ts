// Usage: npm run check:cases
// Fails (exit 1) if any free text in a case could be searched, or a case is malformed.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkCaseSearchSafety, checkCaseShape } from "../src/lib/searchSafety";
import type { CaseData } from "../src/lib/types";

// Daily cases, plus every Case Files pack (one folder per pack).
const root = join(process.cwd(), "src/content");
const dirs = [
  "cases",
  ...readdirSync(join(root, "packs"), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => `packs/${d.name}`),
];
const files = dirs.flatMap((d) =>
  readdirSync(join(root, d))
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => `${d}/${f}`),
);
const seenIds = new Set<string>();

let errors = 0;
let warnings = 0;

for (const file of files) {
  const c = JSON.parse(readFileSync(join(root, file), "utf8")) as CaseData;
  const shape = checkCaseShape(c);
  if (seenIds.has(c.id)) shape.push(`duplicate case id "${c.id}"`);
  seenIds.add(c.id);
  const findings = checkCaseSearchSafety(c);
  const caseErrors = shape.length + findings.filter((f) => f.severity === "error").length;
  const caseWarnings = findings.filter((f) => f.severity === "warning").length;
  errors += caseErrors;
  warnings += caseWarnings;

  const mark = caseErrors ? "FAIL" : caseWarnings ? "WARN" : "OK  ";
  console.log(`${mark} ${file} (#${c.number}, ${c.status})`);
  for (const p of shape) console.log(`   error   ${p}`);
  for (const f of findings) {
    console.log(`   ${f.severity.padEnd(7)} ${f.where}: ${f.rule}: "${f.match}"`);
    console.log(`           ${f.text}`);
  }
}

console.log(`\n${files.length} case(s), ${errors} error(s), ${warnings} warning(s)`);
if (errors) {
  console.log("Free text (prompts, options, Exhibits A and B) must not contain anything searchable.");
  process.exit(1);
}
