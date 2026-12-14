import hashlib
import json
import os
import re
import time
import urllib.parse
from functools import cache

import numpy as np
import redis
from elasticsearch_client import (
    elasticsearch_client,
    get_elasticsearch_chat_message_history,
)
from flask import current_app, render_template, stream_with_context
from langchain_core.documents import Document
from dashboard import record_answer
from llm_integrations import get_llm

# LogPilot M2: hybrid retrieval (BM25 + MiniLM kNN, fused with reciprocal rank fusion) over the
# RAG indexer's chunks, plus the live incidents from Redis, plus a semantic answer cache.
INDEX = os.getenv("ES_INDEX", "rag-chunks-*")
CATALOG_INDEX = "rag-chunks-catalog"
INDEX_CHAT_HISTORY = os.getenv("ES_INDEX_CHAT_HISTORY", "chat-history")
KIBANA_URL = os.getenv("KIBANA_PUBLIC_URL", "http://localhost:5601")
TOP_K = int(os.getenv("RETRIEVAL_TOP_K", "10"))
RRF_K = 60
CACHE_TTL = int(os.getenv("CACHE_TTL_SECONDS", "300"))
CACHE_SIMILARITY = float(os.getenv("CACHE_SIMILARITY", "0.95"))
SESSION_ID_TAG = "[SESSION_ID]"
SOURCE_TAG = "[SOURCE]"
DONE_TAG = "[DONE]"

r = redis.Redis(host=os.getenv("REDIS_HOST", "redis"), password=os.getenv("REDIS_PASSWORD") or None,
                decode_responses=True)


@cache
def embedder():
    from fastembed import TextEmbedding

    return TextEmbedding("sentence-transformers/all-MiniLM-L6-v2", cache_dir=os.getenv("MODEL_DIR", "/models"))


def embed(text):
    v = next(iter(embedder().embed([text])))
    return (v / np.linalg.norm(v)).tolist()


_TIME = re.compile(r"\b(?:last|past)\s+(\d+)?\s*(minute|min|hour|day)s?\b", re.I)


def time_filter(question):
    """'in the last 10 minutes' -> chunks whose time range ends in that period."""
    m = _TIME.search(question)
    if not m:
        return []
    unit = {"min": "m", "minute": "m", "hour": "h", "day": "d"}[m.group(2).lower()]
    return [{"range": {"time_end": {"gte": f"now-{int(m.group(1) or 1)}{unit}"}}}]


def discover_url(src):
    """Kibana Discover link to the evidence behind a chunk: its sample log lines, or its incident."""
    ids = src.get("doc_ids") or []
    if src.get("chunk_type") == "incident":
        view, q, start, end = "logpilot-incidents", f'incident_id:"{src["incident_id"]}"', "now-7d", "now"
    elif ids:
        view, q = "logpilot-logs", " or ".join(f'_id:"{d}"' for d in ids)
        start, end = f"'{src['time_start']}'", f"'{src['time_end']}'"
    else:
        view, q, start, end = "logpilot-logs", f'service:"{src.get("service", "")}"', "now-7d", "now"
    a = f"(index:'{view}',query:(language:kuery,query:'{q}'))"
    return f"{KIBANA_URL}/app/discover#/?_g=(time:(from:{start},to:{end}))&_a={urllib.parse.quote(a, safe='():,')}"


def cite_name(src):
    """Short citation name the LLM copies verbatim (it truncated the long pipe-separated chunk IDs)."""
    kind = src.get("chunk_type")
    if kind == "incident":
        return src["incident_id"]
    if kind == "template":
        return f"template {src['template_id']}"
    t = src["time_start"]
    return f"{src['service']} {src['level']} {t[5:10]} {t[11:16]}"  # it drops any hash suffix too


def to_doc(src, label=""):
    return Document(
        page_content=src["text"],
        metadata={
            "name": cite_name(src),
            "url": discover_url(src),
            "category": f"{label}{src.get('chunk_type')}",
            "updated_at": src.get("time_end") or src.get("time_start"),
        },
    )


