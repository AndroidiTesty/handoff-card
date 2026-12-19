// Bridge window of the embed binding (SPEC §7.2). Opened by handoff.js inside the holder's
// click, at /hc/0.1/bridge.html?site=<requesting origin>. The ?site= value is used only as
// the postMessage target and the expected event.origin; provenance is event.origin (HC-3).
import { BridgeCore } from "/lib/host.js";
import { makeMessage } from "/lib/messages.js";
import { isOrigin } from "/lib/card.js";
import { store, activeCardId, setActiveCard, notifyChanged, el, renderConsent, renderConfirm, refuseFramed } from "/ui.js";
import { demoCard } from "/lib/demo.js";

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
  const makeCore = cardId => new BridgeCore({
    store, cardId, site, session,
    ui: {
      consent: async (view, info) => { const r = await renderConsent(box, view, info); say(r ? "Sending the lines you chose…" : "Nothing was shared."); return r; },
      confirmAppend: async info => renderConfirm(box, info),
      error: showError,
    },
  });
  const cardId = await activeCardId();
  let core = cardId ? makeCore(cardId) : null;
  let held = null; // a request that arrived before there was a card (Z3)

  const deliver = (ev, reply) => {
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
  };
  const answer = async ev => {
    let reply;
    try { reply = await core.handle(ev); }
    catch (e) { showError(e.code || "error", e.message); reply = null; }
    deliver(ev, reply);
  };
  // No card yet: the same shape as a decline goes to the site (HC-7) only if the holder
  // says no; otherwise the holder makes a card here and sees the site's request again.
  const none = ev => { try { return makeMessage("response", { request: ev.data.request, status: "none", rows: [] }); } catch { return null; } };
  const showEmpty = () => {
    const useCard = async c => {
      await store.put(c); setActiveCard(c.id); notifyChanged();
      core = makeCore(c.id);
      const ev = held; held = null;
      if (ev) await answer(ev);
    };
    const own = el("button", { id: "hc-own-card", onclick: () => {
      window.open("/", "_blank", "noopener");
      box.replaceChildren(el("div", { class: "consent", id: "hc-empty" },
        el("h2", {}, "Write your lines in the card tab"),
        el("p", {}, "When your lines are on the card, come back here. ", site, " is still waiting; nothing has been sent."),
        el("div", { class: "actions" },
          el("button", { class: "primary", id: "hc-again", onclick: async () => {
            const id = await activeCardId();
            if (!id) { showError("no_card", "There is still no card in this browser."); return; }
            core = makeCore(id); const ev = held; held = null; if (ev) await answer(ev);
          } }, "Show the request again"),
          el("button", { id: "hc-decline", onclick: () => { const ev = held; held = null; if (ev) deliver(ev, none(ev)); } }, "Don't share"))));
    } }, "Start my own card");
    box.replaceChildren(el("div", { class: "consent", id: "hc-empty" },
      el("h2", {}, "No Handoff Card in this browser yet"),
      el("p", {}, el("span", { class: "who" }, site), " asks for lines of a case card. Nothing has been sent, and the site has not learned that there is no card."),
      el("div", { class: "actions" },
        el("button", { class: "primary", id: "hc-load-demo", onclick: async () => useCard(await demoCard()) }, "Load the demo case"),
        own,
        el("button", { id: "hc-decline", onclick: () => { const ev = held; held = null; if (ev) deliver(ev, none(ev)); } }, "Don't share")),
      el("p", { class: "hint" }, "After you choose, this window shows the site's request with your lines, and you decide what goes.")));
  };

  window.addEventListener("message", async ev => {
    if (ev.origin !== site) return; // HC-16: ignore everything else, silently
    state.handled.push(ev.data && ev.data.type);
    if (core) { await answer(ev); return; }
    if (ev.data && ev.data.type === "request" && typeof ev.data.request === "string") {
      if (held) { deliver(ev, none(ev)); return; } // one waiting request at a time
      held = ev; showEmpty();
    }
  });
  window.opener.postMessage(makeMessage("ready"), site);
  say(cardId ? `Waiting for ${site}…` : "There is no card in this browser yet.");
}

start().catch(e => showError(e.code || "error", e.message));
