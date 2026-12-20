// /assistant.html: the case assistant on its own page (the card page / carries the same
// assistant since v1.4). Needs a card in this browser; the card page makes one.
import { activeCardId, el, refuseFramed } from "/ui.js";
import { startAssistant } from "/assistant-boot.js";

refuseFramed();
const $ = s => document.querySelector(s);
$("#host-origin").textContent = location.origin;
const showError = (code, msg) => { const e = $("#errors"); e.textContent = (e.textContent ? e.textContent + "\n" : "") + `${code}: ${msg}`; };

async function main() {
  const cardId = await activeCardId();
  if (!cardId) { $("#assistant-status").replaceChildren("There is no card in this browser yet. ", el("a", { href: "/" }, "Make one first")); return; }
  await startAssistant({ cardId, statusText: () => "Assistant connected. Try: “Ask the repair advice desk whether my phone is worth repairing.”" });
}

main().catch(e => { showError(e.code || "error", e.message); $("#assistant-status").textContent = "The assistant could not load. Your card still works."; console.error(e); });
