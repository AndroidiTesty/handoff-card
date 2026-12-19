import { createHash } from "node:crypto";
import { createCard, appendRow, appendLog } from "../src/card.js";

/** Independent SHA-256 (Node's OpenSSL), to cross-check the WebCrypto path. */
export const nodeSha = s => createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");

export const T0 = "2026-12-19T20:41:07Z";
export const SITE = "https://repair.example";

/** The SPEC §3 example card, built through the API. */
export async function exampleCard() {
  let c = createCard({ id: "c_7f3a9e", title: "Acme Phone 7: touch dead in bottom third", now: T0 });
  c = await appendRow(c, { id: "r1", field: "device", text: "Acme Phone 7", now: T0 });
  c = await appendRow(c, { id: "r2", field: "contact", text: "Jan, +420 CANARY-0001", now: "2026-12-19T20:41:40Z" });
  c = await appendRow(c, { id: "r3", field: "fault", text: "Touch does not respond in the bottom third of the screen.", now: "2026-12-19T20:42:00Z" });
  c = await appendLog(c, { at: "2026-12-19T20:43:58Z", request: "q_91c2AAAAAAAAAAAAAAAA", origin: SITE, decision: "allow", sent: ["r1", "r3"], sent_sha256: nodeSha("x") });
  c = await appendRow(c, { id: "r5", field: "answer", text: "Labour estimate for screen replacement: 899 INR",
    issuer: { kind: "site", origin: SITE, network: SITE + "/agents/repair_service", tool: "get_labor_quote", request: "q_91c2AAAAAAAAAAAAAAAA" },
    now: "2026-12-19T20:44:12Z" });
  return c;
}
