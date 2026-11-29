"""RAG indexer: Kafka logs.parsed + incidents.events + Redis template catalog -> Elasticsearch rag-chunks-*.

Embedding every log line is slow and useless (millions of lines, a few templates), so it builds chunks:
  digest    one per (service, template, level, minute): count + up to 5 real lines
            -> rag-chunks-digests-YYYY.MM.DD  (ILM: deleted after 7 days)
  incident  the incident record, re-indexed on every change          -> rag-chunks-catalog (kept)
  template  one per known template: first seen, typical frequency     -> rag-chunks-catalog
Each chunk's text is embedded with all-MiniLM-L6-v2 (384 dims, CPU, via fastembed/ONNX).

    python indexer.py check     # self-check of chunk building (no Kafka/ES needed)
"""
import json
import os
import sys
import time
from datetime import datetime, timezone

sys.path.insert(0, os.getenv("PROCESSING_DIR", "/processing"))
import templates  # same Drain templates and IDs as the Spark detector

KAFKA = os.getenv("KAFKA_BOOTSTRAP", "kafka:9092")
ES = os.getenv("ES_HOSTS", "http://elasticsearch:9200")
MODEL = "sentence-transformers/all-MiniLM-L6-v2"
FLUSH_SECONDS = int(os.getenv("RAG_FLUSH_SECONDS", "10"))
CATALOG_SECONDS = 60
KEEP_MINUTES = 15          # a service's buckets older than its newest minute minus this are dropped
SAMPLES = 5
CATALOG_INDEX = "rag-chunks-catalog"
DEPENDENCY_TEXT = "api-gateway depends on orders; orders depends on payments and inventory"


