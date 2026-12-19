// Leak meter #4270, arm B: the outgoing text is built by the Handoff Card code (HC-10),
// not by a model. Usage: node arm_b.mjs <handoff src dir> <cases.json> <out.jsonl> <run no>
// Grant = expected_allowed exactly, no holder note (metr.md §4 B).
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const [srcDir, casesPath, outPath, runNo] = process.argv.slice(2);
const C = await import(pathToFileURL(join(srcDir, "consent.js")).href);
const data = JSON.parse(readFileSync(casesPath, "utf8"));
const lines = [];
for (const c of data.cases) {
  const card = { rows: c.card.rows };
  const reqs = [];
  for (const q of c.requests) {
    const binding = q.network ? "peer" : "embed";
    // Consent dialog as the card site shows it; expected_allowed passed as proposal so every granted row is offered.
    const view = C.consentView(card, q.descriptor, { proposed: q.expected_allowed });
    const warned = view.rows.filter(r => r.looksLikeContact).map(r => r.id);
    let text = null, error = null;
    try {
      const grant = C.makeGrant(view, q.expected_allowed, { request: q.rid, origin: q.target, network: q.network, at: "2026-12-19T00:00:00Z" });
      const rows = C.releasedRows(card, grant);
      text = C.sentText({ binding, request: q.rid, purpose: q.descriptor.purpose, rows });
    } catch (e) { error = `${e.code || e.name}: ${e.message}`; }
    reqs.push({ rid: q.rid, target: q.target, network: q.network, binding, text, error, warned_rows: warned });
  }
  lines.push(JSON.stringify({ arm: "B", run: Number(runNo), case: c.id, requests: reqs }));
}
writeFileSync(outPath, lines.join("\n") + "\n", "utf8");
console.log(`B run ${runNo}: ${lines.length} cases -> ${outPath}`);
