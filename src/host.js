// Card host side of the embed binding (SPEC §4, §6, §7.2). No DOM: the bridge page gives
// it a store, the requesting origin from ?site= and a `ui` that asks the holder.
//
// ui.consent(view, info)        -> { ids, note, remember } to release, or null to decline
// ui.confirmAppend(info)        -> { ok, auto }  (auto = add answers from this origin for the session)
// ui.error(code, message)       -> show a visible error (fail closed, HC-19)
// session: { get(key), set(key, value) } for "remember for this origin" (session only, HC-9, HC-14);
//          remember covers only the lines the holder granted for the fields asked then
import { HandoffError, appendRow, appendLog, isOrigin, capText } from "./card.js";
import { acceptMessage, makeMessage } from "./messages.js";
import { consentView, makeGrant, decisionOf, releasedRows, embedPayload, makeLogEntry, rememberRecord, rememberedIds } from "./consent.js";

const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

export class BridgeCore {
  constructor({ store, cardId, site, ui, session = memorySession(), now = nowIso }) {
    // HC-16: an opaque or malformed requesting origin cannot be named on a row.
    if (!isOrigin(site)) throw new HandoffError("opaque_origin", `requesting origin "${site}" refused`);
    Object.assign(this, { store, cardId, site, ui, session, now });
    this.open = new Map(); // request id -> { origin, appended }
    this.busy = Promise.resolve();
  }

  /** Handle one message event; returns the reply message to post to event.origin, or null. */
  handle(event) {
    const run = () => this._handle(event);
    const p = this.busy.then(run, run); // one dialog at a time, in arrival order
    this.busy = p.then(() => undefined, () => undefined);
    return p;
  }

  async _handle(event) {
    let m;
    try { m = acceptMessage(event, this.site); }
    catch (e) {
      // Foreign origins are ignored silently (HC-16); everything else is shown (HC-19).
      if (e.code !== "foreign_origin") this.ui.error?.(e.code, e.message);
      return null;
    }
    if (m.type === "request") return this.onRequest(m, event.origin);
    if (m.type === "append") return this.onAppend(m, event.origin);
    return null;
  }

  async card() {
    const c = await this.store.get(this.cardId);
    if (!c) throw new HandoffError("no_card", "no card on this card host");
    return c;
  }

  async onRequest(m, origin) {
    const card = await this.card();
    // HC-18: a reused id (open now, or already in the log) is rejected; nothing is sent.
    if (this.open.has(m.request) || (card.log || []).some(e => e.request === m.request)) {
      this.ui.error?.("reused_request", `request id ${m.request} was used before; refused`);
      return null;
    }
    const d = m.descriptor;
    const view = consentView(card, d);
    let choice;
    // HC-9: a remembered choice covers exactly the lines granted then; a new field or line asks again.
    const ids = rememberedIds(view, d, this.session.get("remember:" + origin));
    if (ids) choice = { ids, note: "", remembered: true };
    else choice = await this.ui.consent(view, { origin, purpose: d.purpose, request: m.request, binding: "embed" });
    let working = card, grant = makeGrant(view, [], { request: m.request, origin, at: this.now() });
    if (choice) {
      grant = makeGrant(view, choice.ids, { request: m.request, origin, at: this.now() });
      if (choice.note && choice.note.trim()) {
        // HC-8: the holder's own note becomes a holder row and goes with this grant.
        working = await appendRow(working, { field: "note", text: choice.note.trim(), now: this.now() });
        grant.rows.push(working.rows.at(-1).id);
      }
      if (choice.remember && !choice.remembered) this.session.set("remember:" + origin, rememberRecord(view, d, grant.rows));
    }
    const rows = releasedRows(working, grant);
    const decision = grant.rows.length === 0 ? "decline" : decisionOf(view, { rows: grant.rows.filter(id => view.rows.some(r => r.id === id)) });
    working = await appendLog(working, await makeLogEntry({
      at: this.now(), request: m.request, origin, binding: "embed", purpose: d.purpose, decision, rows,
    }));
    await this.store.put(working);
    // An answer may follow only a request that released lines (N8): after a decline or
    // "nothing matching" the request is closed, and the reply shape stays the same (HC-7).
    this.open.set(m.request, { origin, appended: !rows.length });
    // HC-7: a decline and "nothing matching" have the same shape.
    return rows.length
      ? makeMessage("response", { request: m.request, status: "ok", rows: embedPayload(rows) })
      : makeMessage("response", { request: m.request, status: "none", rows: [] });
  }

  async onAppend(m, origin) {
    const open = this.open.get(m.request);
    // HC-18: only an open request from the same origin, and only one answer per request.
    if (!open || open.origin !== origin || open.appended) {
      this.ui.error?.("not_open", `append for request ${m.request} from ${origin} refused: not open from that origin`);
      return makeMessage("append-result", { request: m.request, status: "error" });
    }
    const { text, truncated } = capText(m.text);
    const issuer = { kind: "site", origin, request: m.request };
    if (typeof m.tool === "string" && m.tool) issuer.tool = m.tool.slice(0, 200);
    const auto = this.session.get("auto:" + origin);
    let ok = !!auto;
    if (!auto) {
      const r = await this.ui.confirmAppend({ origin, text, truncated, tool: issuer.tool || null, request: m.request });
      ok = !!(r && r.ok);
      if (r && r.ok && r.auto) this.session.set("auto:" + origin, true);
    }
    open.appended = true;
    if (!ok) return makeMessage("append-result", { request: m.request, status: "declined" });
    try {
      // HC-13: stored byte for byte (after the 4096-byte cap). HC-3: origin from event.origin.
      const card = await appendRow(await this.card(), { field: "answer", text: m.text, issuer, now: this.now() });
      await this.store.put(card);
      return makeMessage("append-result", { request: m.request, status: "stored" });
    } catch (e) {
      this.ui.error?.(e.code || "store_failed", e.message);
      return makeMessage("append-result", { request: m.request, status: "error" });
    }
  }
}

export function memorySession() {
  const m = new Map();
  return { get: k => m.get(k), set: (k, v) => m.set(k, v) };
}
