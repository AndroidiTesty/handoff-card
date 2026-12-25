// Card page of the card host: rows, locks (only here, HC-4), add, delete, export/import
// (HC-20), "what each site saw" (HC-5) and, since v1.4, the case assistant next to the card.
// A browser with no card gets the demo case once (never over a card that is there).
import { appendRow, deleteRow, setLock, createCard, LOCK_BY_DEFAULT } from "/lib/card.js";
import { exportCard, importCard } from "/lib/exchange.js";
import { whatEachSiteSaw, looksLikeContact } from "/lib/consent.js";
import { demoCard } from "/lib/demo.js";
import { store, activeCardId, setActiveCard, notifyChanged, onChanged, el, issuerLabel, renderSaw, refuseFramed, when } from "/ui.js";
import { startAssistant } from "/assistant-boot.js";

refuseFramed();
const $ = s => document.querySelector(s);
const errors = $("#errors");
const showError = msg => { errors.textContent = msg; };
$("#host-origin").textContent = location.origin;

let card = null;
let assistant = null;

// The demo case is loaded by itself only the first time this browser opens the card page with
// no card at all; after "Delete this card" the page stays empty until the holder chooses.
const DEMO_FLAG = "hc.demo-offered";
const demoOffered = () => { try { return localStorage.getItem(DEMO_FLAG) === "1"; } catch { return true; } };
const markDemoOffered = () => { try { localStorage.setItem(DEMO_FLAG, "1"); } catch {} };

// One load at a time: the first visit's demo case must not race a second load (focus, change).
let loading = Promise.resolve();
function load() { loading = loading.then(loadOnce, loadOnce); return loading; }

async function loadOnce() {
  let id = await activeCardId();
  if (!id && !demoOffered()) {
    markDemoOffered();
    if (!(await store.list()).length) { const demo = await demoCard(); await store.put(demo); setActiveCard(demo.id); notifyChanged(); id = demo.id; }
  }
  if (id) markDemoOffered();
  card = id ? await store.get(id) : null;
  assistant?.setCard(card ? card.id : null);
  render();
}

async function save(next) {
  await store.put(next); // verifies first; a failing card is never written (HC-19)
  card = next; setActiveCard(next.id); notifyChanged(); render();
}

async function act(fn) {
  showError("");
  try { await fn(); } catch (e) { showError(`${e.code || "error"}: ${e.message}`); }
}

function render() {
  $("#empty").hidden = !!card;
  $("#rows").hidden = $("#add-form").hidden = !card;
  $("#card-title").textContent = card ? card.title || card.id : "";
  if (!card) { $("#saw").replaceChildren(); return; }
  $("#rows tbody").replaceChildren(...card.rows.map(r => {
    const lock = el("span", {}, r.lock ? el("span", { class: "badge lock" }, "🔒 locked") : null, " ",
      el("button", { class: "small", "data-lock": r.id, disabled: !!r.deleted,
        title: r.lock ? "Unlock: this line could then be offered to sites, still only when you tick it" : "Lock: this line will never leave the card",
        onclick: () => act(() => setLock(card, r.id, !r.lock).then(save)) }, r.lock ? "Unlock" : "Lock"));
    const del = el("button", { class: "small", "data-del": r.id, disabled: !!r.deleted,
      onclick: () => act(async () => { if (confirm(`Delete line ${r.id}? Its text is removed; its fingerprint stays.`)) await save(await deleteRow(card, r.id)); }) }, "delete");
    return el("tr", { class: [r.lock ? "locked" : "", r.deleted ? "deleted" : ""].join(" "), "data-row": r.id },
      el("td", { class: "mono id" }, r.id),
      el("td", { class: "mono field" }, r.field),
      el("td", { class: "text", text: r.deleted ? "(deleted)" : r.text + (r.truncated ? " [cut at 4096 bytes]" : "") }),
      el("td", { class: "from" }, issuerLabel(r), el("div", { class: "hint when", title: r.issued }, when(r.issued))),
      el("td", { class: "lockc" }, lock), el("td", { class: "delc" }, del));
  }));
  const shown = card;
  whatEachSiteSaw(shown).then(saw => { if (card === shown) renderSaw($("#saw"), saw, shown); }); // an older card never overwrites a newer one
}

$("#load-demo").addEventListener("click", () => act(async () => save(await demoCard())));
$("#new-card").addEventListener("click", () => act(async () => { await save(createCard({ title: "My case" })); $("#add-text").focus(); }));

$("#add-text").addEventListener("input", e => { $("#add-warn").hidden = !looksLikeContact(e.target.value) || LOCK_BY_DEFAULT.includes($("#add-field").value); });
$("#add-form").addEventListener("submit", e => {
  e.preventDefault();
  const text = $("#add-text").value.trim();
  if (!text) return;
  act(async () => { await save(await appendRow(card, { field: $("#add-field").value, text })); $("#add-text").value = ""; $("#add-warn").hidden = true; });
});

$("#export").addEventListener("click", () => act(async () => {
  if (!card) return;
  const { text, filename, mediaType } = await exportCard(card);
  const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: mediaType })), download: filename });
  document.body.append(a); a.click(); a.remove();
}));

$("#import").addEventListener("change", e => act(async () => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  const r = await importCard(await f.text());
  if (!r.ok) {
    // HC-20 / HC-19: show every failing row; a card with a failing row is not imported.
    const rows = r.failingRows.map(x => x.id || `#${x.index}`).join(", ");
    throw Object.assign(new Error(`not imported. ${rows ? "Failing lines: " + rows + ". " : ""}${r.errors.map(x => x.message).join("; ")}`), { code: "import_refused" });
  }
  await save(r.card);
}));

$("#reset").addEventListener("click", () => act(async () => {
  if (card && confirm("Delete this card from this browser? Export it first if you want to keep it.")) {
    await store.remove(card.id); card = null; notifyChanged(); await load();
  }
}));

onChanged(load);
window.addEventListener("focus", load);
load().catch(e => showError(e.message)).then(bootAssistant);

async function bootAssistant() {
  try {
    assistant = await startAssistant({
      cardId: card ? card.id : null,
      statusText: engine => engine.mockLLM
        ? "Try: “Ask the repair advice desk whether my phone is worth repairing.”"
        : "Assistant ready on your model. Try: “Ask the repair advice desk whether my phone is worth repairing.”",
    });
    assistant.setCard(card ? card.id : null);
    // The key field shows without a click, on a phone too (it sits in the runtime's settings).
    document.querySelector("#agent-app details.ns-settings")?.setAttribute("open", "");
    // One sentence about the model, not three (#4341): without a key the note says the demo works;
    // with the visitor's key the note goes and the badge says a live model runs.
    if (!assistant.engine.mockLLM) { document.querySelector("#key-note").hidden = true; document.querySelector("#mode").hidden = false; }
  } catch (e) {
    showError(`${e.code || "error"}: ${e.message}`);
    document.querySelector("#assistant-status").textContent = "The assistant could not load. Your card still works.";
    console.error(e);
  }
}
