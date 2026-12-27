# LogPilot 🛫🔍

> **Real-Time Log Analytics with a RAG Incident Copilot**  
> *Big Data Frameworks Project — Oct 2026*

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Docker](https://img.shields.io/badge/docker-%230db7ed.svg?logo=docker&logoColor=white)](docker-compose.yml)
[![Apache Kafka](https://img.shields.io/badge/Apache%20Kafka-231F20?logo=apachekafka&logoColor=white)](https://kafka.apache.org/)
[![Apache Spark](https://img.shields.io/badge/Apache%20Spark-E25A1C?logo=apachespark&logoColor=white)](https://spark.apache.org/)
[![Elasticsearch](https://img.shields.io/badge/Elasticsearch-005571?logo=elasticsearch&logoColor=white)](https://www.elastic.co/)

<!-- demo video -->
[![Watch the LogPilot demo (5 min)](docs/thumbnail.png)]([docs/logpilot-demo.mp4](https://github.com/user-attachments/assets/bb10792f-3f40-44bd-986d-c554f79d232c))

*Click the image to watch the 5-minute demo. The platform is real, the voice is AI-generated.*

---

## 📖 Overview

When production systems fail, engineers waste critical hours sifting through millions of lines of unstructured logs across distributed microservices. Traditional monitoring dashboards indicate *that* something is broken, but rarely *why*. Generic chatbots cannot bridge this gap because they have never seen the company's real-time internal logs and are prone to hallucinations.

**LogPilot** solves this by uniting a high-throughput big data streaming pipeline with a Retrieval-Augmented Generation (RAG) incident copilot:
1. **Continuous Stream Ingestion**: Collects and parses thousands of log events per second across microservices and replayed research datasets using Filebeat, Logstash, and Apache Kafka.
2. **Real-Time Streaming Analytics**: Mines log templates using the Drain algorithm and detects anomalous patterns using PySpark Structured Streaming windowed aggregations ($z$-score statistics).
3. **Incident Correlation**: Groups cascade anomalies into coherent incidents with root-cause candidate identification stored in Redis and Elasticsearch.
4. **Grounded RAG Copilot**: Answers engineer queries (*"Why are checkouts failing?"*) with evidence directly cited from underlying log digests and links to Kibana Discover.

---

## 🏗️ Architecture

LogPilot implements a Lambda-style architecture with Apache Kafka serving as the decoupled, replayable backbone across 7 distinct layers:

```
[ Sources ]
├── Simulated E-Commerce Shop (API Gateway, Orders, Payments, Inventory) + Locust + Chaos
└── Loghub Datasets Replay Service (HDFS, OpenSSH, Apache)
      │
      ▼
[ Ingestion Layer ]
├── Filebeat (log shipping) ──► Kafka: logs.raw
└── Logstash (grok parsing) ──► Kafka: logs.parsed ──► Elasticsearch: logs-*
      │
      ▼
[ Stream & Batch Processing Layer ]
├── Spark Structured Streaming (Drain template matching, 1-min windows, z-scores)
│     ├──► Kafka: metrics.windows ──► Elasticsearch: metrics-windows
│     └──► Kafka: anomalies
└── Spark Batch Jobs (Drain bootstrap training, baseline calculation, HDFS benchmark)
      │
      ▼
[ Services Layer ]
├── Incident Manager (anomalies correlation, root cause) ──► Redis (active) & Kafka: incidents.events
└── RAG Indexer (log digests, template catalog, embeddings via MiniLM) ──► Elasticsearch: rag-chunks
      │
      ▼
[ Speed & Storage Layer ]
├── Redis (live counters, active incident states, deduplication, semantic question cache)
└── Elasticsearch (raw logs, windowed metrics, incidents, rag-chunks with dense vectors)
      │
      ▼
[ User & AI Copilot Layer ]
├── Kibana (dashboards for system health, incidents, pipeline throughput)
└── RAG Copilot (React frontend + Flask backend + LangChain + Groq / Ollama LLM)
```

---

## 📁 Repository Structure

```
logpilot/
├── docker-compose.yml              # Multi-container orchestration (full & lite profiles)
├── .env.example                    # Environment settings template
├── .gitignore                      # Git ignore configuration
├── README.md                       # Project documentation & runbook
├── data/
│   └── loghub/                     # Downloaded HDFS, OpenSSH, Apache datasets (git-ignored)
├── sources/
│   ├── replay/                     # replay.py: Loghub files -> continuous stream
│   ├── shop/                       # Simulated shop: api_gateway, orders, payments, inventory
│   ├── loadgen/                    # locustfile.py: Synthetic customer traffic generator
│   └── chaos/                      # chaos.py: Failure injection scripts
├── ingestion/
│   ├── filebeat/filebeat.yml       # Filebeat shipper configuration
│   ├── kafka/create_topics.sh      # Automated Kafka topic provisioning
│   └── logstash/pipelines/         # Grok pipelines (hdfs, openssh, apache, shop)
├── processing/
│   ├── streaming/detect.py         # PySpark Structured Streaming detection job
│   └── batch/                      # train_templates.py, evaluate_hdfs.py
├── services/
│   ├── incident_manager/           # Anomaly correlation into incidents
│   └── rag_indexer/                # Log digestion and dense vector indexing
├── storage/
│   ├── elasticsearch/              # Index mappings & ILM lifecycle policies
│   └── kibana/                     # Pre-configured dashboard exports
├── copilot/
│   ├── api/                        # Flask backend & LangChain RAG pipeline
│   └── frontend/                   # React web chat user interface
├── evaluation/                     # Benchmarks, accuracy verification & results
└── docs/                           # Architecture diagrams, slides, weekly notes
```

---

## ⚡ Quickstart

### 1. Prerequisites
- **Docker & Docker Compose** (v2.20+)
- **System Memory**:
  - Full Profile: $\ge$ 16 GB RAM
  - Lite Profile: $\ge$ 8 GB RAM (set in `.env`)
- **Python 3.11+** (for local scripts and virtualenv development)
- **Groq API Key** (free tier available at [console.groq.com](https://console.groq.com/)) or local **Ollama**

### 2. Configuration
Clone the project, copy the template environment file and set your credentials:
```bash
git clone https://github.com/Rayen-trad/LogPilot.git
cd LogPilot
cp .env.example .env
```
Update `.env` with your `GROQ_API_KEY` (or set `LLM_PROVIDER=ollama`).

### 3. Launch Services
Start the core infrastructure with Docker Compose:
```bash
# Full profile (16 GB RAM machines)
docker compose --profile full up -d

# Or lite profile (8 GB RAM machines)
docker compose --profile lite up -d
```

Verify that all essential services are healthy:
- **Elasticsearch**: [http://localhost:9200](http://localhost:9200)
- **Kibana**: [http://localhost:5601](http://localhost:5601)
- **Copilot (UI + API)**: [http://localhost:4000](http://localhost:4000)

**Try it:** the demo shop starts with its own traffic, no dataset needed. Give it about 15 minutes to learn what normal looks like, then break the payments and watch the dashboard on port 4000:
```bash
docker compose exec api-gateway python /app/chaos/chaos.py payment-outage
docker compose exec api-gateway python /app/chaos/chaos.py clear
```

### 4. Train Templates on Loghub (optional)
Only needed for the HDFS, OpenSSH and Apache experiments. The datasets are not in this repository: download them from [Loghub](https://github.com/logpai/loghub) to `data/loghub/HDFS_v1/HDFS.log`, `data/loghub/SSH/SSH.log` and `data/loghub/Apache/Apache.log`, then train the Drain templates once:
```bash
docker compose run --rm spark spark-submit /app/batch/train_templates.py
docker compose restart spark
```
HDFS block-level accuracy (writes `evaluation/results/hdfs_accuracy.csv`):
```bash
docker compose run --rm spark spark-submit --master "local[4]" /app/batch/evaluate_hdfs.py
```

### 5. Ask the Copilot
Open [http://localhost:4000](http://localhost:4000) and ask, for example, *"Why are checkouts failing in the last 15 minutes?"*, or click **Summarize INC-xxxx** for a postmortem.
The `rag-indexer` service turns `logs.parsed` and `incidents.events` into `rag-chunks-*` (per-minute log digests, incident records, template catalog, MiniLM vectors); the copilot runs hybrid BM25 + kNN search over them, always adds the open incidents from Redis, and caches answers semantically in Redis for 5 minutes.

### 6. Evaluate
Scenario runs: detection delay, incident origin, and the 5-question copilot set on the first run (writes `evaluation/results/scenarios_*.json`); `speed` times fresh, repeated and reworded questions during one live incident:
```bash
docker compose run --rm --no-deps -v ./evaluation:/eval api-gateway python /eval/run_scenarios.py --runs 5 --ask-runs 1
docker compose run --rm --no-deps -v ./evaluation:/eval api-gateway python /eval/run_scenarios.py speed
```
Pipeline benchmarks, run on the host (Python 3 stdlib), raw results in `evaluation/results/*.csv`:
```bash
python evaluation/benchmark.py freshness
python evaluation/benchmark.py fault logstash        # or spark, kafka
python evaluation/benchmark.py throughput --instances 1   # 2, 3
```
Pipeline health: Metricbeat (`full` profile) ships container, Kafka consumer-lag, Logstash and Redis metrics and loads the stock Kibana dashboards **[Metricbeat Kafka] Overview ECS** and **[Metricbeat Docker] Overview ECS**.

---

## 🧪 Failure Scenarios & Chaos Testing

LogPilot includes repeatable chaos scenarios to demonstrate automated anomaly detection, incident correlation, and copilot root-cause explanation:

The shop (`api-gateway` → `orders` → `payments`, `inventory`) runs with Locust traffic as part of the stack. Chaos flags live in Redis and every inject/clear is timestamped in `evaluation/results/chaos_log.csv`:
```bash
docker compose exec api-gateway python /app/chaos/chaos.py payment-outage   # or: status, clear
```

| Scenario | Breaks | Expected Log Signature |
| :--- | :--- | :--- |
| `payment-outage` | `payments` | Provider timeouts in `payments`, failed payments in `orders`, 502s at `api-gateway` |
| `db-slowdown` | `orders` | Slow-query warnings and query timeouts in `orders`, slow upstream at `api-gateway` |
| `memory-leak` | `inventory` | Rising heap warnings, then a `MemoryError` crash and restart (repeats) |
| `service-crash` | `orders` | `orders` exits on each request; `api-gateway` reports it unreachable |
| `faulty-release` | `inventory` | Version change, then a burst of a never-seen `NullPointerException` |
| `clear` | | Flags removed; the incident closes after 3 quiet minutes |

The incident manager groups anomalies on dependent services into one incident (`incidents:active` in Redis, `incidents` index, Kibana dashboard **LogPilot — Incidents**) and marks the deepest anomalous service as origin.

---

## ✅ Results

Measured on one laptop: Docker Desktop VM with 12 CPUs and 12 GB RAM, full profile, everything on one machine. Raw data in [`evaluation/results/`](evaluation/results/).

### Week 9 evaluation (Dec 9)

| Area | Target | Measured | |
| :--- | :--- | :--- | :--- |
| Throughput, ingest path | 5,000+ ev/s sustained | **11,076 ev/s** average over a 2M-line HDFS replay (min 8,470, max 13,561), 1 Logstash, 3 ES shards, Spark and RAG indexer paused | ✅ |
| Throughput, full stack | | ~4,000 ev/s average with Spark and the RAG indexer consuming at the same time | ⚠️ |
| Scaling, 1 / 2 / 3 Logstash instances | near-linear up to 6 partitions | 1 ES shard: 9,730 / 9,944 / 8,877 ev/s. 3 ES shards: 11,076 / 6,340 / 5,695 ev/s. Does not scale on one host (see below) | ❌ |
| Freshness, log line written → searchable | < 5 s | **1.37 s** average, **2.27 s** p95 (1,000 shop events; event time has 1 s resolution, so up to 1 s too high) | ✅ |
| Freshness, Filebeat read → searchable | | 0.67 s average, 1.11 s p95 | |
| Detection accuracy (HDFS_v1, block level) | vs published baseline | P = 0.975, R = 0.637, F1 = 0.770 (published PCA: 0.98 / 0.67 / 0.79) | ✅ |
| Detection delay, 5 runs × 5 scenarios | < 90 s | **mean 22 s**, max 75.8 s; per scenario below | ✅ |
| Incident origin, 25 runs | right service | **25 / 25** | ✅ |
| Fault tolerance: Logstash, Spark, Kafka each stopped 30 s mid-replay | 0 lost, 0 duplicated | **200,000 / 200,000** documents each time; Spark's window counts also summed to exactly 200,000 | ✅ |
| Copilot quality, 25 questions scored by hand | ≥ 80% | **22 / 25 = 88%** right cause and real, relevant citations | ✅ |
| Copilot speed | < 5 s; cached < 100 ms | fresh **3.7 s** mean (5 of 7 under 5 s, max 5.8 s); cache hit **8–37 ms** in the backend, 0.07–0.17 s end to end | ✅ |

| Scenario | Mean delay | Min | Max | Origin |
| :--- | :--- | :--- | :--- | :--- |
| `payment-outage` | 12.6 s | 6.0 s | 22.2 s | 5 / 5 `payments` |
| `db-slowdown` | 16.6 s | 12.0 s | 20.2 s | 5 / 5 `orders` |
| `memory-leak` | 60.7 s | 50.9 s | 75.8 s | 5 / 5 `inventory` |
| `service-crash` | 7.0 s | 6.0 s | 8.0 s | 5 / 5 `orders` |
| `faulty-release` | 13.1 s | 10.0 s | 16.8 s | 5 / 5 `inventory` |

**Why it does not scale here.** The mechanism works: with round-robin partitioning, every added Logstash instance takes its share of the 6 partitions (with 3 instances each ran at ~110% CPU instead of one at ~280%). The ceiling is the single host, measured with Metricbeat:

| ES shards | Logstash instances | ev/s | Total CPU (of 1,200%) | Logstash, all instances | Elasticsearch |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | 1 / 2 / 3 | 9,730 / 9,944 / 8,877 | | 283% / 349% / 328% | 260% / 385% / 424% |
| 3 | 1 | 11,076 | 611% | 290% | 233% |
| 3 | 2 | 6,340 | 984% | 463% | 357% |
| 3 | 3 | 5,695 | 1,139% | 587% | 357% |

With one shard per daily index, Elasticsearch indexing caps throughput at ~10,000 ev/s whatever the consumer count. With three shards that cap rises (one instance gains 14%), but the next limit is CPU: each extra Logstash is a whole JVM running all three pipelines, total CPU reaches 95% of the VM with 3 instances, and the containers slow each other down. On one 12-CPU machine the ceiling is the host, not the 6 Kafka partitions; near-linear scaling needs the extra consumers on extra machines (or a Kubernetes cluster, the proposal's optional extension). The logs template now uses 3 shards. With Spark and the RAG indexer also running they compete for the same CPUs and throughput falls to ~4,000 ev/s; they are not on the indexing path and read from Kafka, so pausing them loses nothing: they caught up afterwards.

**Notes.**
- Memory-leak is the slowest to detect by design: heap warnings start 30 s after injection and grow gradually.
- The origin recorded when an incident first opens was right in 20 / 25 runs. In the other 5 a downstream service alerted a few seconds first, and the real origin took over once its own anomaly landed in the same minute.
- The 3 failed copilot answers: two "when did it start?" answers cite only the incident record and no log lines; one question had a false premise (stock *lookups* do not fail, *reservations* do) and the answer cited only INFO lines. Scores: [`copilot_quality.csv`](evaluation/results/copilot_quality.csv).
- Copilot latency is under 5 s when questions are spaced out. Five back-to-back questions hit Groq's free-tier tokens-per-minute limit and took 15–50 s. The free tier also allows 200,000 tokens per day, about 30–35 fresh answers, which is why the semantic cache matters.

**Problems the evaluation found and fixed.**
- After a Docker Desktop restart, files on Windows bind mounts get new inodes, so Filebeat re-shipped every log file (~4M lines). Filebeat now identifies files by a fingerprint of their first 1 KB.
- Filebeat keyed `logs.raw` by source, so each source sat on one partition and extra Logstash instances got nothing to do. Now round-robin over all 6 partitions.
- Filebeat polled idle files every 2–10 s; now 0.25–1 s. Logged → searchable dropped from 2.85 s to 1.37 s average (p95 5.81 s → 2.27 s).
- The semantic cache keyed on each incident's `updated_at`, which changes every few seconds while an incident is open, so it never hit during incidents. It now keys on the incident's services and origin.
- An incident open at shutdown whose Redis record expired (7-day TTL) stayed in `incidents:active` forever; the incident manager now drops such entries on start.

### Earlier milestones

| Milestone | Check | Result |
| :--- | :--- | :--- |
| M1: ingestion | Replayed lines → `logs-*`, replayed twice | 6,000 / 6,000 documents, no duplicates (deterministic document IDs) |
| M1: ingestion | Freshness, log line → searchable in Elasticsearch | ~1.4 s |
| M1: copilot over raw logs | SSH invalid-user question | Answered; every cited IP found in Elasticsearch |
| Weeks 4–5: detection | HDFS block-level anomaly detection (PCA on template counts) | P = 0.975, R = 0.637, F1 = 0.770 (published baseline: 0.98 / 0.67 / 0.79) |
| Weeks 4–5: detection | Drain templates on HDFS | 33 mined vs 29 ground truth |
| Week 6: incidents | `payment-outage` → exactly one incident, origin `payments` | Passed: opened 5 s after injection, closed after `clear` |
| M2: RAG copilot | All 5 chaos scenarios end to end (`run_scenarios.py`) | 5 / 5 right origin, 5 / 5 right cause, all cited log lines exist in Elasticsearch |

M2 run in detail ([`scenarios_20261129T095027Z.json`](evaluation/results/scenarios_20261129T095027Z.json)):

| Scenario | Detection delay | Incident origin | Cited log lines found in ES | Copilot answer time |
| :--- | :--- | :--- | :--- | :--- |
| `payment-outage` | 18.8 s | `payments` ✓ | 15 / 15 | 5.2 s |
| `db-slowdown` | 18.8 s | `orders` ✓ | 30 / 30 | 3.1 s |
| `memory-leak` | 59.6 s | `inventory` ✓ | cites the WARN/FATAL digests | 2.6 s |
| `service-crash` | 6.0 s | `orders` ✓ | 10 / 10 | 36.9 s (one outlier) |
| `faulty-release` | 16.8 s | `inventory` ✓ | 30 / 30 | 3.5 s |

Semantic cache: a repeated or reworded question is answered in ~0.6 s instead of ~3–15 s.

Issues found by the M2 runs and fixed:
- The $z$-score rule fired on normal INFO volume changes (~13 false incidents over a week of traffic); it now only applies to WARN, ERROR and FATAL lines.
- Anomalous windows were learned into the EWMA baseline, which hid repeats of the same failure; they are now excluded.
- A crashing service writes a single FATAL line, too few for any rule, so the gateway was blamed; any FATAL line is now an anomaly.
- The LLM truncated long chunk IDs in citations; chunks now get short names such as `payments ERROR 11-29 09:50`.

Deviations from the proposal: Groq retired its Llama chat models, so the copilot uses `openai/gpt-oss-120b` on Groq. MiniLM runs through fastembed (same all-MiniLM-L6-v2 model, ONNX) instead of PyTorch sentence-transformers. BM25 and kNN results are fused client-side with reciprocal rank fusion.

---

## 📊 Evaluation & Verification Targets

The project is evaluated along the following quantitative dimensions:

- **End-to-End Throughput**: Target $\ge 5{,}000$ events/second sustained on full profile.
- **Horizontal Scalability**: Throughput scaling linearly across 1, 2, and 3 consumers up to Kafka partition limit (6).
- **End-to-End Freshness**: $< 5\text{ s}$ from log generation to availability in Elasticsearch.
- **Detection Delay**: $< 90\text{ s}$ from fault injection to incident creation.
- **Detection Accuracy**: Evaluated on labeled Loghub HDFS dataset ($\text{Precision}$, $\text{Recall}$, $F_1$).
- **Fault Tolerance**: Zero event loss or duplicate documents during container restarts (idempotent Elasticsearch document IDs).
- **Copilot Quality**: $\ge 80\%$ benchmark questions correctly answered with verified citations pointing to real log lines.

---

## 🛠️ Development Milestones

- [x] **Week 1 (Oct 12 - 18)**: Repository scaffold, Docker Compose (Kafka, ES, Kibana, Redis), Loghub data fetch, Replay service.
- [x] **Weeks 2 & 3 (Oct 19 - Nov 1)**: Filebeat shipping, Logstash grok parsing pipelines, index mappings, initial Kibana dashboard. **(M1)**
- [x] **Weeks 4 & 5 (Nov 2 - 15)**: Spark Structured Streaming detection, Drain template miner, windowed $z$-scores, HDFS benchmark.
- [x] **Week 6 (Nov 16 - 22)**: Microservices shop, Locust load generator, chaos injection, Incident Manager.
- [x] **Weeks 7 & 8 (Nov 23 - Dec 6)**: RAG Indexer, embeddings, LangChain RAG pipeline, semantic cache, React chat UI. **(M2, passed Nov 29)**
- [x] **Week 9 (Dec 7 - 13)**: Throughput, freshness, scalability, fault-tolerance and copilot evaluation benchmarks, Metricbeat pipeline health. **(done Dec 9)**
- [ ] **Week 10 (Dec 14 - 18)**: Final report, demo recording, presentation slides.

---

## 📜 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
Loghub datasets are utilized in accordance with their respective academic research licenses.
