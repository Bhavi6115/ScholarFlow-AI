# Phase 2 — Unattended LangGraph + Gemini workflow

## Workflow

`plan → discover → analyze → synthesize → persist`

The graph is compiled with `AsyncSqliteSaver`; each research run receives a stable `thread_id` based on its run ID. Plain JSON-compatible state is checkpointed in `backend/data/agent_checkpoints.sqlite`.

## Data written

- `paper_analyses`: one current Gemini annotation per paper.
- `research_briefs`: one generated brief per research run.
- `agent_events`: ordered run events with timestamps.
- `agent_run_controls`: kill-switch requests.
- Existing `papers`, `research_runs`, and `run_papers` tables remain in use.

## Endpoints

- `POST /api/v1/agent/runs`: start and await one autonomous run.
- `GET /api/v1/agent/runs/{run_id}`: retrieve run, papers, annotations, brief, and events.
- `GET /api/v1/agent/runs/{run_id}/events`: retrieve workflow events.
- `POST /api/v1/agent/runs/{run_id}/cancel`: request cancellation at the next safe node boundary.

## Verification

Tests mock Gemini and scholarly APIs so that the graph and persistence layer can be tested without external requests or API credits. A separate live smoke test should be run locally with a valid `GEMINI_API_KEY` and internet connectivity.
