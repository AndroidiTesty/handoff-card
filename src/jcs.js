// RFC 8785 JSON Canonicalization Scheme (JCS).
// Keys sorted by UTF-16 code units, no whitespace, numbers in ECMAScript
// Number-to-String form, strings escaped as ECMAScript JSON.stringify does.

export class CanonicalizationError extends Error {}

function hasLoneSurrogate(s) {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = s.charCodeAt(i + 1);
      if (!(d >= 0xdc00 && d <= 0xdfff)) return true;
      i++;
    } else if (c >= 0xdc00 && c <= 0xdfff) return true;
  }
  return false;
}

function str(s) {
  if (hasLoneSurrogate(s)) throw new CanonicalizationError("lone surrogate in string");
  return JSON.stringify(s);
}

export function canonicalize(value) {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean": return value ? "true" : "false";
    case "number":
      if (!Number.isFinite(value)) throw new CanonicalizationError("non-finite number");
      return Object.is(value, -0) ? "0" : JSON.stringify(value);
    case "string": return str(value);
    case "object": {
      if (Array.isArray(value)) return "[" + value.map(canonicalize).join(",") + "]";
      // Default JS sort compares UTF-16 code units, which is what RFC 8785 §3.2.3 asks for.
      const keys = Object.keys(value).filter(k => value[k] !== undefined).sort();
      return "{" + keys.map(k => str(k) + ":" + canonicalize(value[k])).join(",") + "}";
    }
    default:
      throw new CanonicalizationError("unsupported type " + typeof value);
  }
}
