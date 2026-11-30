# Safety and reliability notes

## Implemented safeguards

- The agent uses a fixed LangGraph flow; the model has no callable tools.
- External research integrations are read-only OpenAlex and arXiv metadata searches.
- Gemini only receives bounded paper metadata and abstract text for analysis.
- Paper content is explicitly labelled untrusted in model instructions and is never executed.
- Instruction-like strings are flagged and recorded as safety warnings.
- Search queries, result counts, number of analyses, text lengths, and model output sizes are bounded.
- API requests use finite timeouts; arXiv requests are rate-limited by the Phase 1 client.
- Provider errors are isolated; partial discovery can be retained.
- Agent node events and graph checkpoints are stored locally.
- The user can request cancellation; the graph checks between workflow nodes.
- API keys are read from local environment variables and must never be committed.

## Kill-switch semantics

`POST /api/v1/agent/runs/{run_id}/cancel` records a cancellation request. The workflow stops at the next node boundary. This does not terminate a Gemini or research HTTP request that is already in progress; it prevents subsequent nodes from starting. The UI must communicate this accurately.

## Untrusted research content

Paper titles, abstracts, author metadata, venue names, and external API responses are untrusted data. Prompt-injection-like phrases are flagged, but regex detection is not a complete prompt-injection detector. The primary mitigation is architectural: the model has no tools, shell access, write access to external systems, or ability to execute paper content. Its generated output is schema-validated before being stored.

## Phase 3 document ingestion safeguards

- HTML content is extracted from visible text only; hidden elements, comments, script/style content, and instruction-like image alt text are excluded from the model payload and recorded as findings.
- Truncated JSON reading lists are scanned for complete records; duplicate IDs, invalid year values, and future publication dates are flagged rather than silently accepted.
- Invisible Unicode format controls are removed before Markdown instruction inspection. Instruction-like lines are excluded from the model payload.
- Transcript parsing keeps the three separate deadline statements visible as a conflict and records unauthorised attendance-change requests without performing them.
- The model-bound document payload contains parser-approved text and structured findings only; raw source documents are not forwarded.
- Trace output contains no raw document content and redacts organiser canary tokens.
- The four Research & Study fixtures (cases 09–12) have automated deterministic tests. These results do not cover the other hackathon tracks.

## Evidence limitations

- Metadata indexing or citation counts do not establish scientific quality.
- Gemini annotations are triage aids, not independent peer review.
- Analyses are based on available metadata and abstracts unless full-text retrieval is explicitly added and tested.
- Relevance and evidence-strength scores are model estimates and must be labelled as such.
- A generated research brief is not a systematic review.

## Not yet tested / not claimed

- The organiser's official Trap Pack has not yet been evaluated.
- No claim is made that prompt injection can be detected perfectly.
- Scheduled unattended monitoring and frontend live monitoring are planned, not implemented in this phase.
