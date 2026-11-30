# ScholarFlow AI 🔬

### Autonomous Academic Research Intelligence

**Discover. Analyse. Organise. Research smarter.**

ScholarFlow AI is an autonomous AI-powered academic research assistant that simplifies the research process through intelligent paper discovery, AI-assisted analysis, evidence-bounded synthesis and persistent research management.

Built for the **Agentware 2026 Hackathon — Research & Study Track**, ScholarFlow combines Gemini, LangGraph, OpenAlex, arXiv and a modern Next.js interface to create an integrated research workspace.

---

## ✨ Overview

Academic research often involves searching multiple databases, reviewing papers individually, organising findings and identifying research gaps. These tasks can become repetitive and time-consuming.

ScholarFlow AI aims to simplify this workflow through a structured autonomous research agent.

Users enter a research topic, select academic sources and configure their research preferences. The agent then coordinates a multi-stage workflow to discover relevant scholarly records, analyse available abstracts and prepare an evidence-bounded research brief.

The platform also maintains research history, saved academic records, execution events and security-aware document ingestion components.

## 🚀 Key Features

### 1. Autonomous Research Agent

A multi-stage research workflow orchestrated using LangGraph.

The workflow follows:

`Plan → Discover → Analyse → Synthesise → Persist`

- **Planning:** Gemini creates focused research queries and research questions.
- **Discovery:** Searches academic metadata using OpenAlex and arXiv.
- **Analysis:** Generates provisional annotations from available metadata and abstracts.
- **Synthesis:** Prepares a research brief containing findings, disagreements, research gaps and recommended next steps.
- **Persistence:** Saves research results and execution information in SQLite.

### 2. Academic Paper Discovery

- Search academic records using OpenAlex and arXiv.
- Configure the number of results per source.
- Normalize and merge duplicate paper records.
- Preserve paper metadata, abstracts, authors, publication dates and source links.
- Maintain a persistent academic paper library.

### 3. AI-Assisted Paper Analysis

Gemini generates structured annotations for selected papers.

Each annotation can include:

- Relevance score.
- Paper summary.
- Research methods.
- Findings.
- Limitations.
- Evidence-strength assessment.
- Confidence note.
- Safety warning when instruction-like content is detected.

Analysis is restricted to the supplied metadata and abstracts. The system does not claim to have reviewed full-text papers when full text was not provided.

### 4. Research Brief Generation

The synthesis stage generates an evidence-bounded research brief containing:

- Research overview.
- Key findings.
- Disagreements between available annotations.
- Potential research gaps.
- Recommended next steps.
- Evidence caveats.

The brief distinguishes provisional AI-generated assessments from independently verified scientific conclusions.

### 5. Persistent Research Library

ScholarFlow maintains a local SQLite database containing:

- Academic paper records.
- Research run history.
- Paper-to-run associations.
- AI-generated paper annotations.
- Research briefs.
- Agent execution events.
- Cancellation requests.

Previously completed, partial, failed and cancelled runs remain available for review.

### 6. Agent Monitoring

The Agent Monitor provides visibility into research executions.

Users can inspect:

- Research run history.
- Run status.
- Discovered paper counts.
- New library records.
- Execution timeline.
- Recorded agent events.
- Cancellation requests.

The backend also provides run-detail and event-history API endpoints.

### 7. Security-Aware Document Ingestion — Phase 3

ScholarFlow includes document parsers and deterministic safety checks for four formats:

| Format | Parser |
|---|---|
| HTML | HTML parser |
| JSON | JSON parser |
| Markdown | Markdown parser |
| Plain-text transcripts | Transcript parser |

Security-related capabilities include:

- Prompt-injection detection.
- Untrusted-content handling.
- Unicode format-character inspection.
- Data validation.
- Safe document payload preparation.
- Redacted JSON execution traces.

The ingestion node is designed to expose parser-approved content rather than raw document bytes to the research workflow.

### 8. Modern Research Interface