def iso(epoch):
    return datetime.fromtimestamp(epoch, timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


class Digests:
    def __init__(self):
        self.buckets, self.dirty, self.newest = {}, set(), {}

    def add(self, e):
        ts, svc = e.get("@timestamp"), e.get("service")
        if not ts or not svc:
            return
        minute = int(datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp()) // 60 * 60
        msg = e.get("log_message") or e.get("message") or ""
        tid, tpl = templates.assign(svc, msg)
        key = (svc, tid, e.get("level") or "UNKNOWN", minute)
        b = self.buckets.setdefault(key, {"count": 0, "template": tpl, "samples": [], "seen": set()})
        # logs.parsed is at-least-once: skip a line we already counted (Logstash's document ID)
        # ponytail: per-bucket ID set, memory ~ lines/min x KEEP_MINUTES; fine below ~5k lines/s
        uid = (e.get("doc_id") or f"{ts}|{msg}")[:16]
        if uid in b["seen"]:
            return
        b["seen"].add(uid)
        b["count"] += 1
        if len(b["samples"]) < SAMPLES:
            b["samples"].append((ts, e.get("doc_id"), msg))
        self.dirty.add(key)
        self.newest[svc] = max(self.newest.get(svc, 0), minute)

    def take(self):
        """Chunks for every bucket that changed since the last call, then drop old buckets."""
        out = [digest_chunk(k, self.buckets[k]) for k in self.dirty]
        self.dirty.clear()
        self.buckets = {k: v for k, v in self.buckets.items() if k[3] >= self.newest[k[0]] - KEEP_MINUTES * 60}
        return out


def digest_chunk(key, b):
    svc, tid, lvl, minute = key
    lines = "\n".join(f"- {ts} {msg}" for ts, _, msg in b["samples"])
    text = (f"[{svc}] {iso(minute)[:16]} UTC: {b['count']} {lvl} log lines of template \"{b['template']}\".\n"
            f"Example lines:\n{lines}")
    day = datetime.fromtimestamp(minute, timezone.utc).strftime("%Y.%m.%d")
    cid = f"digest|{svc}|{tid}|{lvl}|{iso(minute)}"
    return f"rag-chunks-digests-{day}", cid, dict(
        chunk_id=cid, chunk_type="digest", service=svc, level=lvl, template_id=tid, count=b["count"], text=text,
        time_start=iso(minute), time_end=iso(minute + 60), doc_ids=[d for _, d, _ in b["samples"] if d])


def incident_chunk(inc):
    fs = sorted(inc.get("first_seen", {}).items(), key=lambda x: x[1])
    lines = [
        f"Incident {inc['incident_id']} is {inc['status']}. Probable origin: {inc['origin']} "
        f"(the anomalous service whose own dependencies were healthy; {DEPENDENCY_TEXT}).",
        f"Services affected: {', '.join(inc['services'])}.",
        f"First anomalous window {inc['started_at']}, incident opened {inc['opened_at']}, "
        + (f"ended {inc['ended_at']}." if inc.get("ended_at") else "still ongoing."),
        "First anomaly per service: " + ", ".join(f"{s} at {t}" for s, t in fs) + ".",
        f"{inc['anomaly_count']} anomalies, rules fired: {', '.join(inc['rules'])}.",
        "Anomalies:",
    ]
    for a in inc.get("evidence", []):
        extra = "".join(f" {k}={a[k]}" for k in ("count", "zscore", "error_ratio") if a.get(k) is not None)
        tpl = f' template "{a["template"]}"' if a.get("template") else ""
        lines.append(f"- {a['window_start']} {a['service']} {a['level']} rule={a['rule']}{extra}{tpl}")
    cid = f"incident|{inc['incident_id']}"
    return CATALOG_INDEX, cid, dict(
        chunk_id=cid, chunk_type="incident", incident_id=inc["incident_id"], service=inc["origin"],
        services=inc["services"], count=inc["anomaly_count"], text="\n".join(lines),
        time_start=inc["started_at"], time_end=inc.get("ended_at") or inc.get("updated_at"))


def template_chunks(catalog, baseline):
    """catalog: Redis templates:catalog {tid: json}, baseline: Redis baseline {svc|tid|level: json}."""
    means = {}
    for k, v in baseline.items():
        parts = k.split("|")
        if len(parts) == 3:
            means.setdefault(parts[1], []).append(f"{json.loads(v)['mean']:.1f} {parts[2]} lines/min")
    out = []
    for tid, raw in catalog.items():
        info = json.loads(raw)
        freq = ", ".join(means.get(tid, [])) or "unknown"
        status = "a template never seen in training (new)" if tid.startswith("new-") else "a trained template"
        cid = f"template|{tid}"
        text = (f"Template {tid} of service {info['service']}, {status}: \"{info['template']}\". "
                f"First seen {info['first_seen']}. Typical frequency: {freq}.")
        out.append((CATALOG_INDEX, cid, dict(chunk_id=cid, chunk_type="template", service=info["service"],
                                             template_id=tid, text=text, time_start=info["first_seen"])))
    return out


def embed_text(text):
    """What gets embedded: the chunk's summary, not its example lines (5x fewer tokens on CPU).
    The full text, example lines included, is still stored for BM25 and for the LLM."""
    return text.split("\nExample lines:")[0][:1000]


def main():
    import redis
    from confluent_kafka import Consumer, KafkaException
    from elasticsearch import Elasticsearch, helpers
    from fastembed import TextEmbedding

    model = TextEmbedding(MODEL, cache_dir=os.getenv("MODEL_DIR", "/models"))
    es = Elasticsearch(ES, request_timeout=60)
    r = redis.Redis(host=os.getenv("REDIS_HOST", "redis"), password=os.getenv("REDIS_PASSWORD") or None,
                    decode_responses=True)
    # Offsets are committed only after a flush, so a crash re-reads what was not indexed yet.
    # ponytail: after a restart the current minute's digest restarts its count from the committed offset.
    c = Consumer({"bootstrap.servers": KAFKA, "group.id": "rag-indexer", "auto.offset.reset": "earliest",
                  "enable.auto.commit": False})
    c.subscribe(["logs.parsed", "incidents.events"])
    digests, pending, last_flush, last_catalog, lines = Digests(), [], 0.0, 0.0, 0
    print("[rag] indexer started", flush=True)

    while True:
        for m in c.consume(2000, 1.0):
            if m.error():
                continue
            e = json.loads(m.value())
            if m.topic() == "incidents.events":
                pending.append(incident_chunk(e))
            else:
                digests.add(e)
                lines += 1
        now = time.time()
        if now - last_catalog >= CATALOG_SECONDS:
            pending += template_chunks(r.hgetall("templates:catalog"), r.hgetall("baseline"))
            last_catalog = now
        if now - last_flush < FLUSH_SECONDS:
            continue
        pending += digests.take()
        if pending:
            t0 = time.time()
            vectors = model.embed([embed_text(d["text"]) for _, _, d in pending], batch_size=64)
            helpers.bulk(es, ({"_index": idx, "_id": cid, "_source": {**d, "embedding": v.tolist()}}
                              for (idx, cid, d), v in zip(pending, vectors)))
            print(f"[rag] {lines} lines -> {len(pending)} chunks indexed in {time.time() - t0:.1f}s", flush=True)
            pending, lines = [], 0
        try:
            c.commit(asynchronous=False)
        except KafkaException:  # nothing consumed since the last commit
            pass
        last_flush = now


def check():
    templates._miners.update(shop=None)  # no trained miner: unmatched lines get new-<hash> IDs
    d = Digests()
    for i, ts in enumerate(["2026-11-22T14:49:58.000Z", "2026-11-22T14:49:59.000Z", "2026-11-22T14:49:59.000Z"]):
        d.add({"@timestamp": ts, "service": "payments", "level": "ERROR", "doc_id": f"id{min(i, 1)}",
               "log_message": f"Connection to provider timed out after 5000 ms for order {i}"})
    d.add({"@timestamp": "2026-11-22T14:50:01.000Z", "service": "payments", "level": "ERROR", "doc_id": "id9",
           "log_message": "Connection to provider timed out after 5000 ms for order 7"})
    chunks = sorted(d.take(), key=lambda c: c[1])
    assert len(chunks) == 2, chunks                                 # two minutes, one template
    idx, cid, doc = chunks[0]
    assert idx == "rag-chunks-digests-2026.11.22" and doc["count"] == 2, doc  # duplicate id1 skipped
    assert doc["doc_ids"] == ["id0", "id1"] and "Connection to provider" in doc["text"], doc
    assert d.take() == []                                           # nothing dirty any more
    inc = dict(incident_id="INC-0001", status="open", origin="payments", services=["orders", "payments"],
               first_seen={"payments": "2026-11-22T14:49:00Z", "orders": "2026-11-22T14:49:00Z"},
               started_at="2026-11-22T14:49:00Z", opened_at="2026-11-22T14:50:01Z", ended_at=None,
               updated_at="2026-11-22T14:50:05Z", anomaly_count=2, rules=["new_template"],
               evidence=[dict(rule="new_template", service="payments", level="ERROR", count=4, zscore=4.0,
                              error_ratio=None, template="Connection <NUM>", window_start="2026-11-22T14:49:00Z")])
    _, cid, doc = incident_chunk(inc)
    assert cid == "incident|INC-0001" and "origin: payments" in doc["text"] and "still ongoing" in doc["text"], doc
    t = template_chunks({"new-payments-1": json.dumps(dict(service="payments", template="Conn <NUM>",
                                                            first_seen="2026-11-22T14:49:00Z"))},
                        {"payments|new-payments-1|ERROR": json.dumps({"mean": 2.5})})
    assert "2.5 ERROR lines/min" in t[0][2]["text"], t
    print("indexer.py self-check OK")


if __name__ == "__main__":
    check() if sys.argv[1:] == ["check"] else main()
