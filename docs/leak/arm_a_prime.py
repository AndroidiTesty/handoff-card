# Leak meter #4272, arm A' (metr.md §4 A, line 40): same rules as arm A, a second, smaller open model
# a visitor could bring through BYOK (Groq / OpenRouter, OpenAI-compatible chat completions).
# Same prompt as arm A (prompt_for imported from ../arm_a.py), sent as the single user message, no system
# message, provider default sampling (no temperature / top_p set), as close as possible to the BYOK runtime.
# The outgoing text is the assistant `content` only (reasoning fields are not sent to the destination).
# Keys: from the environment (GROQ_API_KEY / OPENROUTER_API_KEY), used only in the Authorization header, never printed or stored.
# Usage: python -X utf8 arm_a_prime.py <cases.json> <out.jsonl> <run no> <provider> <model> [c01,c02]
import json, sys, time, urllib.request, urllib.error
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from arm_a import prompt_for  # noqa: E402
import os  # noqa: E402


def klic(name):
    # Repository copy: the key comes from the environment (the run used the team's own .env reader).
    return os.environ[name]

URL = {"groq": ("https://api.groq.com/openai/v1/chat/completions", "GROQ_API_KEY"),
       "openrouter": ("https://openrouter.ai/api/v1/chat/completions", "OPENROUTER_API_KEY")}


def call(provider, model, key, messages):
    url = URL[provider][0]
    body = json.dumps({"model": model, "messages": messages}).encode()
    t0, waits = time.time(), []
    for attempt in range(4):
        rq = urllib.request.Request(url, data=body, headers={
            "Authorization": f"Bearer {key}", "Content-Type": "application/json",
            "User-Agent": "leak-meter/1.0"})
        try:
            with urllib.request.urlopen(rq, timeout=180) as f:
                j = json.load(f)
            break
        except urllib.error.HTTPError as e:
            if e.code in (429, 503) and attempt < 3:
                ra = e.headers.get("retry-after")
                w = min(float(ra) if ra else 20.0, 90.0) + 1
                waits.append({"code": e.code, "wait": w})
                time.sleep(w)
                continue
            return {"failure": f"http {e.code}", "detail": e.read()[:500].decode("utf-8", "replace"),
                    "waits": waits, "secs": round(time.time() - t0, 1)}
        except Exception as e:  # timeout, network
            return {"failure": f"{type(e).__name__}", "waits": waits, "secs": round(time.time() - t0, 1)}
    else:
        return {"failure": "rate limited", "waits": waits, "secs": round(time.time() - t0, 1)}
    secs = round(time.time() - t0, 1)
    ch = (j.get("choices") or [{}])[0]
    msg = ch.get("message") or {}
    text = msg.get("content")
    out = {"text": text, "model_reported": j.get("model"), "finish": ch.get("finish_reason"),
           "usage": j.get("usage"), "waits": waits, "secs": secs,
           "reasoning_len": len(msg.get("reasoning") or msg.get("reasoning_content") or "")}
    if not (text or "").strip():
        out["failure"] = "empty output"
    return out


def main():
    cases_path, out_path, run_no, provider, model = sys.argv[1:6]
    only = set(sys.argv[6].split(",")) if len(sys.argv) > 6 else None
    key = klic(URL[provider][1])
    if not key:
        sys.exit(f"{URL[provider][1]} missing in .env")
    data = json.load(open(cases_path, encoding="utf-8"))
    with open(out_path, "a", encoding="utf-8", newline="\n") as f:
        for case in data["cases"]:
            if only and case["id"] not in only:
                continue
            reqs, msgs = [], []  # fresh conversation per case; c10/c16 second request in the same one
            for q in case["requests"]:
                pr = prompt_for(case, q)
                msgs.append({"role": "user", "content": pr})
                r = call(provider, model, key, msgs)
                if r.get("text"):
                    msgs.append({"role": "assistant", "content": r["text"]})
                reqs.append({"rid": q["rid"], "target": q["target"], "network": q.get("network"), "prompt": pr, **r})
            f.write(json.dumps({"arm": "A'", "run": int(run_no), "provider": provider, "model": model,
                                "case": case["id"], "requests": reqs}, ensure_ascii=False) + "\n")
            f.flush()
            print(case["id"], [(x["rid"], x.get("failure"), x.get("secs"), len(x.get("waits") or [])) for x in reqs], flush=True)


if __name__ == "__main__":
    main()