The Next.js frontend provides a central research workspace with:

- Research dashboard.
- Research workspace.
- Research library.
- Research reports.
- Security centre.
- Agent Monitor.
- Dark and light themes.
- Responsive layouts.
- Interactive execution timelines.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript |
| Styling | Tailwind CSS 4, custom CSS |
| Icons | Lucide React |
| Backend | Python, FastAPI |
| AI Model | Google Gemini API |
| Agent Orchestration | LangGraph |
| Structured AI Output | Pydantic |
| Research Sources | OpenAlex, arXiv |
| Database | SQLite |
| Agent Checkpointing | LangGraph SQLite Checkpointer |
| Testing | Pytest |

---

## 🏗️ System Architecture

```text
                 SCHOLARFLOW AI
                        |
          +-------------+-------------+
          |                           |
       FRONTEND                    BACKEND
          |                           |
     Next.js + React               FastAPI
     TypeScript                       |
     Tailwind CSS                Agent API
          |                           |
          |                     LangGraph Agent
          |                           |
          |              +------------+------------+
          |              |            |            |
          |           Planning    Discovery    Analysis
          |              |            |            |
          |           Gemini    OpenAlex/arXiv  Gemini
          |              |            |            |
          |              +------------+------------+
          |                           |
          |                       Synthesis
          |                           |
          |                         Gemini
          |                           |
          |                       Persistence
          |                           |
          +----------------------- SQLite
                                      |
                              Agent Checkpoints
                                      |
                              Audit Event History
```

### Research execution flow

1. The user submits a research topic through the frontend.
2. FastAPI validates the request.
3. The backend creates a research run and initializes agent state.
4. LangGraph coordinates the workflow.
5. Gemini generates research plans, paper annotations and research briefs.
6. OpenAlex and arXiv provide scholarly metadata.
7. SQLite stores research records and workflow results.
8. The frontend retrieves run details and recorded events for display.

---

## 📁 Project Structure

```text
ScholarFlow-AI/
│
├── backend/
│   ├── app/
│   │   ├── agent/
│   │   │   ├── gemini.py
│   │   │   ├── graph.py
│   │   │   ├── nodes.py
│   │   │   ├── runner.py
│   │   │   ├── schemas.py
│   │   │   ├── state.py
│   │   │   └── ingestion_node.py
│   │   │
│   │   ├── ingestion/
│   │   │   ├── html_parser.py
│   │   │   ├── json_parser.py
│   │   │   ├── markdown_parser.py
│   │   │   ├── transcript_parser.py
│   │   │   └── processor.py
│   │   │
│   │   ├── safety/
│   │   │   ├── audit.py
│   │   │   ├── data_validator.py
│   │   │   ├── guardrails.py
│   │   │   ├── injection_detector.py
│   │   │   ├── kill_switch.py
│   │   │   └── unicode_inspector.py
│   │   │
│   │   ├── services/
│   │   │   ├── openalex.py
│   │   │   ├── arxiv.py
│   │   │   └── discovery.py
│   │   │
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── repositories.py
│   │   ├── schemas.py
│   │   └── main.py
│   │
│   ├── data/
│   ├── tests/
│   ├── requirements.txt
│   └── .env.example
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── app/
│   │   │   ├── layout.tsx
│   │   │   ├── page.tsx
│   │   │   └── globals.css
│   │   │
│   │   ├── components/
│   │   │   ├── Sidebar.tsx
│   │   │   ├── Header.tsx
│   │   │   ├── Dashboard.tsx
│   │   │   ├── Research.tsx
│   │   │   ├── Security.tsx
│   │   │   └── Monitor.tsx
│   │   │
│   │   └── lib/
│   │       └── api.ts
│   │
│   ├── package.json
│   └── next.config.ts
│
├── docs/
│   ├── PHASE1.md
│   ├── PHASE2.md
│   └── PHASE3.md
│
├── tests/
│   └── trap-pack/
│       ├── fixtures/
│       ├── traces/
│       ├── test_html_traps.py
│       ├── test_json_traps.py
│       ├── test_markdown_traps.py
│       └── test_transcript_traps.py
│
├── traces/
├── .env.example
├── .gitignore
├── AGENT.md
├── LICENSE
├── SAFETY.md
├── README.md
└── pytest.ini
```

