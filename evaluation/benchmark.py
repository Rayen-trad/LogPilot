"""Week 9 pipeline benchmarks. Runs on the host (stdlib only) next to `docker compose`.

    python evaluation/benchmark.py throughput --instances 1     # 2, 3: extra Logstash consumers
    python evaluation/benchmark.py freshness                    # 1,000 recent shop events
    python evaluation/benchmark.py fault logstash               # or spark, kafka

throughput: writes N HDFS lines (timestamps rewritten to now) to a new logs/hdfs-bench-*.log as
fast as possible, then every 10 s counts that file's documents in Elasticsearch; the increase / 10
is events/s. Extra Logstash instances join the same consumer group on logs.raw (6 partitions,
2 consumer threads each), so 3 instances = 6 consumers = the partition ceiling.

freshness: ingested_at (ES ingest pipeline) minus shipped_at (Filebeat read time), and minus the
event's own log timestamp (second resolution, so up to 1 s too high).

fault: writes a fixed number of lines at a steady rate; mid-replay stops the component for 30 s
and starts it again; then the file's document count in ES must equal the line count exactly.
For spark, the sum of its per-window counts for the file must equal it too (exactly-once state).

Raw results go to evaluation/results/*.csv.
"""
import argparse
import csv
import json
import os
import statistics
import subprocess
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "evaluation" / "results"
HDFS = ROOT / "data" / "loghub" / "HDFS_v1" / "HDFS.log"
ES = os.getenv("ES_URL", "http://localhost:9200")


def es(path, body=None):
    req = urllib.request.Request(f"{ES}/{path}", data=json.dumps(body).encode() if body else None,
                                 headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=60))


def count(path):
    return es("logs-*/_count", {"query": {"term": {"log.file.path": path}}})["count"]


def compose(*args):
    subprocess.run(["docker", "compose", *args], cwd=ROOT, check=True, capture_output=True)


def stamp():
    return datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def lines(n):
    """First n HDFS lines with the 'yyMMdd HHmmss' prefix rewritten to now (what replay.py does)."""
    with open(HDFS, encoding="utf-8", errors="replace") as f:
        for i, line in enumerate(f):
            if i >= n:
                return
            yield line[14:]  # after "081109 203518 "


def write(path, n, rate=0, date=None):
    """rate=0: as fast as possible; else lines per second. date (yyMMdd): stamp lines with that day
    instead of today, so they land in that day's (new) daily index."""
    t0 = time.time()
    with open(path, "a", encoding="utf-8") as out:
        for i, rest in enumerate(lines(n)):
            out.write((date or datetime.now(timezone.utc).strftime("%y%m%d"))
                      + datetime.now(timezone.utc).strftime(" %H%M%S ") + rest)
            if rate and i % 100 == 99:
                out.flush()
                time.sleep(max(0, t0 + (i + 1) / rate - time.time()))


def append_csv(name, row):
    f = RESULTS / name
    new = not f.exists()
    with open(f, "a", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(row))
        if new:
            w.writeheader()
        w.writerow(row)


def logstash_instances(n):
    """Run n-1 extra Logstash containers in the 'logstash' consumer group; returns their names."""
    names = [f"logpilot-logstash-bench{i}" for i in range(2, n + 1)]
    for name in names:
        subprocess.run(["docker", "rm", "-f", name], capture_output=True)
        compose("run", "-d", "--no-deps", "--name", name, "logstash")
    return names


def throughput(args):
    extra = logstash_instances(args.instances)
    try:
        if extra:
            time.sleep(90)  # JVM start + consumer group rebalance
        name = f"hdfs-bench-{stamp()}.log"
        path = f"/logs/{name}"
        t0 = time.time()
        write(ROOT / "logs" / name, args.lines, date=args.date)
        print(f"wrote {args.lines} lines in {time.time() - t0:.0f}s; sampling every 10 s", flush=True)
        samples, prev, start = [], count(path), time.time()
        while time.time() - start < args.duration and prev < args.lines:
            time.sleep(10)
            c = count(path)
            samples.append((c - prev) / 10)
            print(f"  {time.time() - start:5.0f}s  {c:>9} docs  {samples[-1]:8.0f} ev/s", flush=True)
            prev = c
    finally:
        for name in extra:
            subprocess.run(["docker", "rm", "-f", name], capture_output=True)
    full = samples[1:-1] if prev >= args.lines else samples[1:]  # drop ramp-up and the final partial window
    row = dict(time=stamp(), label=args.label, logstash_instances=args.instances, consumer_threads=2 * args.instances,
               lines=args.lines, docs=prev, seconds=10 * len(samples),
               avg_eps=round(statistics.mean(full)), min_eps=round(min(full)), max_eps=round(max(full)))
    append_csv("throughput.csv", row)
    print(row)


