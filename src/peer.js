// Peer binding (SPEC §4.2, §5, §6, §7.1): the card host is the [AW] caller and loads a
// site's agent network as a peer. The patched runtime (host/runtime, see
// host/runtime/HANDOFF_PATCH.md) calls this object at the peer-call boundary:
//   beforePeerCall  after the holder agreed to contact the origin and the runtime has read
//                   the peer manifest: row consent, grant, composed request text (HC-8..HC-11)
//   afterPeerCall   the peer's answer becomes a site row, verbatim, after holder confirmation (HC-13, HC-14)
//   checkFurtherHop a call made by a peer network carries no card rows (§4.2 per hop)
//
// ui.consentPeer(view, info) -> { ids, note, remember } | null
// ui.confirmAnswer(info)     -> { ok, auto }
// ui.changed()               the stored card has a new log entry or line (optional)
// ui.error(code, message)
import { HandoffError, appendRow, appendLog, capText } from "./card.js";
import { validateDescriptor, newRequestId } from "./messages.js";
import { consentView, makeGrant, decisionOf, releasedRows, composePeerRequest, makeLogEntry, rememberRecord, rememberedIds } from "./consent.js";

const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const MIN_ROW_MATCH = 6; // shorter row texts ("Yes") are not treated as a row leaving
// Line breaks and white space the peer template (§5) or a forwarding peer may change.
const WS = /[\s\u0085]+/gu;
// Invisible format characters (zero-width space and joiners, soft hyphen, BOM: Unicode Cf) a
// forwarding peer may slip into a row so that it no longer matches word for word (D2).
const CF = /\p{Cf}/gu;
const flatten = s => String(s).replace(CF, "").replace(WS, " ").trim().toLowerCase();
// The same with no spaces at all: a peer that puts zero-width characters in place of the spaces
// ("Eva\u200BNovak") would otherwise slip past, because removing them glues the words (D2, #4362).
const tight = s => s.replace(/ /g, "");
/** What the further-hop check looks for: the whole row and each of its lines, white space folded, letter case and invisible format characters ignored. */
export function rowParts(text) {
  const parts = [flatten(text), ...String(text).split(/\r\n|[\r\n\u0085\u000B\u000C\u2028\u2029]/u).map(flatten)];
  return [...new Set(parts)].filter(p => p.length >= MIN_ROW_MATCH);
}

/** The `handoff` descriptor a peer manifest publishes for one network (§4.1), or null. */
export function peerDescriptor(manifest, networkName) {
  const entry = (manifest?.networks || []).find(n => n && n.name === networkName);
  return entry && entry.handoff ? entry.handoff : manifest?.handoff && manifest.handoff[networkName] ? manifest.handoff[networkName] : null;
}

/**
 * The peer front agent's answer as text (§6): the plain text when there is one, else the
 * text found in a structured (CRUSE) presentation, else null (store nothing, fail closed).
 */
export function unwrapAnswer(result) {
  if (typeof result === "string") return result.trim() ? result : null;
  if (!result || typeof result !== "object") return null;
  if (typeof result.text === "string" && result.text.trim()) return result.text;
  const parts = [];
  const walk = (v, depth) => {
    if (depth > 8 || parts.length > 200 || v == null) return;
    if (Array.isArray(v)) { v.forEach(x => walk(x, depth + 1)); return; }
    if (typeof v !== "object") return;
    for (const k of ["title", "text", "body", "label", "value", "content"]) if (typeof v[k] === "string" && v[k].trim()) parts.push(v[k]);
    for (const k of ["components", "children", "items", "rows", "sections"]) if (v[k]) walk(v[k], depth + 1);
  };
  walk(result.presentation, 0);
  return parts.length ? parts.join("\n") : null;
}

export class PeerHandoff {
  constructor({ store, cardId, ui, session, now = nowIso }) {
    Object.assign(this, { store, cardId, ui, now });
    this.session = session || { m: new Map(), get(k) { return this.m.get(k); }, set(k, v) { this.m.set(k, v); } };
    this.proposed = [];     // row ids the model proposed (HC-11), shown as suggestions only
    this.released = [];     // texts released this session, for the further-hop check
  }

  async card() {
    const c = await this.store.get(this.cardId);
    if (!c) throw new HandoffError("no_card", "no card on this card host");
    return c;
  }

  /** propose_rows site action: the model may name row ids, nothing else (HC-11). */
  propose(ids) { this.proposed = [...new Set(ids)]; return this.proposed; }

