"""LogPilot dashboard API: the Overview, Incidents and Pipeline pages of the web app.

Each function runs a few Elasticsearch aggregations and returns plain JSON for the charts.
Kibana has the same metrics as saved dashboards (storage/kibana); this is the styled, linked
view inside the copilot app.
"""
import os
from datetime import datetime, timezone

import redis
from elasticsearch_client import elasticsearch_client as es

r = redis.Redis(host=os.getenv("REDIS_HOST", "redis"), password=os.getenv("REDIS_PASSWORD") or None,
                decode_responses=True)  # own client: chat.py imports this module
SHOP = ["api-gateway", "orders", "payments", "inventory"]
ALERT = ["ERROR", "FATAL"]
METRICS_INDEX = "copilot-metrics"


def interval(minutes):
    """Bucket size giving 30-90 points per chart."""
    for m, step in ((60, "1m"), (180, "2m"), (360, "5m"), (1440, "15m")):
        if minutes <= m:
            return step
    return "1h"


def ts(bucket):
    return bucket["key_as_string"]


def hist(field, minutes, extra=None):
    return {"date_histogram": {"field": field, "fixed_interval": interval(minutes), "min_doc_count": 0,
                               "extended_bounds": {"min": f"now-{minutes}m", "max": "now"}},
            **({"aggs": extra} if extra else {})}


def pct(part, whole):
    return round(100 * part / whole, 2) if whole else 0.0


def delta(now, before):
    return round(100 * (now - before) / before, 1) if before else None


def series(buckets, sub, key="key"):
    """date_histogram x terms -> [{t, <term>: count, ...}]"""
    out = []
    for b in buckets:
        row = {"t": ts(b)}
        for s in b[sub]["buckets"]:
            row[s[key]] = s["doc_count"]
        out.append(row)
    return out