def freshness(args):
    hits = es("logs-*/_search", {
        "size": args.sample, "sort": [{"ingested_at": "desc"}], "_source": ["@timestamp", "shipped_at", "ingested_at"],
        "query": {"bool": {"filter": [{"term": {"source": args.source}}, {"exists": {"field": "shipped_at"}}]}}})
    ts = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()
    ship, event = [], []
    for h in hits["hits"]["hits"]:
        s = h["_source"]
        ship.append(ts(s["ingested_at"]) - ts(s["shipped_at"]))
        event.append(ts(s["ingested_at"]) - ts(s["@timestamp"]))
    pct = lambda xs, p: sorted(xs)[min(len(xs) - 1, int(p * len(xs)))]
    row = dict(time=stamp(), label=args.label, source=args.source, n=len(ship),
               shipped_to_searchable_avg_s=round(statistics.mean(ship), 2), shipped_to_searchable_p95_s=round(pct(ship, .95), 2),
               logged_to_searchable_avg_s=round(statistics.mean(event), 2), logged_to_searchable_p95_s=round(pct(event, .95), 2))
    append_csv("freshness.csv", row)
    print(row)


def spark_count(path, since):
    """Sum of Spark's final per-window counts for hdfs since `since` (only the fault file writes hdfs then)."""
    r = es("metrics-windows/_search", {"size": 0, "query": {"bool": {"filter": [
        {"term": {"service": "hdfs"}}, {"range": {"window_start": {"gte": since}}}]}},
        "aggs": {"n": {"sum": {"field": "count"}}}})
    return int(r["aggregations"]["n"]["value"])


def fault(args):
    service = args.component
    name = f"hdfs-fault-{service}-{stamp()}.log"
    path = f"/logs/{name}"
    since = datetime.now(timezone.utc).replace(second=0, microsecond=0).isoformat()
    import threading
    writer = threading.Thread(target=write, args=(ROOT / "logs" / name, args.lines, args.rate))
    writer.start()
    time.sleep(args.after)
    print(f"{datetime.now():%H:%M:%S} stopping {service}, {count(path)} docs so far", flush=True)
    compose("stop", service)
    time.sleep(args.down)
    compose("start", service)
    print(f"{datetime.now():%H:%M:%S} started {service}", flush=True)
    writer.join()
    # done when the count has not changed for 60 s (or reached the target and Spark caught up)
    last, still = -1, 0
    while still < 6:
        time.sleep(10)
        c = count(path)
        still = still + 1 if c == last else 0
        last = c
        print(f"  {c} docs", flush=True)
    time.sleep(30 if service != "spark" else 120)  # Spark: let the 1-min windows close and flush
    row = dict(time=stamp(), component=service, down_s=args.down, lines=args.lines, docs_in_es=last,
               missing=max(0, args.lines - last), extra=max(0, last - args.lines),
               spark_counted=spark_count(path, since) if service == "spark" else "")
    append_csv("fault_tolerance.csv", row)
    print(row)


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("throughput")
    t.add_argument("--instances", type=int, default=1)
    t.add_argument("--lines", type=int, default=2_000_000)
    t.add_argument("--duration", type=int, default=300)
    t.add_argument("--label", default="")
    t.add_argument("--date", help="yyMMdd: write into that day's daily index (e.g. a fresh one with new settings)")
    f = sub.add_parser("freshness")
    f.add_argument("--sample", type=int, default=1000)
    f.add_argument("--source", default="shop")
    f.add_argument("--label", default="normal load")
    k = sub.add_parser("fault")
    k.add_argument("component", choices=["logstash", "spark", "kafka"])
    k.add_argument("--lines", type=int, default=200_000)
    k.add_argument("--rate", type=int, default=2000)
    k.add_argument("--after", type=int, default=30, help="seconds into the replay before the stop")
    k.add_argument("--down", type=int, default=30)
    args = ap.parse_args()
    {"throughput": throughput, "freshness": freshness, "fault": fault}[args.cmd](args)


if __name__ == "__main__":
    main()