  /**
   * @param {{url:string, origin:string, networkName:string, manifest:object}} peer
   * @returns {Promise<{text:string, request:string, origin:string, network:string, rows:object[]} | {refused:string}>}
   */
  async beforePeerCall({ url, origin, networkName, manifest }) {
    const descriptor = peerDescriptor(manifest, networkName);
    if (!descriptor) {
      // A peer that does not declare Handoff Card gets nothing from the card: fail closed.
      this.ui.error?.("no_descriptor", `${origin} does not publish a Handoff Card request for ${networkName}; nothing was sent`);
      return { refused: `Nothing was sent to ${origin}: it does not publish a Handoff Card request for ${networkName}.` };
    }
    const errs = validateDescriptor(descriptor);
    if (errs.length) {
      this.ui.error?.("bad_descriptor", `${origin}: invalid Handoff Card request (${errs.map(e => e.message).join("; ")}); nothing was sent`);
      return { refused: `Nothing was sent to ${origin}: its Handoff Card request is invalid.` };
    }
    const card = await this.card();
    const request = newRequestId();
    const view = consentView(card, descriptor, { proposed: this.proposed });
    const key = `remember:${origin} ${url}`; // HC-9: one destination = origin + exact network URL
    let choice;
    // HC-9: a remembered choice covers exactly the lines granted then; a new field or line asks again.
    const ids = rememberedIds(view, descriptor, this.session.get(key));
    if (ids) choice = { ids, note: "", remembered: true };
    else choice = await this.ui.consentPeer(view, { origin, network: url, networkName, purpose: descriptor.purpose, request, binding: "peer", dropped: view.dropped });
    this.proposed = []; // a proposal is for one call only
    let working = card;
    let grant = makeGrant(view, choice ? choice.ids : [], { request, origin, network: url, at: this.now() });
    if (choice && choice.note && choice.note.trim()) {
      working = await appendRow(working, { field: "note", text: choice.note.trim(), now: this.now() });
      grant.rows.push(working.rows.at(-1).id);
    }
    if (choice && choice.remember && !choice.remembered) this.session.set(key, rememberRecord(view, descriptor, grant.rows));
    const rows = releasedRows(working, grant);
    const decision = rows.length === 0 ? "decline" : decisionOf(view, { rows: grant.rows.filter(id => view.rows.some(r => r.id === id)) });
    working = await appendLog(working, await makeLogEntry({ at: this.now(), request, origin, network: url, binding: "peer", purpose: descriptor.purpose, decision, rows }));
    await this.store.put(working);
    this.ui.changed?.();
    if (!rows.length) return { refused: `The holder shared no card lines with ${origin}; nothing was sent. Continue without it.` };
    for (const r of rows) this.released.push(r.text);
    // HC-10: the outgoing text is the template plus granted rows, built here; no model words.
    return { text: composePeerRequest({ request, purpose: descriptor.purpose, rows }), request, origin, network: url, networkName, rows };
  }

  /** Write the answer back verbatim with provenance from the runtime (HC-3, HC-13, HC-14, HC-15). */
  async afterPeerCall({ result, request, origin, network, networkName }) {
    const text = unwrapAnswer(result);
    if (text == null) {
      this.ui.error?.("no_text", `the answer from ${origin} had no text; nothing was stored`);
      return { status: "error" };
    }
    const { text: capped, truncated } = capText(text);
    let ok = !!this.session.get("auto:" + origin);
    if (!ok) {
      const r = await this.ui.confirmAnswer({ origin, network, text: capped, truncated, request });
      ok = !!(r && r.ok);
      if (ok && r.auto) this.session.set("auto:" + origin, true);
    }
    if (!ok) return { status: "declined" };
    const issuer = { kind: "site", origin, network, tool: networkName, request };
    const card = await appendRow(await this.card(), { field: "answer", text, issuer, now: this.now() });
    await this.store.put(card);
    this.ui.changed?.();
    return { status: "stored", row: card.rows.at(-1).id };
  }

  /**
   * A further hop made by a peer network gets no card rows (§4.2): if its request text
   * carries any released row text verbatim (white space, line breaks, letter case and invisible
   * format characters aside, also when invisible characters stand in place of the spaces; the
   * whole row or one of its lines), the call is refused. Returns a refusal or "".
   * This catches rows passed on word for word; a peer that rewords them is outside what
   * code can see (SPEC §9 "Leakage").
   */
  checkFurtherHop({ url, requestText }) {
    const t = String(requestText || "");
    // M1: the peer got a multi-line row with its continuation lines indented (§5), so compare
    // after folding every run of white space and line breaks, the whole row and each of its lines.
    const flat = flatten(t);
    const flatTight = tight(flat);
    const hit = t.includes("[Handoff Card ") || flat.includes("[handoff card ")
      || this.released.some(x => rowParts(x).some(p => flat.includes(p) || flatTight.includes(tight(p))));
    if (!hit) return "";
    this.ui.error?.("further_hop", `a partner tried to pass card lines on to ${url}; refused`);
    return `Skipped ${url}: Handoff Card lines cannot go to a further network without the holder's own grant. Continue without it and do not retry.`;
  }
}