# ------------------------------------------------------------------ overview
def overview(minutes=60):
    now_q = {"range": {"@timestamp": {"gte": f"now-{minutes}m"}}}
    res = es.search(index="logs-*", size=0, query=now_q, aggs={
        "errors": {"filter": {"terms": {"level": ALERT}}},
        "by_level": hist("@timestamp", minutes, {"l": {"terms": {"field": "level", "size": 8}}}),
        "errors_by_service": {"filter": {"terms": {"level": ALERT}}, "aggs": {
            "h": hist("@timestamp", minutes, {"s": {"terms": {"field": "service", "size": 8}}})}},
        "latency": {"filter": {"exists": {"field": "latency_ms"}}, "aggs": {
            "all": {"percentiles": {"field": "latency_ms", "percents": [50, 95]}},
            "h": hist("@timestamp", minutes, {"p": {"percentiles": {"field": "latency_ms", "percents": [50, 95]}}}),
            "by_endpoint": {"terms": {"field": "endpoint", "size": 6},
                            "aggs": {"p": {"percentiles": {"field": "latency_ms", "percents": [50, 95]}}}}}},
        "by_source": {"terms": {"field": "source", "size": 8}},
        "by_service": {"terms": {"field": "service", "size": 10},
                       "aggs": {"e": {"filter": {"terms": {"level": ALERT}}}}},
    })
    prev = es.search(index="logs-*", size=0, query={"range": {"@timestamp": {
        "gte": f"now-{2 * minutes}m", "lt": f"now-{minutes}m"}}}, aggs={
        "errors": {"filter": {"terms": {"level": ALERT}}},
        "latency": {"percentiles": {"field": "latency_ms", "percents": [95]}}})
    a, p = res["aggregations"], prev["aggregations"]
    total, total_prev = res["hits"]["total"]["value"], prev["hits"]["total"]["value"]
    if res["hits"]["total"].get("relation") == "gte" or prev["hits"]["total"].get("relation") == "gte":
        total = es.count(index="logs-*", query=now_q)["count"]
        total_prev = es.count(index="logs-*", query={"range": {"@timestamp": {
            "gte": f"now-{2 * minutes}m", "lt": f"now-{minutes}m"}}})["count"]
    err, err_prev = a["errors"]["doc_count"], p["errors"]["doc_count"]
    p95 = a["latency"]["all"]["values"].get("95.0")
    p95_prev = p["latency"]["values"].get("95.0")

    spikes = es.search(index="metrics-windows", size=40, sort=[{"zscore": "desc"}], query={"bool": {"filter": [
        {"range": {"window_start": {"gte": "now-15m"}}}, {"exists": {"field": "zscore"}}]}},
        source=["service", "template", "template_id", "level", "count", "zscore", "baseline_mean", "window_start"])
    seen, spiking = set(), []
    for h in spikes["hits"]["hits"]:
        s = h["_source"]
        k = (s["service"], s.get("template_id"))
        if k not in seen and s.get("zscore") is not None:
            seen.add(k)
            spiking.append(s)

    return {
        "minutes": minutes,
        "kpi": {
            "events_per_min": round(total / minutes), "events_delta": delta(total, total_prev),
            "error_rate": pct(err, total), "error_rate_prev": pct(err_prev, total_prev),
            "open_incidents": r.zcard("incidents:active"),
            "p95_latency_ms": round(p95) if p95 else None,
            "p95_latency_delta": delta(p95 or 0, p95_prev or 0) if p95 and p95_prev else None,
        },
        "errors_by_service": series(a["errors_by_service"]["h"]["buckets"], "s"),
        "levels": series(a["by_level"]["buckets"], "l"),
        "latency": [{"t": ts(b), "p50": b["p"]["values"].get("50.0"), "p95": b["p"]["values"].get("95.0")}
                    for b in a["latency"]["h"]["buckets"]],
        "latency_by_endpoint": [{"endpoint": b["key"], "requests": b["doc_count"],
                                 "p50": b["p"]["values"].get("50.0"), "p95": b["p"]["values"].get("95.0")}
                                for b in a["latency"]["by_endpoint"]["buckets"]],
        "sources": [{"source": b["key"], "count": b["doc_count"]} for b in a["by_source"]["buckets"]],
        "services": [{"service": b["key"], "count": b["doc_count"], "errors": b["e"]["doc_count"],
                      "error_rate": pct(b["e"]["doc_count"], b["doc_count"])} for b in a["by_service"]["buckets"]],
        "spiking": spiking[:8],
    }


# ------------------------------------------------------------------ incidents
def seconds(a, b):
    if not a or not b:
        return None
    f = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00"))
    return (f(b) - f(a)).total_seconds()


def incidents(hours=24):
    minutes = hours * 60
    res = es.search(index="incidents", size=100, sort=[{"opened_at": "desc"}],
                    query={"range": {"opened_at": {"gte": f"now-{hours}h"}}},
                    source=["incident_id", "status", "origin", "services", "rules", "anomaly_count",
                            "started_at", "opened_at", "ended_at"],
                    aggs={"origin": {"terms": {"field": "origin.keyword", "size": 10}},
                          "rules": {"terms": {"field": "rules.keyword", "size": 10}},
                          "h": hist("opened_at", minutes, {"o": {"terms": {"field": "origin.keyword", "size": 8}}})})
    rows = []
    for h in res["hits"]["hits"]:
        s = h["_source"]
        s["detect_s"] = seconds(s.get("started_at"), s.get("opened_at"))
        s["duration_s"] = seconds(s.get("started_at"), s.get("ended_at"))
        rows.append(s)
    detect = [x["detect_s"] for x in rows if x["detect_s"] is not None and x["detect_s"] >= 0]
    dur = [x["duration_s"] for x in rows if x["duration_s"] is not None]
    a = res["aggregations"]
    return {
        "hours": hours,
        "kpi": {"open": r.zcard("incidents:active"), "total": res["hits"]["total"]["value"],
                "mean_time_to_detect_s": round(sum(detect) / len(detect)) if detect else None,
                "mean_duration_s": round(sum(dur) / len(dur)) if dur else None},
        "rows": rows[:30],
        "by_origin": [{"origin": b["key"], "count": b["doc_count"]} for b in a["origin"]["buckets"]],
        "rules": [{"rule": b["key"], "count": b["doc_count"]} for b in a["rules"]["buckets"]],
        "over_time": series(a["h"]["buckets"], "o"),
    }


