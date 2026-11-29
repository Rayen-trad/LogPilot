# LogPilot Copilot

Adapted from Elastic's [chatbot-rag-app](https://github.com/elastic/elasticsearch-labs/tree/main/example-apps/chatbot-rag-app)
(Apache-2.0, see `LICENSE-elastic-example`; upstream commit in `.upstream-commit`).

Changes from upstream (M2):
- `api/chat.py`: ELSER retrieval replaced by hybrid search over the RAG indexer's `rag-chunks-*`
  (BM25 on `text` + kNN on 384-dim all-MiniLM-L6-v2 vectors, merged client-side with reciprocal rank fusion),
  a time filter parsed from the question ("last 15 minutes"), the open incidents from Redis
  (`incidents:active`) always added to the context, and incidents named in the question (`INC-0007`).
- Semantic cache in Redis (`cache:q:*`, 5 min): a new question whose embedding has cosine >= 0.95 with a
  cached one returns the cached answer without calling the LLM. Entries store a fingerprint of the open
  incidents and miss as soon as one opens, changes or closes.
- Citations open Kibana Discover on the exact cited log lines (digest chunks keep their sample lines' ES IDs).
  Each chunk gets a short citation name (`payments ERROR 11-29 14:49 c988aa`, `INC-0020`): the LLM truncated
  the long chunk IDs, which silently broke the UI's exact-name citation matching.
- Every incident in the context brings its own WARN/ERROR/FATAL digests, so answers can quote real lines
  (without this the LLM cited only the incident record).
- `GET /api/incidents` + "Summarize INC-xxxx" buttons in the UI (`frontend/src/App.tsx`) that ask for a postmortem.
- `api/templates/rag_prompt.txt`: evidence-only, must cite chunk names, must say when evidence is insufficient.
- `api/elasticsearch_client.py`: allows an unauthenticated local cluster.
- LLM: Groq via the existing `openai` integration (`OPENAI_BASE_URL` = Groq's OpenAI-compatible endpoint).
- Query embeddings use fastembed (ONNX build of the same MiniLM model) instead of PyTorch sentence-transformers,
  to keep the image small and CPU-fast; installed and model baked in by the `Dockerfile`.

Run: `docker compose up -d copilot`, then open http://localhost:4000.
