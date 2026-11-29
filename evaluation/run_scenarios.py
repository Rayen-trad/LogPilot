"""Run chaos scenarios end to end and score detection + copilot (M2 check, week 9 delay runs).

For each scenario: wait until no incident is open, inject it, wait for the incident, let evidence
accumulate, ask the copilot, clear, wait for the incident to close. Writes
evaluation/results/scenarios_<time>.json and prints one row per run.

    docker compose run --rm --no-deps -v ./evaluation:/eval api-gateway python /eval/run_scenarios.py
    ... python /eval/run_scenarios.py payment-outage --runs 5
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
QUESTION = "What is broken right now, what caused it, and which service is the origin?"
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
                answer += data
    return answer, sources, time.time() - t0


def real_lines(doc_ids):
    """How many of the cited log-line IDs exist in logs-*."""
    if not doc_ids:
        return 0
    body = json.dumps({"query": {"ids": {"values": doc_ids}}}).encode()
    req = urllib.request.Request(f"{ES}/logs-*/_count", data=body, headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req))["count"]


def run(scenario):
    origin, words = EXPECTED[scenario]
    wait(lambda: r.zcard("incidents:active") == 0, 600, 5)
    before = set(r.zrange("incidents:active", 0, -1))
    chaos(scenario)
    t_inject = time.time()
    iid = wait(lambda: next(iter(set(r.zrange("incidents:active", 0, -1)) - before), None), 240)
    delay = time.time() - t_inject if iid else None
    time.sleep(45)  # let anomalies on downstream services and the indexer's next flush land
    inc = r.hgetall(f"incident:{iid}") if iid else {}
    answer, sources, latency = ask(QUESTION)
    chaos("clear")
    parts = re.split(r"\**SOURCES\s*:\s*\**", answer, flags=re.I)  # same rule as the UI's parseSources
    cited_part = parts[-1] if len(parts) > 1 else ""
    cited = [s for s in sources if s["name"] in cited_part]
    ids = [i for s in cited for i in re.findall(r'(?<![\w])_id:"([^"]+)"', urllib.parse.unquote(s["url"]))]
    low = answer.lower()
    result = dict(
        scenario=scenario, injected_at=datetime.fromtimestamp(t_inject, timezone.utc).isoformat(), incident=iid,
        detection_delay_s=round(delay, 1) if delay else None, incident_origin=inc.get("origin"),
        incident_services=json.loads(inc.get("services", "[]")), origin_ok=inc.get("origin") == origin,
        answer_names_origin=origin in low, answer_names_cause=any(w in low for w in words),
        cited_chunks=len(cited), cited_log_lines=len(ids), cited_lines_in_es=real_lines(ids),
        copilot_latency_s=round(latency, 1), answer=answer)
    closed = wait(lambda: iid and r.hget(f"incident:{iid}", "status") == "closed", 600, 5)
    result["closed"] = bool(closed)
    return result


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("scenarios", nargs="*", default=list(EXPECTED))
    ap.add_argument("--runs", type=int, default=1)
    args = ap.parse_args()
    out = f"/eval/results/scenarios_{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}.json"
    results = []
    for _ in range(args.runs):
        for s in args.scenarios:
            res = run(s)
            results.append(res)
            json.dump(results, open(out, "w"), indent=1)
            print(f"{now()} {s:<15} {res['incident']} delay={res['detection_delay_s']}s origin={res['incident_origin']}"
                  f"({'ok' if res['origin_ok'] else 'WRONG'}) answer: origin={res['answer_names_origin']} "
                  f"cause={res['answer_names_cause']} cited={res['cited_chunks']} chunks, "
                  f"{res['cited_lines_in_es']}/{res['cited_log_lines']} lines in ES, {res['copilot_latency_s']}s, "
                  f"closed={res['closed']}", flush=True)
    print(f"-> {out}")


if __name__ == "__main__":
    main()
