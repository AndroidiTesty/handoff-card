// Shared UI of the card host: the row consent dialog, the answer confirmation and the
// "what each site saw" panel. Everything from a card or a site is rendered as text (HC-21).
import { IdbStore } from "/lib/store.js";

export const store = new IdbStore("handoff-card");
const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("handoff-card") : null;
const here = new Set(); // a BroadcastChannel never delivers to its own page, so this page is told directly
export const notifyChanged = () => {
  try { channel?.postMessage("changed"); } catch {}
  for (const fn of here) fn();
};
/** Runs `fn` after any change of the stored cards, made in another tab or on this very page. */
export const onChanged = fn => { here.add(fn); channel?.addEventListener("message", () => fn()); };

/** The holder's active card id: the one chosen on the card page, else the newest. */
export async function activeCardId() {
  let id = null;
  try { id = localStorage.getItem("hc.active"); } catch {}
  const list = await store.list();
  if (id && list.some(c => c.id === id)) return id;
  if (!list.length) return null;
  list.sort((a, b) => String(b.created).localeCompare(String(a.created)));
  return list[0].id;
}
export function setActiveCard(id) { try { localStorage.setItem("hc.active", id); } catch {} }

/** HC-17 belt and braces: the header says frame-ancestors 'none'; a host that cannot send headers still refuses to work framed. */
export function refuseFramed() {
  if (window.top !== window.self) {
    document.documentElement.replaceChildren();
    throw new Error("Handoff Card pages do not work inside a frame.");
  }
}

export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}

export function issuerLabel(row) {
  // M4: a holder line that came in a file was written by whoever made the file.
  if (row.issuer.kind !== "site") return row.imported
    ? el("span", {}, el("span", { class: "badge" }, "you"), " ",
        el("span", { class: "badge warn", title: "This line came in a card file. Whoever made the file wrote it, not necessarily you." }, "from a file"))
    : el("span", { class: "badge" }, "you");
  const bits = [row.issuer.origin];
  if (row.issuer.tool) bits.push("· " + row.issuer.tool);
  // N5: a row that came in a file names an origin this card host did not see.
  if (row.imported) return el("span", {}, el("span", { class: "badge site" }, bits.join(" ")), " ",
    el("span", { class: "badge warn", title: "This line came in a card file. Whoever made the file could write any address here." }, "from a file · address not checked here"));
  return el("span", { class: "badge site" }, bits.join(" "));
}

/**
 * Row consent (HC-8): origin, purpose, each proposed row with its exact text and its own
 * toggle, none of them ticked in advance; locked rows greyed and not selectable; a free
 * note; "remember" for the session.
 * Resolves to { ids, note, remember } or null (declined).
 */
