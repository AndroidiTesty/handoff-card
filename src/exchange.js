// Export and import of a whole card as one JSON file (HC-20).
import { verifyCard, HandoffError, MEDIA_TYPE } from "./card.js";

/** Full card including log and unknown members, as one JSON text. Refuses to export a card that fails verification. */
export async function exportCard(card) {
  const v = await verifyCard(card);
  if (!v.ok) throw new HandoffError("invalid_card", "card failed verification; not exported", v.errors);
  return { mediaType: MEDIA_TYPE, filename: `${card.id}.handoff-card.json`, text: JSON.stringify(card, null, 2) + "\n" };
}

/**
 * Parse and verify every sha256 and the prev chain. Never accepts a card with a failing row;
 * returns the failing rows so the card host can show them to the holder (HC-20, HC-19).
 * @returns {{ok:boolean, card?:object, errors:object[], failingRows:{index:number,id:string|null}[]}}
 */
export async function importCard(text) {
  let card;
  try { card = JSON.parse(text); }
  catch (e) { return { ok: false, errors: [{ path: "", code: "malformed_json", message: String(e.message || e) }], failingRows: [] }; }
  const v = await verifyCard(card);
  if (!v.ok) return { ok: false, errors: v.errors, failingRows: v.failingRows };
  // N5, M4: whoever wrote the file chose every issuer in it, the holder's lines included. Every
  // row that came in a file is marked, and the card host says so next to its issuer (HC-3 covers
  // rows it wrote itself). `imported` is outside the sha256 and the prev chain, so the card still verifies.
  for (const r of card.rows) if (r && typeof r === "object") r.imported = true;
  return { ok: true, card, errors: [], failingRows: [] };
}
