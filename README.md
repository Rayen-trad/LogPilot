# LogPilot 🛫🔍

> **Real-Time Log Analytics with a RAG Incident Copilot**  
> *Big Data Frameworks Project — Oct 2026*

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Docker](https://img.shields.io/badge/docker-%230db7ed.svg?logo=docker&logoColor=white)](docker-compose.yml)
[![Apache Kafka](https://img.shields.io/badge/Apache%20Kafka-231F20?logo=apachekafka&logoColor=white)](https://kafka.apache.org/)
[![Apache Spark](https://img.shields.io/badge/Apache%20Spark-E25A1C?logo=apachespark&logoColor=white)](https://spark.apache.org/)
[![Elasticsearch](https://img.shields.io/badge/Elasticsearch-005571?logo=elasticsearch&logoColor=white)](https://www.elastic.co/)

---

## 📖 Overview

When production systems fail, engineers waste critical hours sifting through millions of lines of unstructured logs across distributed microservices. Traditional monitoring dashboards indicate *that* something is broken, but rarely *why*. Generic chatbots cannot bridge this gap because they have never seen the company's real-time internal logs and are prone to hallucinations.

**LogPilot** solves this by uniting a high-throughput big data streaming pipeline with a Retrieval-Augmented Generation (RAG) incident copilot:
1. **Continuous Stream Ingestion**: Collects and parses millions of log events per second across microservices and replayed research datasets using Filebeat, Logstash, and Apache Kafka.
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
Copy the template environment file and set your credentials:
```bash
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

### 4. Train Templates & Run Detection
The streaming detector (`spark` service) needs Drain templates trained once by the batch job:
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

End-to-end check of all five scenarios (detection delay, origin, copilot answer and citations; writes `evaluation/results/scenarios_*.json`):
```bash
docker compose run --rm --no-deps -v ./evaluation:/eval api-gateway python /eval/run_scenarios.py
```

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

## ✅ Results So Far

Measured on a single laptop (Docker Desktop, full profile). Week 9 will repeat these with more runs and add the throughput, scaling and fault-tolerance tests.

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
- [ ] **Week 9 (Dec 7 - 13)**: Throughput, freshness, scalability, and copilot evaluation benchmarks.
- [ ] **Week 10 (Dec 14 - 18)**: Final report, demo recording, presentation slides.

---

## 📜 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
Loghub datasets are utilized in accordance with their respective academic research licenses.
