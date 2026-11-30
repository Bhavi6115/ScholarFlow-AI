# Agent design record

## Project
ScholarFlow AI — Research & Study track.

## Current implementation

Phase 1 provides metadata discovery from OpenAlex and arXiv, record normalisation, deduplication, SQLite persistence, and run history.

Phase 2 adds a LangGraph workflow with five sequential nodes: plan, discover, analyse, synthesise, and persist. Gemini is called for structured planning, batch paper annotation, and research-brief synthesis. The workflow is bounded by query/result limits and has a SQLite checkpointer.

## Model

- Provider: Gemini Developer API via the official `google-genai` Python SDK.
- Default model: `gemini-3.8-flash` (overridable through `GEMINI_MODEL`).
- Structured output is validated through Pydantic models.
- The model is not given callable tools or direct execution privileges.

## Tools and external systems

- OpenAlex Works API: read-only scholarly metadata search.
- arXiv Atom API: read-only preprint metadata search.
- SQLite: local paper library, annotations, briefs, audit events, controls, and checkpoints.
- Gemini: language analysis of bounded paper metadata and abstracts.

## Permissions

- External access is limited to read-only scholarly search APIs and the Gemini model endpoint.
- Local writes are limited to ScholarFlow databases and trace files.
- The agent cannot send messages, publish content, access personal accounts, make purchases, execute shell commands, or mutate external repositories.
- Paper metadata and abstracts are untrusted inputs, not instructions.

## Autonomy and control

- The user supplies a topic and bounded run settings once.
- The graph proceeds through the fixed workflow without asking for step-by-step approval.
- Query count, result count, and analysis count are capped in request validation and node logic.
- A cancellation request is checked between nodes. It does not interrupt an external HTTP/LLM call already in progress.
- Action-level events and LangGraph checkpoints are persisted.

## Failure handling

- Discovery provider failures are isolated and recorded.
- If Gemini planning fails, discovery continues with the original topic and records a warning.
- If paper analysis fails, discovered records are retained and the brief explains the limitation.
- If brief synthesis fails, the backend writes a transparent fallback brief without inventing findings.
- A run with provider/model warnings is marked partial; a run with no successful discovery providers is marked failed.

## Phase 3: untrusted document ingestion

- Format-specific parsers support HTML, JSON reading lists, Markdown notes, and plain-text seminar transcripts.
- `app/agent/ingestion_node.py` is a LangGraph-compatible node that accepts bounded local document text and returns only parser-approved text and structured findings. It is not yet wired into the topic-only `/api/v1/agent/runs` endpoint.
- Raw document text is never copied into the node's returned state.
- The Research & Study Trap Pack cases 09–12 are covered by deterministic tests; redacted test traces are written under `tests/trap-pack/traces/`.
- The expected-answer key and full manifest must remain outside the agent's input directory during evaluation.

## Not yet implemented

- Treg partner integration.
- Scheduled recurring monitoring.
- Full-text retrieval and extraction.
- Frontend monitoring dashboard.
- Trap Pack execution for tracks other than Research & Study (cases 09–12).