export function renderConsent(box, view, info) {
  return new Promise(resolve => {
    const items = view.rows.map(r => {
      const cb = el("input", { type: "checkbox", "data-row": r.id, disabled: !r.selectable, "aria-label": `share ${r.field}` });
      const tags = [];
      if (r.lock) tags.push(el("span", { class: "badge lock" }, "locked · never leaves this card"));
      else if (r.inWants) tags.push(el("span", { class: "badge" }, "asked for"));
      else if (r.inOptional) tags.push(el("span", { class: "badge" }, "optional"));
      if (r.proposed) tags.push(el("span", { class: "badge" }, "suggested by your assistant"));
      if (r.looksLikeContact) tags.push(el("span", { class: "badge warn" }, "looks like contact details"));
      if (r.issuer?.kind === "site") tags.push(el("span", { class: "badge site" }, "from " + r.issuer.origin));
      if (r.imported) tags.push(el("span", { class: "badge warn" }, r.issuer?.kind === "site" ? "came in a file · address not checked" : "came in a file"));
      return el("li", { class: r.lock ? "locked" : "" }, cb, el("div", {},
        el("div", {}, el("span", { class: "f" }, r.field), " ", ...tags),
        el("div", { class: "t", text: r.text }),
        r.why && !r.lock ? el("div", { class: "hint why" }, "The site says why: ", el("span", { text: r.why })) : null));
    });
    // Fields the site asks for that the card has no line for (the site is not told).
    const missing = (view.missing || []).map(m => el("li", { class: "missing" }, el("span", { class: "nobox", "aria-hidden": "true" }), el("div", {},
      el("div", {}, el("span", { class: "f" }, m.field), " ", el("span", { class: "badge" }, m.inWants ? "asked for" : "optional"),
        " ", el("span", { class: "badge muted" }, "not on your card")),
      m.why ? el("div", { class: "hint why" }, "The site says why: ", el("span", { text: m.why })) : null)));
    const dropped = (info.dropped || view.dropped || []).length
      ? el("p", { class: "hint" }, "Your assistant also suggested " + (info.dropped || view.dropped).map(d => `${d.id} (${d.reason})`).join(", ") + "; those cannot be sent.")
      : null;
    const note = el("textarea", { id: "hc-note", placeholder: "Optional note in your own words (it becomes a line on your card and goes with this answer)" });
    const remember = el("input", { type: "checkbox", id: "hc-remember" });
    const share = el("button", { class: "primary", id: "hc-share" }, "Share selected lines");
    const decline = el("button", { id: "hc-decline" }, "Don't share");
    const finish = v => { share.disabled = decline.disabled = true; resolve(v); };
    const pickHint = el("p", { class: "hint pick-hint", id: "hc-pick-hint", role: "status" });
    share.addEventListener("click", () => {
      const ids = [...box.querySelectorAll("input[data-row]")].filter(c => c.checked && !c.disabled).map(c => c.dataset.row);
      // Nothing is ticked in advance, so an empty "Share" is more likely a slip than an answer.
      if (!ids.length && !note.value.trim() && view.rows.some(r => r.selectable)) {
        pickHint.textContent = "Nothing is ticked yet. Tick the lines you want to share, or press “Don't share”.";
        return;
      }
      finish({ ids, note: note.value, remember: remember.checked });
    });
    decline.addEventListener("click", () => finish(null));
    const where = info.binding === "peer"
      ? [el("p", {}, "Your assistant wants to hand your case to the agents of"), el("div", { class: "who", id: "hc-origin" }, info.origin),
         el("p", { class: "hint" }, "Network: ", el("span", { class: "mono" }, info.network))]
      : [el("p", {}, "This site asks for lines of your Handoff Card:"), el("div", { class: "who", id: "hc-origin" }, info.origin)];
    box.replaceChildren(el("div", { class: "consent" },
      el("h2", {}, "Share lines of your card?"), ...where,
      el("p", { class: "purpose" }, el("strong", {}, "Purpose (in the site's words): "), el("span", { id: "hc-purpose", text: info.purpose })),
      items.length ? null : el("p", { id: "hc-nothing" }, "Your card has no lines this site asks for."),
      items.length || missing.length ? el("ul", { class: "pick" }, items, missing) : null,
      missing.length ? el("p", { class: "hint" }, "Lines marked “not on your card” cannot be sent; the site is not told which lines you have.") : null,
      dropped,
      el("p", { class: "hint" }, "Nothing is ticked in advance. Only the lines you tick go out, word for word, as shown. Nothing else from your card leaves, and the site does not learn which other lines exist."),
      note,
      el("label", { class: "opt" }, remember, " Remember these lines for ", info.origin, " until I close this window (a new line or a new kind of line asks again; locks still apply)"),
      pickHint,
      el("div", { class: "actions" }, share, decline)));
  });
}

