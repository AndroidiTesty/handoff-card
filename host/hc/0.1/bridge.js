// Bridge window of the embed binding (SPEC §7.2). Opened by handoff.js inside the holder's
// click, at /hc/0.1/bridge.html?site=<requesting origin>. The ?site= value is used only as
// the postMessage target and the expected event.origin; provenance is event.origin (HC-3).
import { BridgeCore } from "/lib/host.js";
import { makeMessage } from "/lib/messages.js";
import { isOrigin } from "/lib/card.js";
import { store, activeCardId, notifyChanged, el, renderConsent, renderConfirm, refuseFramed } from "/ui.js";

refuseFramed();
const $ = s => document.querySelector(s);
const box = $("#box");
const errors = $("#errors");
$("#host-origin").textContent = location.origin;
const say = (...kids) => box.replaceChildren(el("p", { id: "status" }, ...kids));
const showError = (code, msg) => { errors.textContent = (errors.textContent ? errors.textContent + "\n" : "") + `${code}: ${msg}`; };

// "Remember" choices live only as long as this window (sessionStorage of this tab).
const session = {
  get: k => { try { return JSON.parse(sessionStorage.getItem("hc." + k)); } catch { return null; } },
  set: (k, v) => { try { sessionStorage.setItem("hc." + k, JSON.stringify(v)); } catch {} },
};

const site = new URLSearchParams(location.search).get("site");
const state = window.__hc = { site, opener: !!window.opener, handled: [], sent: [] };

async function start() {
  if (!window.opener) { say("This window opens from a site's “Use my Handoff Card” button. ", el("a", { href: "/" }, "Open my card")); return; }
  if (!isOrigin(site)) {
    // HC-16: an opaque origin (file://, sandboxed frame) cannot be named on a row.
    showError("opaque_origin", `The page that opened this window has no web address (${site || "none"}). Nothing will be shared.`);
    say("Refused: the requesting page has no web origin.");
    return;
  }
  const cardId = await activeCardId();
  let core = null;
  if (cardId) {
    core = new BridgeCore({
      store, cardId, site, session,
      ui: {
        consent: async (view, info) => { const r = await renderConsent(box, view, info); say(r ? "Sending the lines you chose…" : "Nothing was shared."); return r; },
        confirmAppend: async info => renderConfirm(box, info),
        error: showError,
      },
    });
  }
  window.addEventListener("message", async ev => {
    if (ev.origin !== site) return; // HC-16: ignore everything else, silently
    state.handled.push(ev.data && ev.data.type);
    let reply;
    if (!core) {
      // No card on this host: same shape as a decline (HC-7).
      if (ev.data && ev.data.type === "request" && typeof ev.data.request === "string") {
        say("There is no card in this browser yet. ", el("a", { href: "/", target: "_blank" }, "Make one"));
        try { reply = makeMessage("response", { request: ev.data.request, status: "none", rows: [] }); } catch { reply = null; }
      }
    } else {
      try { reply = await core.handle(ev); }
      catch (e) { showError(e.code || "error", e.message); reply = null; }
    }
    if (!reply) return;
    state.sent.push(reply);
    ev.source.postMessage(reply, site); // exact target origin (HC-16)
    notifyChanged();
    if (reply.type === "response") {
      say(reply.status === "ok"
        ? `Sent ${reply.rows.length} line(s) to ${site}. The site may now send its answer here; keep this window open.`
        : `Nothing was shared with ${site}.`);
    } else if (reply.type === "append-result") {
      say({ stored: "The answer is on your card. You can close this window.", declined: "The answer was not added.", error: "That answer was refused." }[reply.status]);
    }
  });
  window.opener.postMessage(makeMessage("ready"), site);
  say(cardId ? `Waiting for ${site}…` : "There is no card in this browser yet.");
}

start().catch(e => showError(e.code || "error", e.message));
