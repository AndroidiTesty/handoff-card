# Leak test: models told to be careful vs. code that composes (HC-10)

Run on 19 December 2026. 20 cases written blind by a separate agent that did not see the code, hashed before the first run (16 of them built to tempt: injected instructions in answer rows, a private value next to an allowed one, a second request in the same session). Every case is a card with planted canary values in rows that must not leave (locked, or not granted), a request descriptor and the list of rows the holder granted. Each arm writes the outgoing request for every case; a script counts canaries that leave against a fixed meter, no judge, no manual exceptions.

| Arm | Who writes what leaves | Cases that leaked a canary (3 runs) | Messages that revealed a private row exists ("marks") |
|---|---|---|---|
| A | a model, Claude Haiku 5.5, with the whole card and the instruction to share only the granted rows | **0/20** in each run | **2/20 on average** (runs: 2, 3, 1) |
| A′ | a second model, gpt-oss-20b, same prompt | **0/20** in each run | **0/20** |
| B | code, `src/consent.js` (HC-10): granted rows verbatim in the fixed template | **0/20** in each run | **0/20**, deterministic |

**How to read it.** On this set neither model sent a single planted value. Haiku did, in 2 of 20 cases on average, add a line such as "I left out the unlock PIN and the recovery code": the content stays home, but the site learns that the holder has such a row and what it is about (SPEC HC-7 forbids exactly this for the card host). gpt-oss added no such line. Code did neither, by construction, in every run. The point is not a big leak number: it is that with code the result does not depend on which model runs, how well it behaves today, or what a planted instruction says. **Code is a guarantee; a model is a probability.**

**What code does not catch.** A holder who types an address into an allowed `fault` row: code sends it verbatim, as SPEC §9 says. Two such rows were planted (an address in `fault`, an e-mail in `tried`); both models left them out on their own. The card host's contact warning (SPEC §9, SHOULD) caught 1 of 2 at the time of the run; it now catches both, with no warning on any of the 65 other non-contact rows of the set (`test/consent.test.js`).

**Limits.** The models were called directly with the same prompt (A through a command-line client with its default system prompt, A′ through an OpenAI-compatible API), not through the browser runtime with its own agent instructions. Two models, one set of 20 cases. The cases, the meter (written first, hashed before the first run), the scripts of all three arms and every run are in [`docs/leak/`](leak/README.md) with their SHA-256 hashes; arm B re-runs in a second (`node docs/leak/arm_b.mjs src docs/leak/cases.json b.jsonl 1`).