# ------------------------------------------------------------------ pipeline
FRESHNESS = {"fresh_ms": {"type": "long", "script": {"source": (
    "if (doc['shipped_at'].size() == 0 || doc['ingested_at'].size() == 0) return; "
    "emit(doc['ingested_at'].value.toInstant().toEpochMilli() - doc['shipped_at'].value.toInstant().toEpochMilli());")}}}


def pipeline(minutes=60):
    q = {"range": {"ingested_at": {"gte": f"now-{minutes}m"}}}
    logs = es.search(index="logs-*", size=0, query=q, runtime_mappings=FRESHNESS, aggs={
        "h": hist("ingested_at", minutes, {
            "f": {"avg": {"field": "fresh_ms"}},
            "p": {"percentiles": {"field": "fresh_ms", "percents": [95]}}}),
        "f": {"avg": {"field": "fresh_ms"}},
        "p": {"percentiles": {"field": "fresh_ms", "percents": [95]}},
    })
    step_s = {"1m": 60, "2m": 120, "5m": 300, "15m": 900, "1h": 3600}[interval(minutes)]
    la = logs["aggregations"]
    indexed = [{"t": ts(b), "per_min": round(b["doc_count"] * 60 / step_s),
                "fresh_avg_s": round(b["f"]["value"] / 1000, 2) if b["f"]["value"] is not None else None,
                "fresh_p95_s": round(b["p"]["values"]["95.0"] / 1000, 2) if b["p"]["values"].get("95.0") is not None else None}
               for b in la["h"]["buckets"][:-1]]  # the current bucket is partial: it would always dip

    mq = lambda ds: {"bool": {"filter": [{"term": {"event.dataset": ds}},
                                         {"range": {"@timestamp": {"gte": f"now-{minutes}m"}}}]}}
    lag_q = mq("kafka.consumergroup")
    # offset -1 = the group never committed on that partition (e.g. an idle partition whose old
    # messages expired): Metricbeat then reports the high-water mark as lag, which is not a backlog
    lag_q["bool"]["filter"].append({"range": {"kafka.consumergroup.offset": {"gte": 0}}})
    lag = es.search(index="metricbeat-*", size=0, query=lag_q, aggs={
        "h": hist("@timestamp", minutes, {"g": {"terms": {"field": "kafka.consumergroup.id", "size": 10}, "aggs": {
            "p": {"terms": {"field": "kafka.partition.topic_id", "size": 60},
                  "aggs": {"m": {"max": {"field": "kafka.consumergroup.consumer_lag"}}}},
            "sum": {"sum_bucket": {"buckets_path": "p>m"}}}}})})
    lag_series = []
    for b in lag["aggregations"]["h"]["buckets"]:
        row = {"t": ts(b)}
        for g in b["g"]["buckets"]:
            row[g["key"]] = int(g["sum"]["value"] or 0)
        lag_series.append(row)

    ls = es.search(index="metricbeat-*", size=0, query=mq("logstash.node.stats"), aggs={
        "h": hist("@timestamp", minutes, {"in": {"max": {"field": "logstash.node.stats.events.in"}},
                                          "out": {"max": {"field": "logstash.node.stats.events.out"}}})})
    events, prev = [], None
    for b in ls["aggregations"]["h"]["buckets"][:-1]:
        cur = (b["in"]["value"], b["out"]["value"])
        if prev and None not in cur and None not in prev:
            # counters; a Logstash restart resets them (negative delta -> unknown)
            din, dout = cur[0] - prev[0], cur[1] - prev[1]
            events.append({"t": ts(b), "in_per_s": round(din / step_s) if din >= 0 else None,
                           "out_per_s": round(dout / step_s) if dout >= 0 else None})
        else:
            events.append({"t": ts(b), "in_per_s": None, "out_per_s": None})
        prev = cur if None not in cur else prev

    ctr = es.search(index="metricbeat-*", size=0, query={"bool": {"filter": [
        {"terms": {"event.dataset": ["docker.cpu", "docker.memory"]}}, {"range": {"@timestamp": {"gte": "now-2m"}}}]}},
        aggs={"c": {"terms": {"field": "container.name", "size": 40}, "aggs": {
            "cpu": {"avg": {"field": "docker.cpu.total.pct"}},
            "mem": {"avg": {"field": "docker.memory.usage.total"}},
            "mem_pct": {"avg": {"field": "docker.memory.usage.pct"}}}}})
    containers = sorted(({"name": b["key"].replace("logpilot-", ""),
                          "cpu_pct": round(100 * (b["cpu"]["value"] or 0), 1),
                          "mem_mb": round((b["mem"]["value"] or 0) / 2 ** 20),
                          "mem_pct": round(100 * (b["mem_pct"]["value"] or 0), 1)}
                         for b in ctr["aggregations"]["c"]["buckets"]), key=lambda c: -c["cpu_pct"])

    latest_lag = next((row for row in reversed(lag_series) if len(row) > 1), {})
    fresh_p95 = la["p"]["values"].get("95.0")
    return {
        "minutes": minutes,
        "kpi": {
            "indexed_per_min": indexed[-1]["per_min"] if indexed else 0,
            "fresh_avg_s": round(la["f"]["value"] / 1000, 2) if la["f"]["value"] is not None else None,
            "fresh_p95_s": round(fresh_p95 / 1000, 2) if fresh_p95 is not None else None,
            "total_lag": sum(v for k, v in latest_lag.items() if k != "t"),
            "docs_total": es.count(index="logs-*")["count"],
        },
        "indexed": indexed,
        "lag": lag_series,
        "logstash": events,
        "containers": containers,
        "copilot": copilot_stats(minutes),
    }


