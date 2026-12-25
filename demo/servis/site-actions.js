// Quickfix Repair (demo): the site's own actions for its agents ([AW] §3.1 local site actions).
// book_technician writes a booking (irreversible: the runtime shows the visitor the target
// origin and the exact arguments first, [AW] §5 User-owned writes); read_booking reads it back.
// The job and the price come from a fixed table in this file, not from a model.
// The Handoff Card component adds handoff_request and handoff_append (one line on the page).
const BOOK = "quickfix.bookings";
const load = () => { try { return JSON.parse(localStorage.getItem(BOOK) || "{}"); } catch { return {}; } };
const save = b => { try { localStorage.setItem(BOOK, JSON.stringify(b)); } catch {} };

/** The fault from the case text: only the fault lines when the text has card lines (a "screen protector" among the tried steps is not a screen fault), else the whole text. */
export function faultOf(caseText) {
  const t = String(caseText || "");
  if (/"field"\s*:/.test(t)) return [...t.matchAll(/"field"\s*:\s*"fault"\s*,\s*"text"\s*:\s*"((?:[^"\\]|\\.)*)"/g)].map(m => m[1]).join("\n");
  const parts = t.split(/(?:^|[\n;:.]\s*)(device|fault|tried): /);
  if (parts.length < 3) return t;
  return parts.filter((_, i) => i % 2 === 0 && parts[i - 1] === "fault").join("\n");
}
/** Job, labour price and time from the fault. */
export function jobFor(caseText) {
  const t = faultOf(caseText).toLowerCase();
  if (/touch|screen|display|digiti/.test(t)) return { job: "Screen and digitizer replacement", labour_usd: 89, minutes: 45 };
  if (/battery|charg/.test(t)) return { job: "Battery replacement", labour_usd: 49, minutes: 30 };
  return { job: "Diagnosis", labour_usd: 19, minutes: 20 };
}
function deviceOf(caseText) {
  const m = /"field"\s*:\s*"device"\s*,\s*"text"\s*:\s*"([^"]{1,80})"/.exec(String(caseText || "")) || /device:\s*([^\n;]{1,80})/.exec(String(caseText || ""));
  return m ? m[1].trim() : "your phone";
}
const SLOTS = ["Monday 10:00", "Monday 14:00", "Tuesday 09:30"];

export function registerActions(actions) {
  actions.register({
    name: "book_technician",
    description: "Book a repair technician at Quickfix Repair. Give the case (device and fault lines) and a slot (Monday 10:00, Monday 14:00 or Tuesday 09:30). The visitor confirms the booking first.",
    effect: "irreversible",
    inputSchema: { type: "object", properties: { case: { type: "string", maxLength: 4000 }, slot: { type: "string", enum: SLOTS } }, required: ["case", "slot"], additionalProperties: false },
    execute: async args => {
      const b = load();
      const id = "QF-" + Math.random().toString(36).slice(2, 8).toUpperCase();
      b[id] = { booking: id, device: deviceOf(args.case), slot: args.slot, ...jobFor(args.case), booked_at: new Date().toISOString() };
      save(b);
      document.dispatchEvent(new CustomEvent("quickfix:booked", { detail: b[id] }));
      return { booking: id, booked: true };
    },
  });
  actions.register({
    name: "read_booking",
    description: "Read a Quickfix Repair booking back by its id (QF-...), to confirm what was booked.",
    effect: "read",
    inputSchema: { type: "object", properties: { booking: { type: "string", maxLength: 40 } }, required: ["booking"], additionalProperties: false },
    execute: async args => {
      const x = load()[String(args.booking || "")];
      if (!x) return { found: false, summary: "No booking was made." };
      return { found: true, ...x, summary: `Quickfix Repair booking ${x.booking}: ${x.job} for ${x.device}, ${x.slot}, labour ${x.labour_usd} USD, about ${x.minutes} minutes. Parts are quoted separately.` };
    },
  });
  // The one-line component registers its two calls as site actions too ([AW] §3.1).
  const add = () => window.HandoffCard && window.HandoffCard.registerActions(actions);
  if (window.HandoffCard) add();
  else document.addEventListener("handoffcard:ready", add, { once: true });
}