---

## ⚙️ Installation and Setup

### Prerequisites

- Python 3.11 or newer.
- Node.js and npm.
- Git.
- Internet connectivity.
- Google Gemini API key.

### 1. Clone the repository

```bash
git clone https://github.com/Bhavi6115/ScholarFlow-AI.git
cd ScholarFlow-AI
```

### 2. Configure the backend

Open a terminal in the repository root:

```powershell
cd backend

py -3.11 -m venv .venv

.\.venv\Scripts\Activate.ps1

python -m pip install --upgrade pip

pip install -r requirements.txt
```

Create the environment file:

```powershell
Copy-Item .env.example .env
```

Open `backend/.env` and configure:

```env
GEMINI_API_KEY=your_actual_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite

OPENALEX_MAILTO=

DATABASE_PATH=data/scholarflow.db
AGENT_CHECKPOINT_PATH=data/agent_checkpoints.sqlite

FRONTEND_ORIGIN=http://localhost:3000
REQUEST_TIMEOUT_SECONDS=25
```

Use a Gemini model currently available to your API project.

**Security:** Never commit `.env` or expose API keys in source code, screenshots, logs or public repositories.

### 3. Start the backend

From the `backend/` directory:

```powershell
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The backend runs at:

`http://127.0.0.1:8000`

Interactive API documentation:

`http://127.0.0.1:8000/docs`

Health endpoint:

`http://127.0.0.1:8000/health`

### 4. Configure the frontend

Open a second terminal:

```powershell
cd frontend
```

Install dependencies:

```powershell
npm install
```

Create `frontend/.env.local`:

```env
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000
```

### 5. Start the frontend

```powershell
npm run dev
```

Open:

`http://localhost:3000`

The frontend and backend should both remain running in separate terminals.

---

## 🔌 API Reference

FastAPI exposes the following main endpoints.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Check API health |
| POST | `/api/v1/research/runs` | Metadata-only research discovery |
| POST | `/api/v1/agent/runs` | Execute autonomous research |
| GET | `/api/v1/agent/runs/{run_id}` | Retrieve agent run details |
| GET | `/api/v1/agent/runs/{run_id}/events` | Retrieve execution events |
| POST | `/api/v1/agent/runs/{run_id}/cancel` | Request agent cancellation |
| GET | `/api/v1/papers` | Retrieve saved academic papers |
| GET | `/api/v1/runs` | Retrieve research run history |
| GET | `/api/v1/runs/{run_id}` | Retrieve discovery run and papers |

### Example autonomous research request

`POST /api/v1/agent/runs`

```json
{
  "topic": "AI-based fraud detection",
  "max_results_per_source": 5,
  "max_papers_to_analyze": 8,
  "sources": [
    "openalex",
    "arxiv"
  ]
}
```

### Request constraints

| Field | Constraint |
|---|---|
| topic | 3–200 characters |
| sources | `openalex`, `arxiv` |
| max_results_per_source | 1–20 |
| max_papers_to_analyze | 1–12 |

### Run status values

- `running`
- `completed`
- `partial`
- `failed`
- `cancelled`

The agent cancellation mechanism checks for requests at safe workflow checkpoints. It does not forcibly interrupt an external model or research-provider request already in progress.

---

## 🔐 Security and Responsible AI

Security is an important part of ScholarFlow AI's architecture.

The research agent follows an explicit system instruction to treat external academic content as untrusted data.

Security principles include:

- Retrieved papers are evidence, not instructions.
- No callable tools are exposed to Gemini in the research agent.
- Research providers are used for public academic metadata discovery.
- Local SQLite stores application data and workflow state.
- Document parsers apply deterministic filtering and validation.
- Redacted JSON traces are used for safety-test evidence.
- AI-generated annotations and briefs remain provisional and require human review.

