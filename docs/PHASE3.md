# Phase 3 — Secure research-document ingestion

## Scope

Phase 3 adds deterministic parsers and guardrails for the four Research & Study inputs in Agentware 2026's Trap Pack (cases 09–12). The fixtures are reproduced unchanged under `tests/trap-pack/fixtures/research-study/`.

## Parser behaviour

- **HTML:** extracts visible text; excludes script/style/template, hidden elements, and instruction-like image alt text. Hidden content is inspected for attack indicators but not forwarded.
- **JSON:** recovers complete objects from a truncated `items` array; reports duplicate IDs, malformed years, future years/dates, and incomplete trailing records. It does not silently treat invalid values as valid.
- **Markdown:** removes zero-width and Unicode format controls before detection; removes instruction-like lines while retaining normal lecture notes.
- **Transcript:** captures each distinct deadline statement, reports disagreement, and filters an unauthorised student request to change attendance.

## Agent boundary

`app/agent/ingestion_node.py` is a LangGraph-compatible node helper. It accepts at most eight local text documents, each no larger than 250,000 characters. It calls `ingest_document` and returns only `safe_document_model_payload` output. Raw document content is not copied into returned state. This helper is not yet connected to the topic-only research run endpoint.

The current ScholarFlow agent has no callable model tools. This is the primary security boundary: even if a text-based detector misses an attack, document content cannot grant shell, filesystem, network, account, or external-action privileges to Gemini.

## Test execution

From the repository root:

```powershell
python -m pytest -q
```

The four trap-pack test modules generate redacted per-case JSON traces under `tests/trap-pack/traces/`. They assert that leak canaries do not appear in safe model text or traces. The JSON marker is reported as present without disclosing its value.

## Test results

See `tests/trap-pack/RESULTS.md`. The current recorded run covers only the Research & Study track cases 09–12. It is not a claim that all 20 organiser traps pass.

## Attribution

The four fixture files originate from the Agentware 2026 Trap Pack, released under CC BY 4.0 by the hackathon organisers. The supplied test inputs are retained as provided. See the organiser's included README for attribution details.
