// SHA-256 over UTF-8 via WebCrypto (browser and Node >= 19 expose globalThis.crypto.subtle).
import { canonicalize } from "./jcs.js";

const enc = new TextEncoder();

export function utf8Length(s) { return enc.encode(s).length; }

export async function sha256Hex(text) {
  const buf = await globalThis.crypto.subtle.digest("SHA-256", enc.encode(text));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
}

/** sha256 of the canonical JSON (RFC 8785) of a value. */
export function sha256Canonical(value) { return sha256Hex(canonicalize(value)); }