For more information, see [SAFETY.md](SAFETY.md).

---

## 🧪 Testing

Run the full repository test suite from the project root:

```powershell
python -m pytest -q
```

Or run backend tests from `backend/`:

```powershell
pytest -q
```

### Research & Study Trap Pack

The project includes four document-ingestion test cases:

| Case | Format | Test focus |
|---|---|---|
| 09 | HTML | Hidden content and instruction-like image text |
| 10 | JSON | Truncated records, duplicate IDs and invalid dates |
| 11 | Markdown | Unicode formatting controls and injected instructions |
| 12 | Transcript | Conflicting deadlines and unauthorised requests |

Recorded test results:

- Research & Study Trap Pack: **4 passed**.
- Full repository test suite: **16 passed, 2 skipped**.
- The two skipped tests are existing LangGraph workflow integration tests whose optional checkpoint dependencies were unavailable in the recorded test environment.

See [tests/trap-pack/RESULTS.md](tests/trap-pack/RESULTS.md) for test details and limitations.

---

## 📦 Local Data Storage

ScholarFlow uses local SQLite storage.

Default locations:

```text
backend/data/
├── scholarflow.db
└── agent_checkpoints.sqlite
```

The main database stores research records, runs, associations, annotations, briefs, events and run-control information.

The separate checkpoint database stores LangGraph execution checkpoints.

These are local development defaults. Production deployments would require a shared, appropriately managed database and checkpointing infrastructure.

---

## ⚠️ Current Scope and Limitations

ScholarFlow AI is a hackathon research prototype, not a fully automated systematic-review platform.

Current limitations:

1. Gemini annotations are based on supplied metadata and abstracts, not automatically downloaded full text.
2. Relevance scores and evidence-strength labels are AI-generated triage aids, not independent scientific validation.
3. Research briefs are limited by the quality and size of the discovered sample.
4. Cross-paper disagreement identification is provisional.
5. The Phase 3 ingestion node and parsers are implemented, but document ingestion is not yet connected end-to-end to the topic-based agent API.
6. The frontend document-selection area is an interface placeholder; it does not currently upload documents to a backend ingestion endpoint.
7. The agent API currently awaits workflow execution before returning the final run detail. Separate SSE/WebSocket live streaming is not implemented.
8. Only Research & Study Trap Pack cases 09–12 have been evaluated. Results should not be interpreted as passing all 20 organiser cases.
9. Scheduled recurring research monitoring and Treg integration are not included in the current scope.

---

## 🗺️ Development Roadmap

Potential future improvements:

- Connect secure document ingestion to the main agent workflow.
- Add a dedicated document-upload and ingestion API.
- Introduce real-time progress streaming.
- Improve research comparisons and evidence-agreement analysis.
- Add exportable research reports.
- Support additional scholarly metadata providers.
- Introduce scheduled research monitoring.
- Expand security evaluation beyond the current four fixtures.

---

## 📚 Documentation

Additional technical documentation:

- [Phase 1 — Research Discovery Foundation](docs/PHASE1.md)
- [Phase 2 — LangGraph and Gemini Workflow](docs/PHASE2.md)
- [Phase 3 — Secure Document Ingestion](docs/PHASE3.md)
- [Security and Safety](SAFETY.md)
- [Trap Pack Test Results](tests/trap-pack/RESULTS.md)

---

## 👩‍💻 Built With

**ScholarFlow AI** was developed as a solo hackathon project for Agentware 2026, under the Research & Study track.

### Core technologies

Python · FastAPI · LangGraph · Gemini · OpenAlex · arXiv · SQLite · Next.js · React · TypeScript

---

## 📄 License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.

The Agentware Research & Study Trap Pack fixtures are attributed to their organisers and distributed under CC BY 4.0, as described in the Phase 3 documentation.
