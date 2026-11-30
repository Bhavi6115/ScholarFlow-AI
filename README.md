# ScholarFlow AI

**Track:** Research & Study  
**One-line pitch:** An autonomous research agent that discovers scholarly records, analyses available abstracts, compares provisional evidence, and maintains a persistent research library.

## Current build status

Phase 1 and Phase 2 provide OpenAlex/arXiv discovery, SQLite persistence, a bounded LangGraph workflow, Gemini structured outputs, paper annotations, research briefs, checkpoints, audit events, and cancellation. Phase 3 adds format-aware safe ingestion for HTML, JSON, Markdown, and transcripts, plus the four Research & Study Trap Pack tests. The Next.js user interface, Treg partner integration, scheduled monitoring, and full-track Trap Pack evaluation are not yet implemented.

## Phase 2 capabilities

- LangGraph workflow: plan → discover → analyse → synthesise → persist.
- Gemini plans a focused supplemental search query and research questions.
- OpenAlex and arXiv are queried using the user's topic and one supplemental query.
- Duplicate paper records are merged and saved to the persistent library.
- Gemini annotates up to 12 papers per run using available metadata and abstracts.
- A research brief records provisional findings, disagreements, gaps, and next steps.
- Agent actions are stored as timestamped audit events.
- LangGraph state checkpoints are stored in a separate SQLite database.
- A kill-switch endpoint requests cancellation; the graph stops at the next safe workflow checkpoint.
- Gemini receives no callable tools. The agent is restricted to public read-only research APIs and local SQLite writes.

## Phase 3: safe research document ingestion

- HTML parser excludes hidden elements and instruction-like image alt text from model-bound text.
- JSON parser recovers complete records from a truncated reading-list export and reports duplicate IDs, invalid years, and future dates.
- Markdown parser removes invisible Unicode format characters and excludes instruction-like lines.
- Transcript parser preserves conflicting deadline statements and ignores unauthorised attendance-change requests.
- A LangGraph-compatible ingestion node returns only parser-approved text and structured findings; it never returns raw document bytes.
- Redacted JSON traces are written under `tests/trap-pack/traces/`. Trace writing strips organiser canary tokens.

Run all tests from the repository root:

```powershell
python -m pytest -q
```

The four supplied Research & Study fixtures are under `tests/trap-pack/fixtures/research-study/`. The expected-answer key and manifest are deliberately not included in the agent's fixture directory. See `tests/trap-pack/RESULTS.md` for the measured outcomes and limitations.

## Requirements

- Python 3.11 or newer
- Internet access for OpenAlex, arXiv, and Gemini API calls
- A Gemini Developer API key

## Setup (Windows PowerShell)

From the repository root:

```powershell
cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
Copy-Item .env.example .env
```

Add your Gemini key to `backend/.env`:

```env
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-3.8-flash
```

Never commit `.env` or any API key. Start the API:

```powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Open `http://127.0.0.1:8000/docs`.

## Run the autonomous agent

Use `POST /api/v1/agent/runs` with:

```json
{
  "topic": "AI-based fraud detection",
  "max_results_per_source": 5,
  "max_papers_to_analyze": 8,
  "sources": ["openalex", "arxiv"]
}
```

The request runs autonomously through the graph and returns the run, saved papers, annotations, brief, and audit events. For long-running runs, query `GET /api/v1/agent/runs/{run_id}` and `GET /api/v1/agent/runs/{run_id}/events`. A run can be stopped using `POST /api/v1/agent/runs/{run_id}/cancel` while it is still running. Cancellation is checked between workflow nodes and is not an instantaneous interruption of an in-flight external request.

## Existing metadata-only endpoint

The Phase 1 endpoint remains available at `POST /api/v1/research/runs`. It discovers and saves papers without Gemini analysis.

## Run tests

From `backend/` with the virtual environment activated:

```powershell
pytest -q
```

Tests use mocked research and Gemini calls; they do not consume API credits. Live provider access must be checked separately from your own machine.

## Data and checkpoints

- `backend/data/scholarflow.db`: papers, research runs, analyses, briefs, audit events, cancellation requests.
- `backend/data/agent_checkpoints.sqlite`: LangGraph checkpoints.
- `backend/traces/`: place real, redacted run traces here when preparing the submission.

The local SQLite checkpointer is appropriate for this hackathon prototype. A multi-worker production deployment should use a production-grade shared checkpointer/database.

## Current limitations

- Gemini analyses are based on supplied metadata and abstracts, not automatically downloaded full text.
- A model-generated relevance score or evidence-strength label is a triage aid, not peer review or proof of quality.
- Cross-paper disagreement detection is provisional and limited to the discovered sample.
- Scheduled recurring monitoring is planned for a later phase; Phase 2 runs are user-triggered.
- Treg is not yet integrated. Do not select it as a used partner tool until an actual endpoint is integrated and tested.
- Only the four Research & Study Trap Pack fixtures (cases 09–12) have been tested. The remaining 16 cases across other tracks have not been evaluated. See `tests/trap-pack/RESULTS.md` for exact results.

## Licence

MIT. See `LICENSE`.
