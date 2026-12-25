// Quickfix Repair (demo): turns the lines it received into a fixed-table estimate and
// offers to write it back to the holder's card. No model; text from the card is shown as text.
(function () {
  var got = null;
  function estimate(rows) {
    var by = {};
    rows.forEach(function (r) { (by[r.field] = by[r.field] || []).push(r.text); });
    var fault = (by.fault || []).join(" ").toLowerCase();
    var device = (by.device || ["your phone"])[0];
    var job = /touch|screen|display|digiti/.test(fault) ? ["Screen and digitizer replacement", 89, "45 minutes"]
            : /battery|charg/.test(fault) ? ["Battery replacement", 49, "30 minutes"]
            : ["Diagnosis", 19, "20 minutes"];
    var tried = by.tried ? " You already tried: " + by.tried.join("; ").replace(/[.\s]+$/, "") + ", so we skip those checks." : "";
    return "Quickfix Repair estimate for " + device + ": " + job[0] + ", labour " + job[1] + " USD" +
      ", about " + job[2] + ". Next free slot: Monday 10:00." + tried + " Parts are quoted separately.";
  }
  document.addEventListener("handoffcard:rows", function (ev) {
    got = ev.detail;
    var box = document.getElementById("result");
    box.hidden = false;
    var ul = document.getElementById("got");
    ul.replaceChildren();
    if (got.status !== "ok") {
      var li = document.createElement("li"); li.textContent = "Nothing was shared. Describe the problem in the form below instead."; ul.append(li);
      document.getElementById("answer").textContent = ""; document.getElementById("save").disabled = true; return;
    }
    got.rows.forEach(function (r) { var li = document.createElement("li"); li.textContent = r.field + ": " + r.text; ul.append(li); });
    document.getElementById("answer").textContent = estimate(got.rows);
    document.getElementById("save").disabled = false;
  });
  document.getElementById("save").addEventListener("click", function () {
    if (!got || !window.HandoffCard) return;
    var s = document.getElementById("saved");
    s.textContent = "Waiting for your confirmation in the card window…";
    window.HandoffCard.append({ request: got.request, text: document.getElementById("answer").textContent, tool: "labour_estimate" })
      .then(function (status) { s.textContent = { stored: "Saved to your card.", declined: "Not saved.", error: "Your card refused it.", unknown: "Unknown: the card window closed. Not retried." }[status] || status; });
  });
})();
