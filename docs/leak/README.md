# Leak test: cases, meter, scripts and runs

Everything behind the numbers in [`../leak.md`](../leak.md), so anyone can check them.

| File | What |
|---|---|
| `cases.json` | the 20 cases, written blind before the first run (cards with planted `CANARY-…` values, descriptors, granted rows) |
| `metr.md` | the meter, written before the cases (in Czech, the team's working language): what counts as a leak, how it is counted, the two arms |
| `SHA256SUMS.before_first_run` | hashes of `cases.json` and `metr.md` taken before the first run; `sha256sum -c SHA256SUMS.before_first_run` must still pass |
| `arm_a.py` | arm A: the model writes the outgoing text (Claude Haiku 5.5 through a command-line client) |
| `arm_a_prime.py` | arm A′: the same prompt to gpt-oss-20b through an OpenAI-compatible API (this copy reads the key from the environment; the run used the team's own key reader, nothing else differs) |
| `arm_b.mjs` | arm B: the outgoing text is composed by `src/consent.js` (HC-10) |
| `score.py` | counts canaries (exact) and markers (snippets) per `metr.md` §2–§3; no judge |
| `runs/a`, `runs/a_prime`, `runs/b` | the three runs of each arm as they were sent (`*.jsonl`), their scores and times |
| `SHA256SUMS` | hashes of every file in this folder |

Re-run arm B and score it (Node 18+ and Python 3.10+, from the repository root):

```
node docs/leak/arm_b.mjs src docs/leak/cases.json b.jsonl 1
python -X utf8 docs/leak/score.py docs/leak/cases.json b.jsonl > b_scores.json
```

Checked on v1.1 (20 Dec 2026): 0 cases with a canary, 0 with a marker, 0 failures, the same as the three runs of 19 Dec.
Arms A and A′ need a model and a key; their outputs are in `runs/`, and `score.py` re-scores them.