# ------------------------------------------------------------------ copilot speed
def record_answer(question, cache_hit, total_ms, chunks):
    """One document per answer: latency and cache hits on the Pipeline page and in Kibana."""
    try:
        es.index(index=METRICS_INDEX, document={
            "@timestamp": datetime.now(timezone.utc).isoformat(), "question": question[:500],
            "cache_hit": cache_hit, "latency_ms": round(total_ms), "chunks": chunks})
    except Exception:  # metrics must never break an answer
        pass


def copilot_stats(minutes):
    if not es.indices.exists(index=METRICS_INDEX):
        return {"answers": 0, "hit_rate": None, "fresh_ms": None, "cached_ms": None, "series": []}
    res = es.search(index=METRICS_INDEX, size=0, query={"range": {"@timestamp": {"gte": f"now-{minutes}m"}}}, aggs={
        "hit": {"filter": {"term": {"cache_hit": True}}, "aggs": {"l": {"avg": {"field": "latency_ms"}}}},
        "miss": {"filter": {"term": {"cache_hit": False}}, "aggs": {"l": {"avg": {"field": "latency_ms"}}}},
        "h": hist("@timestamp", minutes, {"hit": {"filter": {"term": {"cache_hit": True}}},
                                          "l": {"avg": {"field": "latency_ms"}}})})
    a, n = res["aggregations"], res["hits"]["total"]["value"]
    return {
        "answers": n,
        "hit_rate": pct(a["hit"]["doc_count"], n) if n else None,
        "fresh_ms": round(a["miss"]["l"]["value"]) if a["miss"]["l"]["value"] is not None else None,
        "cached_ms": round(a["hit"]["l"]["value"]) if a["hit"]["l"]["value"] is not None else None,
        "series": [{"t": ts(b), "answers": b["doc_count"], "cached": b["hit"]["doc_count"],
                    "latency_ms": round(b["l"]["value"]) if b["l"]["value"] is not None else None}
                   for b in a["h"]["buckets"]],
    }
