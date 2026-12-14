"""Run chaos scenarios end to end and score detection + copilot (M2 check, week 9 evaluation).

For each scenario: wait until no incident is open, inject it, wait for the incident, let evidence
accumulate, ask the copilot the scenario's question set (first --ask-runs runs only; later runs
just time detection), ask the first question again to time the semantic cache, clear, wait for
the incident to close. Writes evaluation/results/scenarios_<time>.json, one row per run.

    docker compose run --rm --no-deps -v ./evaluation:/eval api-gateway python /eval/run_scenarios.py
    ... python /eval/run_scenarios.py payment-outage --runs 5 --ask-runs 1
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone

import redis

EXPECTED = {  # scenario -> (origin service, words of which the answer must contain at least one)
    "payment-outage": ("payments", ["provider", "timed out", "timeout"]),
    "db-slowdown": ("orders", ["slow", "query", "database"]),
    "memory-leak": ("inventory", ["memory", "heap"]),
    "service-crash": ("orders", ["unreachable", "crash", "shutting down", "down"]),
    "faulty-release": ("inventory", ["nullpointerexception", "release", "2.5.0"]),
}
# Week 9 question set, written before testing: 2 symptom questions an engineer would ask for the
# scenario (without naming the cause) + 3 shared ones. Scored: right cause? citations real?
SHARED = [
    "Which service is the origin of the current incident, and what evidence points to it?",
    "When did the current problem start, and which services are affected?",
    "Write a short postmortem for the open incident: what happened, when, impact, probable origin, "
    "and supporting evidence.",
]
QUESTIONS = {
    "payment-outage": ["Why are checkouts failing right now?",
                       "Are customers able to pay? What is going wrong?"],
    "db-slowdown": ["Why are orders so slow right now?",
                    "Is there a database problem? What do the logs show?"],
    "memory-leak": ["Why is the inventory service unstable?",
                    "Why are product pages failing intermittently?"],
    "service-crash": ["Why can't customers place orders right now?",
                      "Is any service down? Which one and why?"],
    "faulty-release": ["Did a recent deployment break something?",
                       "Why are stock lookups throwing errors?"],
}
COPILOT = os.getenv("COPILOT_URL", "http://copilot:4000")
ES = os.getenv("ES_URL", "http://elasticsearch:9200")
r = redis.Redis(host=os.getenv("REDIS_HOST", "redis"), password=os.getenv("REDIS_PASSWORD") or None,
                decode_responses=True)


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def wait(cond, timeout, every=2):
    end = time.time() + timeout
    while time.time() < end:
        v = cond()
        if v:
            return v
        time.sleep(every)
    return None


def chaos(cmd):
    subprocess.run([sys.executable, "/app/chaos/chaos.py", cmd], check=True)


def ask(question):
    req = urllib.request.Request(f"{COPILOT}/api/chat", data=json.dumps({"question": question}).encode(),
                                 headers={"Content-Type": "application/json"})
    t0, sources, answer = time.time(), [], ""
    with urllib.request.urlopen(req, timeout=120) as resp:
        for raw in resp:
            line = raw.decode().rstrip("\n")
            if not line.startswith("data: "):
                continue
            data = line[6:]
            if data.startswith("[SOURCE]"):
                sources.append(json.loads(data[9:]))
            elif not data.startswith(("[SESSION_ID]", "[DONE]")):
                answer += json.loads(data)  # chunks are JSON strings (newlines survive)
    return answer, sources, time.time() - t0


def real_lines(doc_ids):
    """How many of the cited log-line IDs exist in logs-*."""
    if not doc_ids:
        return 0
    body = json.dumps({"query": {"ids": {"values": doc_ids}}}).encode()
    req = urllib.request.Request(f"{ES}/logs-*/_count", data=body, headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req))["count"]


def score(question, scenario):
    origin, words = EXPECTED[scenario]
    answer, sources, latency = ask(question)
    parts = re.split(r"\**SOURCES\s*:\s*\**", answer, flags=re.I)  # same rule as the UI's parseSources
    cited_part = parts[-1] if len(parts) > 1 else ""
    cited = [s for s in sources if s["name"] in cited_part]
    ids = [i for s in cited for i in re.findall(r'(?<![\w])_id:"([^"]+)"', urllib.parse.unquote(s["url"]))]
    in_es = real_lines(ids)
    low = answer.lower()
    cause = any(w in low for w in words)
    # auto pre-score; the report uses the manual review of these answers
    citations_ok = bool(ids) and in_es == len(ids)
    return dict(question=question, names_cause=cause, names_origin=origin in low, cited_chunks=len(cited),
                cited_log_lines=len(ids), cited_lines_in_es=in_es, citations_ok=citations_ok,
                passes=cause and citations_ok, latency_s=round(latency, 1), answer=answer)


def run(scenario, ask_questions):
    origin, _ = EXPECTED[scenario]
    wait(lambda: r.zcard("incidents:active") == 0, 600, 5)
    before = set(r.zrange("incidents:active", 0, -1))
    chaos(scenario)
    t_inject = time.time()
    iid = wait(lambda: next(iter(set(r.zrange("incidents:active", 0, -1)) - before), None), 240)
    delay = time.time() - t_inject if iid else None
    answers, cache_latency = [], None
    if ask_questions:
        time.sleep(45)  # let anomalies on downstream services and the indexer's next flush land
        answers = [score(q, scenario) for q in QUESTIONS[scenario] + SHARED]
        cache_latency = round(ask(QUESTIONS[scenario][0])[2], 2)  # same question again: semantic cache
    first_origin = r.hget(f"incident:{iid}", "origin") if iid else None
    chaos("clear")
    closed = wait(lambda: iid and r.hget(f"incident:{iid}", "status") == "closed", 600, 5)
    inc = r.hgetall(f"incident:{iid}") if iid else {}  # final state: every affected service has joined
    return dict(
        scenario=scenario, injected_at=datetime.fromtimestamp(t_inject, timezone.utc).isoformat(), incident=iid,
        detection_delay_s=round(delay, 1) if delay else None, incident_origin=inc.get("origin"),
        incident_services=json.loads(inc.get("services", "[]")), origin_ok=inc.get("origin") == origin,
        origin_when_opened=first_origin, answers=answers, cache_latency_s=cache_latency, closed=bool(closed))


PARAPHRASE = {  # same meaning, different words: should still hit the semantic cache
    "Why are checkouts failing right now?": "Why is checkout broken at the moment?",
    "Are customers able to pay? What is going wrong?": "Can customers pay right now, and what's wrong?",
    SHARED[0]: "Which service did the current incident originate in, and what's the evidence?",
    SHARED[1]: "When did the current problem begin and what services does it affect?",
    SHARED[2]: "Write a brief postmortem of the open incident: what happened, when, impact, likely origin, evidence.",
}


def speed(scenario="payment-outage", gap=60):
    """Copilot latency and cache hits during one live incident. Questions are spaced `gap` s apart so
    Groq's free-tier tokens-per-minute limit does not add retry waits; then each is asked again,
    verbatim and reworded. A hit returns the cached answer verbatim."""
    wait(lambda: r.zcard("incidents:active") == 0, 600, 5)
    chaos(scenario)
    wait(lambda: r.zcard("incidents:active") > 0, 240)
    time.sleep(45)
    rows = []
    for q in QUESTIONS[scenario] + SHARED:  # repeats right after the original: cache entries live 5 min
        first, _, t = ask(q)
        rows.append(dict(kind="fresh", question=q, latency_s=round(t, 2), cache_hit=False))
        for kind, text in (("repeat", q), ("paraphrase", PARAPHRASE[q])):
            answer, _, t = ask(text)
            # an empty answer is a failed call (e.g. Groq's daily token limit), never a hit
            rows.append(dict(kind=kind, question=text, latency_s=round(t, 2), answered=bool(answer),
                             cache_hit=bool(first) and answer == first))
        time.sleep(gap)
    chaos("clear")
    out = f"/eval/results/copilot_speed_{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}.json"
    json.dump(rows, open(out, "w"), indent=1)
    for x in rows:
        print(f"{x['kind']:<10} {x['latency_s']:6.2f}s hit={x['cache_hit']}  {x['question'][:60]}")
    print(f"-> {out}")


def main():
    if sys.argv[1:2] == ["speed"]:
        return speed()
    ap = argparse.ArgumentParser()
    ap.add_argument("scenarios", nargs="*", default=list(EXPECTED))
    ap.add_argument("--runs", type=int, default=1)
    ap.add_argument("--ask-runs", type=int, default=1, help="ask the question set on the first N runs")
    args = ap.parse_args()
    out = f"/eval/results/scenarios_{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}.json"
    results = []
    for n in range(args.runs):
        for s in args.scenarios:
            res = run(s, n < args.ask_runs)
            results.append(res)
            json.dump(results, open(out, "w"), indent=1)
            a = res["answers"]
            qa = (f" questions: {sum(x['passes'] for x in a)}/{len(a)} pass, "
                  f"{sum(x['latency_s'] for x in a) / len(a):.1f}s avg, cache {res['cache_latency_s']}s") if a else ""
            print(f"{now()} {s:<15} {res['incident']} delay={res['detection_delay_s']}s origin={res['incident_origin']}"
                  f"({'ok' if res['origin_ok'] else 'WRONG'}){qa} closed={res['closed']}", flush=True)
    print(f"-> {out}")


if __name__ == "__main__":
    main()
