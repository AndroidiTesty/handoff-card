// Handoff Card 0.1 data model: validation, rows, fingerprints, chain.
// SPEC sections 3 and 8 (HC-1, HC-2, HC-19). Pure functions; no DOM.
import { sha256Hex, sha256Canonical, utf8Length } from "./hash.js";

export const HC_VERSION = "0.1";
export const SUPPORTED_MAJOR = 0;
export const MEDIA_TYPE = "application/vnd.handoff-card+json";
export const TEXT_MAX_BYTES = 4096;
export const VOCAB = ["device", "item", "fault", "tried", "goal", "place", "time", "contact", "note", "answer"];
export const LOCK_BY_DEFAULT = ["contact", "place"];
const RFC3339_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;
const HEX64 = /^[0-9a-f]{64}$/;

export class HandoffError extends Error {
  constructor(code, message, details = []) { super(message); this.code = code; this.details = details; }
}

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const err = (path, code, message) => ({ path, code, message });

/** "0.1" -> {major:0, minor:1}; null when malformed. */
export function parseVersion(v) {
  const m = typeof v === "string" && /^(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(v);
  return m ? { major: Number(m[1]), minor: Number(m[2]) } : null;
}

/** HC-19: unknown major version or malformed version fails closed. */
export function checkVersion(v, path = "hc") {
  const p = parseVersion(v);
  if (!p) return [err(path, "bad_version", `"${path}" must be "MAJOR.MINOR"`)];
  if (p.major !== SUPPORTED_MAJOR) return [err(path, "unsupported_major", `major version ${p.major} is not supported`)];
  return [];
}

export function isTimestamp(s) { return typeof s === "string" && RFC3339_UTC.test(s) && !Number.isNaN(Date.parse(s)); }

export function isFieldTag(f) {
  if (typeof f !== "string" || f === "") return false;
  if (VOCAB.includes(f) || /^x-[A-Za-z0-9._-]+$/.test(f)) return true;
  // URL tags name a vocabulary, so only http(s) and urn: no javascript:, data: or file: (N8).
  try { const u = new URL(f); return ["http:", "https:", "urn:"].includes(u.protocol) && f === u.href; } catch { return false; }
}

/** A serialised web origin (scheme://host[:port]); opaque "null" is refused (HC-16). */
export function isOrigin(o) {
  if (typeof o !== "string" || o === "null") return false;
  try { return new URL(o).origin === o; } catch { return false; }
}

function validateIssuer(iss, path) {
  if (!isObj(iss)) return [err(path, "missing", "issuer must be an object")];
  if (iss.kind === "holder") return [];
  if (iss.kind === "site") {
    const out = [];
    if (!isOrigin(iss.origin)) out.push(err(path + ".origin", "bad_origin", "site issuer needs a non-opaque origin"));
    for (const k of ["network", "tool", "request"])
      if (iss[k] !== undefined && typeof iss[k] !== "string") out.push(err(`${path}.${k}`, "bad_type", `${k} must be a string`));
    return out;
  }
  return [err(path + ".kind", "bad_value", 'issuer.kind must be "holder" or "site"')];
}

/** HC-1 plus the shape rules of §3.1. Structural only; hashes are checked by verifyCard. */
export function validateRow(row, path = "row") {
  if (!isObj(row)) return [err(path, "bad_type", "row must be an object")];
  const out = [];
  for (const k of ["id", "field", "text", "issuer", "issued", "lock", "sha256"])
    if (!(k in row)) out.push(err(`${path}.${k}`, "missing", `row member "${k}" is required (HC-1)`));
  if ("id" in row && (typeof row.id !== "string" || row.id === "")) out.push(err(path + ".id", "bad_type", "id must be a non-empty string"));
  if ("field" in row && !isFieldTag(row.field)) out.push(err(path + ".field", "bad_field", "field must be a 0.1 tag, x- tag or absolute URL"));
  if ("text" in row) {
    if (typeof row.text !== "string") out.push(err(path + ".text", "bad_type", "text must be a string"));
    else if (utf8Length(row.text) > TEXT_MAX_BYTES) out.push(err(path + ".text", "too_long", "text exceeds 4096 UTF-8 bytes"));
  }
  if ("issuer" in row) out.push(...validateIssuer(row.issuer, path + ".issuer"));
  if ("issued" in row && !isTimestamp(row.issued)) out.push(err(path + ".issued", "bad_time", "issued must be RFC 3339 UTC"));
  if ("lock" in row && typeof row.lock !== "boolean") out.push(err(path + ".lock", "bad_type", "lock must be boolean"));
  if ("sha256" in row && !(typeof row.sha256 === "string" && HEX64.test(row.sha256)))
    out.push(err(path + ".sha256", "bad_hash", "sha256 must be 64 lowercase hex characters"));
  if (row.prev !== undefined && row.prev !== null && !(typeof row.prev === "string" && HEX64.test(row.prev)))
    out.push(err(path + ".prev", "bad_hash", "prev must be null or 64 lowercase hex characters"));
  for (const k of ["deleted", "truncated", "imported"])
    if (row[k] !== undefined && typeof row[k] !== "boolean") out.push(err(`${path}.${k}`, "bad_type", `${k} must be boolean`));
  if (row.deleted === true && row.text !== "") out.push(err(path + ".text", "bad_value", "a deleted row must have empty text"));
  return out;
}

export function validateLogEntry(e, path = "log") {
  if (!isObj(e)) return [err(path, "bad_type", "log entry must be an object")];
  const out = [];
  if (!isTimestamp(e.at)) out.push(err(path + ".at", "bad_time", "at must be RFC 3339 UTC"));
  if (typeof e.request !== "string" || !e.request) out.push(err(path + ".request", "missing", "request id required"));
  if (!isOrigin(e.origin)) out.push(err(path + ".origin", "bad_origin", "origin must be a non-opaque origin"));
  if (!["allow", "partial", "decline"].includes(e.decision)) out.push(err(path + ".decision", "bad_value", "decision is allow, partial or decline"));
  if (!Array.isArray(e.sent) || e.sent.some(x => typeof x !== "string")) out.push(err(path + ".sent", "bad_type", "sent must be a list of row ids"));
  if (e.sent_sha256 !== undefined && !(typeof e.sent_sha256 === "string" && HEX64.test(e.sent_sha256)))
    out.push(err(path + ".sent_sha256", "bad_hash", "sent_sha256 must be 64 lowercase hex"));
  return out;
}

/** Structural validation of a whole card (no hashing). */
export function validateCard(card) {
  if (!isObj(card)) return [err("", "bad_type", "card must be a JSON object")];
  const out = [...checkVersion(card.hc)];
  if (typeof card.id !== "string" || !card.id) out.push(err("id", "missing", "card id required"));
  if (card.title !== undefined && typeof card.title !== "string") out.push(err("title", "bad_type", "title must be a string"));
  if (!isTimestamp(card.created)) out.push(err("created", "bad_time", "created must be RFC 3339 UTC"));
  if (!Array.isArray(card.rows)) out.push(err("rows", "missing", "rows must be an array"));
  else {
    const seen = new Set();
    card.rows.forEach((r, i) => {
      out.push(...validateRow(r, `rows[${i}]`));
      if (isObj(r) && typeof r.id === "string") {
        if (seen.has(r.id)) out.push(err(`rows[${i}].id`, "duplicate_id", `row id "${r.id}" is not unique`));
        seen.add(r.id);
      }
    });
  }
  if (card.log !== undefined) {
    if (!Array.isArray(card.log)) out.push(err("log", "bad_type", "log must be an array"));
    else card.log.forEach((e, i) => out.push(...validateLogEntry(e, `log[${i}]`)));
  }
  return out;
}

/**
 * The part of a row that the `prev` chain covers. SPEC §3.1 says "canonical JSON of the
 * previous row", but members that 0.1 allows to change (text and deleted on deletion,
 * lock, field relabel) would then break the chain; see docs/spec_notes.md N1.
 * `text` stays bound through `sha256`.
 */
export const CHAIN_MEMBERS = ["id", "issuer", "issued", "sha256", "prev", "truncated"];
export function chainView(row) {
  const v = {};
  for (const k of CHAIN_MEMBERS) if (row[k] !== undefined) v[k] = row[k];
  if (v.prev === undefined) v.prev = null;
  return v;
}
export function rowLink(row) { return sha256Canonical(chainView(row)); }

/**
 * Full check: structure, every sha256 (HC-2), and the prev chain.
 * Returns {ok, errors, failingRows}. Never throws on bad input.
 */
export async function verifyCard(card) {
  const errors = validateCard(card);
  const failing = new Set();
  for (const e of errors) { const m = /^rows\[(\d+)\]/.exec(e.path); if (m) failing.add(Number(m[1])); }
  if (Array.isArray(card?.rows)) {
    let prevLink = null;
    for (let i = 0; i < card.rows.length; i++) {
      const r = card.rows[i];
      if (!isObj(r) || typeof r.text !== "string" || typeof r.sha256 !== "string") { prevLink = null; continue; }
      if (r.deleted !== true) {
        const h = await sha256Hex(r.text);
        if (h !== r.sha256) { errors.push(err(`rows[${i}].sha256`, "hash_mismatch", `sha256 of row "${r.id}" does not match its text`)); failing.add(i); }
      }
      const prev = r.prev === undefined ? null : r.prev;
      if (prev !== prevLink) { errors.push(err(`rows[${i}].prev`, "chain_broken", `prev of row "${r.id}" does not match the previous row`)); failing.add(i); }
      prevLink = await rowLink(r);
    }
  }
  const failingRows = [...failing].sort((a, b) => a - b).map(i => ({ index: i, id: card.rows[i]?.id ?? null }));
  return { ok: errors.length === 0, errors, failingRows };
}

/** Throws HandoffError("invalid_card") unless verifyCard passes (fail closed, HC-19). */
export async function requireValidCard(card) {
  const v = await verifyCard(card);
  if (!v.ok) throw new HandoffError("invalid_card", "card failed verification", v.errors);
  return card;
}

const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const clone = v => JSON.parse(JSON.stringify(v));

export function randomId(prefix = "", bytes = 16) {
  const b = globalThis.crypto.getRandomValues(new Uint8Array(bytes));
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return prefix + btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function createCard({ title = "", id = randomId("c_", 9), now = nowIso() } = {}) {
  return { hc: HC_VERSION, id, title, created: now, rows: [], log: [] };
}

/** Cut text to at most `max` UTF-8 bytes without splitting a code point. */
export function capText(text, max = TEXT_MAX_BYTES) {
  if (utf8Length(text) <= max) return { text, truncated: false };
  let out = "", n = 0;
  for (const ch of text) {
    const l = utf8Length(ch);
    if (n + l > max) break;
    out += ch; n += l;
  }
  return { text: out, truncated: true };
}

/**
 * Append a row (rows are append-only, HC-2). Returns a new card; input is not changed.
 * Holder text over 4096 bytes is refused; site answers are capped and marked truncated (HC-13).
 */
export async function appendRow(card, { field, text, issuer = { kind: "holder" }, lock, id, now = nowIso(), extra = {} }) {
  await requireValidCard(card);
  if (typeof text !== "string") throw new HandoffError("bad_row", "text must be a string");
  let truncated = false;
  if (utf8Length(text) > TEXT_MAX_BYTES) {
    if (issuer.kind !== "site") throw new HandoffError("too_long", "text exceeds 4096 UTF-8 bytes");
    ({ text, truncated } = capText(text));
  }
  const next = clone(card);
  const used = new Set(next.rows.map(r => r.id));
  let rid = id;
  if (!rid) { let n = next.rows.length + 1; while (used.has("r" + n)) n++; rid = "r" + n; }
  if (used.has(rid)) throw new HandoffError("duplicate_id", `row id "${rid}" exists`);
  const last = next.rows[next.rows.length - 1];
  const row = {
    ...extra, id: rid, field, text, issuer: clone(issuer), issued: now,
    lock: lock ?? (issuer.kind === "holder" && LOCK_BY_DEFAULT.includes(field)),
    sha256: await sha256Hex(text), prev: last ? await rowLink(last) : null,
  };
  if (truncated) row.truncated = true;
  const errs = validateRow(row);
  if (errs.length) throw new HandoffError("bad_row", "row is not valid", errs);
  next.rows.push(row);
  return next;
}

/** Deletion keeps the fingerprint: text emptied, deleted:true (HC-2). */
export async function deleteRow(card, rowId) {
  await requireValidCard(card);
  const next = clone(card);
  const r = next.rows.find(x => x.id === rowId);
  if (!r) throw new HandoffError("unknown_row", `no row "${rowId}"`);
  r.text = ""; r.deleted = true;
  return next;
}

/** Card-host UI only (HC-4); never call from a bridge or model handler. */
export async function setLock(card, rowId, lock) {
  await requireValidCard(card);
  const next = clone(card);
  const r = next.rows.find(x => x.id === rowId);
  if (!r) throw new HandoffError("unknown_row", `no row "${rowId}"`);
  r.lock = !!lock;
  return next;
}

export async function appendLog(card, entry) {
  await requireValidCard(card);
  const errs = validateLogEntry(entry);
  if (errs.length) throw new HandoffError("bad_log", "log entry is not valid", errs);
  const next = clone(card);
  (next.log ||= []).push(clone(entry));
  return next;
}

/** HC-19 "destination without a grant": throws unless a grant matches request + origin (+ network). */
export function requireGrant(grants, { request, origin, network }) {
  const g = (grants || []).find(x => x.request === request && x.origin === origin && (x.network ?? null) === (network ?? null));
  if (!g) throw new HandoffError("no_grant", `no grant for ${origin} request ${request}`);
  return g;
}