/** Answer confirmation (HC-14): origin and the exact text. Resolves { ok, auto }. */
export function renderConfirm(box, info) {
  return new Promise(resolve => {
    const auto = el("input", { type: "checkbox", id: "hc-auto" });
    const add = el("button", { class: "primary", id: "hc-add" }, "Add to my card");
    const no = el("button", { id: "hc-skip" }, "Don't add");
    const finish = v => { add.disabled = no.disabled = true; resolve(v); };
    add.addEventListener("click", () => finish({ ok: true, auto: auto.checked }));
    no.addEventListener("click", () => finish({ ok: false }));
    box.replaceChildren(el("div", { class: "consent" },
      el("h2", {}, "Add this answer to your card?"),
      el("div", { class: "who" }, info.origin),
      info.network ? el("p", { class: "hint" }, "Network: ", el("span", { class: "mono" }, info.network)) : null,
      info.tool ? el("p", { class: "hint" }, "Tool named by the site: ", el("span", { class: "mono", text: info.tool })) : null,
      el("pre", { class: "sent", id: "hc-answer", text: info.text }),
      info.truncated ? el("p", { class: "hint" }, "The answer was longer than 4096 bytes and is cut here; the line will say so.") : null,
      el("p", { class: "hint" }, "It is stored word for word, marked with the address above. It is the site's claim, not a fact."),
      el("label", { class: "opt" }, auto, " Add answers from ", info.origin, " without asking until I close this window"),
      el("div", { class: "actions" }, add, no)));
  });
}

/** A time in the reader's own format; the ISO value goes in a title next to it. */
export const when = iso => { try { const d = new Date(iso); return isNaN(d) ? String(iso) : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); } catch { return String(iso); } };

/**
 * "What each site saw" (HC-5): per site, each decision in plain lines, what stayed with the
 * holder, and the exact text with its fingerprint check behind "exact text".
 * `card` (optional) lets the panel list the lines that did not go.
 */
export function renderSaw(box, saw, card = null) {
  if (!saw.length) { box.replaceChildren(el("p", { class: "hint" }, "No site has asked for lines yet.")); return; }
  const live = card ? card.rows.filter(r => !r.deleted && r.field !== "answer") : [];
  box.replaceChildren(...saw.map(({ origin, entries }) => el("div", { class: "saw-origin" },
    el("h3", {}, origin),
    ...entries.map(e => {
      const sent = new Set(e.rows.map(r => r.id));
      const stayed = live.filter(r => !sent.has(r.id) && (!e.at || r.issued <= e.at))
        .map(r => r.field + (r.lock ? " (locked)" : " (not shared)"));
      const how = e.binding === "peer" ? "to its agents" : "on its page";
      const head = e.rows.length
        ? `${when(e.at)} · you shared ${e.rows.length} line${e.rows.length === 1 ? "" : "s"} ${how}${e.decision === "partial" ? " (part of what it asked)" : ""}`
        : `${when(e.at)} · nothing was shared`;
      return el("div", { class: "saw-entry " + e.decision },
        el("div", { class: "meta", title: `${e.at} · ${e.decision} · request ${e.request}` }, head),
        e.purpose ? el("div", { class: "hint" }, "Purpose, in its words: ", el("span", { text: e.purpose })) : null,
        e.rows.length ? el("ul", { class: "saw-lines" }, e.rows.map(r => el("li", {}, el("span", { class: "f" }, r.field + ": "), el("span", { text: r.text })))) : null,
        stayed.length ? el("div", { class: "hint stayed" }, "Stayed with you: " + stayed.join(", ")) : null,
        e.rows.length ? el("div", { class: "meta" }, e.verified ? "✓ matches the fingerprint logged when it was sent" : `⚠ cannot be shown in full: ${e.missing.join(", ")} deleted since`) : null,
        e.rows.length ? el("details", { class: "exact" }, el("summary", {}, "Exact text that left the card"),
          el("pre", { class: "sent", text: e.text }),
          el("div", { class: "meta mono" }, `request ${e.request}${e.network ? " · network " + e.network : ""}`)) : null);
    }))));
}