def hybrid(question, vector, filters):
    """BM25 and kNN searches, merged client-side with reciprocal rank fusion."""
    kw = elasticsearch_client.search(
        index=INDEX, size=2 * TOP_K, source_excludes=["embedding"],
        query={"bool": {"must": {"match": {"text": question}}, "filter": filters}})
    nn = elasticsearch_client.search(
        index=INDEX, size=2 * TOP_K, source_excludes=["embedding"],
        knn={"field": "embedding", "query_vector": vector, "k": 2 * TOP_K, "num_candidates": 100,
             "filter": filters})
    score, hits = {}, {}
    for result in (kw, nn):
        for rank, h in enumerate(result["hits"]["hits"]):
            score[h["_id"]] = score.get(h["_id"], 0) + 1 / (RRF_K + rank + 1)
            hits[h["_id"]] = h["_source"]
    return [hits[i] for i in sorted(score, key=score.get, reverse=True)[:TOP_K]]


def active_incidents():
    return sorted(r.zrange("incidents:active", 0, -1))


INCIDENT_JSON = ("services", "first_seen", "rules", "anomaly_count", "evidence", "ended_at")
DEPENDENCY_TEXT = "api-gateway depends on orders; orders depends on payments and inventory"


def redis_incident(iid):
    """An incident as a chunk, built live from the incident manager's Redis hash (kept 7 days).
    Same text as rag_indexer's incident_chunk(); the indexer's copy in ES lags up to one flush
    (10 s), so a Summarize click right after an incident opened found no record."""
    h = r.hgetall(f"incident:{iid}")
    if not h:
        return None
    inc = {k: json.loads(v) if k in INCIDENT_JSON else v for k, v in h.items()}
    fs = sorted(inc.get("first_seen", {}).items(), key=lambda x: x[1])
    lines = [
        f"Incident {iid} is {inc['status']}. Probable origin: {inc['origin']} "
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
    return dict(chunk_id=f"incident|{iid}", chunk_type="incident", incident_id=iid, service=inc["origin"],
                services=inc["services"], text="\n".join(lines), time_start=inc["started_at"],
                time_end=inc.get("ended_at") or inc.get("updated_at"))


def incident_chunks(ids):
    """Live from Redis; from the RAG indexer's ES copy only once Redis has expired it (> 7 days)."""
    live = {i: redis_incident(i) for i in ids}
    old = [i for i, c in live.items() if c is None]
    if old:
        found = elasticsearch_client.mget(index=CATALOG_INDEX, ids=[f"incident|{i}" for i in old],
                                          source_excludes=["embedding"])["docs"]
        live.update({d["_source"]["incident_id"]: d["_source"] for d in found if d.get("found")})
    return [live[i] for i in ids if live.get(i)]


def incident_digests(inc, size=6):
    """The real log lines behind an incident: its services' WARN/ERROR/FATAL digests while it lasted."""
    return [h["_source"] for h in elasticsearch_client.search(
        index="rag-chunks-digests-*", size=size, source_excludes=["embedding"], sort=[{"count": "desc"}],
        query={"bool": {"filter": [
            {"terms": {"service": inc["services"]}},
            {"terms": {"level": ["WARN", "ERROR", "FATAL"]}},
            {"range": {"time_start": {"gte": inc["time_start"], "lte": inc.get("time_end") or "now"}}}]}},
    )["hits"]["hits"]]


def retrieve(question, vector):
    """Active incidents (live, from Redis) + incidents named in the question, each with the digests
    behind it, + hybrid search hits."""
    live = active_incidents()
    named = [i for i in dict.fromkeys(re.findall(r"INC-\d{4}", question.upper())) if i not in live]
    incidents = [(s, "active ") for s in incident_chunks(live)] + [(s, "") for s in incident_chunks(named)]
    picked = []
    for inc, label in incidents:
        picked += [(inc, label)] + [(d, f"{inc['incident_id']} ") for d in incident_digests(inc)]
    picked += [(s, "") for s in hybrid(question, vector, time_filter(question))]
    docs, chunks, names = [], set(), set()
    for src, label in picked:
        if src["chunk_id"] in chunks:
            continue
        chunks.add(src["chunk_id"])
        doc = to_doc(src, label)
        name, n = doc.metadata["name"], 2
        while doc.metadata["name"] in names:  # two templates in the same service/level/minute
            doc.metadata["name"] = f"{name} ({n})"
            n += 1
        names.add(doc.metadata["name"])
        docs.append(doc)
    return docs


def cache_state():
    """Changes when an incident opens or closes, or its services or origin change; cached answers
    then miss. Not on every update: an open incident updates every few seconds, so keying on
    updated_at meant the cache never hit while there was something to ask about."""
    ids = active_incidents()
    shape = [r.hmget(f"incident:{i}", "services", "origin") for i in ids]
    return hashlib.sha1(json.dumps([ids, shape]).encode()).hexdigest()


def cache_get(vector, state):
    # ponytail: linear scan of cache:q:* (entries live 5 min, so a handful); use a vector index if it grows
    for key in r.scan_iter("cache:q:*", count=200):
        h = r.hgetall(key)
        if h and h["state"] == state and float(np.dot(vector, json.loads(h["embedding"]))) >= CACHE_SIMILARITY:
            return h
    return None


def cache_put(question, vector, state, answer, sources):
    key = f"cache:q:{hashlib.sha1(question.encode()).hexdigest()[:16]}"
    r.hset(key, mapping={"question": question, "embedding": json.dumps(vector), "state": state,
                         "answer": answer, "sources": json.dumps(sources)})
    r.expire(key, CACHE_TTL)


def recent_incidents(limit=8):
    """For the UI's summary buttons: open ones first, then the latest closed ones."""
    try:
        hits = elasticsearch_client.search(
            index="incidents", size=limit, sort=[{"opened_at": "desc"}],
            source=["incident_id", "status", "origin", "opened_at"])["hits"]["hits"]
    except Exception:  # index not created yet: no incident so far
        hits = []
    return sorted((h["_source"] for h in hits), key=lambda i: i["status"] != "open")


@cache
def get_lazy_llm():
    return get_llm()


@stream_with_context
def ask_question(question, session_id):
    llm = get_lazy_llm()

    yield f"data: {SESSION_ID_TAG} {session_id}\n\n"
    current_app.logger.debug("Chat session ID: %s", session_id)

    chat_history = get_elasticsearch_chat_message_history(
        INDEX_CHAT_HISTORY, session_id
    )

    if len(chat_history.messages) > 0:
        # create a condensed question
        condense_question_prompt = render_template(
            "condense_question_prompt.txt",
            question=question,
            chat_history=chat_history.messages,
        )
        condensed_question = llm.invoke(condense_question_prompt).content
    else:
        condensed_question = question

    current_app.logger.debug("Condensed question: %s", condensed_question)

    t0 = time.time()
    vector = embed(condensed_question)
    state = cache_state()
    hit = cache_get(vector, state)
    if hit:
        current_app.logger.info("Semantic cache hit in %.0f ms: %s", 1000 * (time.time() - t0), hit["question"])
        for doc_source in json.loads(hit["sources"]):
            yield f"data: {SOURCE_TAG} {json.dumps(doc_source)}\n\n"
        answer = hit["answer"]
        yield f"data: {json.dumps(answer)}\n\n"
        record_answer(condensed_question, True, 1000 * (time.time() - t0), 0)
    else:
        docs = retrieve(condensed_question, vector)
        sources = [{**doc.metadata, "page_content": doc.page_content} for doc in docs]
        for doc_source in sources:
            yield f"data: {SOURCE_TAG} {json.dumps(doc_source)}\n\n"

        qa_prompt = render_template(
            "rag_prompt.txt",
            question=question,
            docs=docs,
            chat_history=chat_history.messages,
            now=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        )

        t_llm = time.time()
        current_app.logger.info("Retrieved %d chunks in %.2f s", len(docs), t_llm - t0)
        answer = ""
        for chunk in llm.stream(qa_prompt):
            # JSON-encoded, so newlines survive SSE and the UI can render Markdown
            yield f"data: {json.dumps(chunk.content)}\n\n"
            answer += chunk.content
        if "evidence is insufficient" not in answer.lower():  # missing evidence may land seconds later
            cache_put(condensed_question, vector, state, answer, sources)
        current_app.logger.info("Answered in %.1f s from %d chunks", time.time() - t0, len(docs))
        record_answer(condensed_question, False, 1000 * (time.time() - t0), len(docs))

    yield f"data: {DONE_TAG}\n\n"
    current_app.logger.debug("Answer: %s", answer)

    chat_history.add_user_message(question)
    chat_history.add_ai_message(answer)
