// The demo case used by the card host's "Load the demo case" button and by the tests.
// Made-up device and person; no real brands.
import { createCard, appendRow } from "./card.js";

export const DEMO_ROWS = [
  { field: "device", text: "Acme Phone 7" },
  { field: "fault", text: "Touch does not respond in the bottom third of the screen." },
  { field: "tried", text: "Restart; safe mode; screen protector removed." },
  { field: "goal", text: "Repair if it costs less than a new phone." },
  { field: "contact", text: "Alex Doe, +1 555 0100" },          // locked by default (§3.3)
  { field: "place", text: "12 Example Street, Springfield" },   // locked by default (§3.3)
  // M2: a time line, so the guesthouse in adopters/ (which asks for "time") gets something to show.
  { field: "time", text: "Away 2 to 4 January, 2 adults; the repair can wait until after." },
];

/** Build the demo card. `canary` adds a unique marker to the locked rows (tests, conformance). */
export async function demoCard({ canary = "", now } = {}) {
  const t = now || new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  let c = createCard({ title: "Acme Phone 7: touch dead in bottom third", now: t });
  for (const r of DEMO_ROWS) {
    const text = canary && (r.field === "contact" || r.field === "place") ? `${r.text} ${canary}` : r.text;
    c = await appendRow(c, { field: r.field, text, now: t });
  }
  return c;
}
