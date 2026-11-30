# Phase 1: Research discovery foundation

Phase 1 creates a new backend from scratch. It can search OpenAlex and arXiv, normalize results, deduplicate them, and persist records and run history in SQLite.

## Done when

1. `GET /health` returns `status: ok`.
2. `POST /api/v1/research/runs` returns at least one real result for a sufficiently broad topic, provided a provider returns matching papers.
3. The same topic can be run again without creating duplicate DOI/arXiv records.
4. `GET /api/v1/papers` returns saved records after the server is restarted.
5. `pytest -q` passes.

## Not included yet

Gemini calls, LangGraph, scheduled monitoring, evidence synthesis, kill switch, and frontend UI belong to later phases.
