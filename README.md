# ScholarFlow AI 🔬

### Autonomous Academic Research Intelligence

**Discover. Analyse. Organise. Research smarter.**

ScholarFlow AI is an autonomous AI-powered academic research assistant that simplifies the research process through intelligent paper discovery, AI-assisted analysis, evidence-bounded synthesis and persistent research management.

Originally built for the **Agentware 2026 Hackathon — Research & Study Track**, ScholarFlow has evolved into an integrated research workspace combining Gemini, LangGraph, OpenAlex, arXiv and a modern Next.js interface.

The project continues to expand beyond its hackathon foundation, bringing academic discovery, full-text paper investigation, research comparison and evidence tracking into one connected platform.

---

## ✨ Overview

Academic research involves more than finding papers. Researchers need to understand existing literature, investigate individual studies, organise findings, identify differences between approaches and recognise gaps in available evidence.

These activities often require switching between multiple tools and manually organising information.

**ScholarFlow AI aims to bring these activities together in one workspace.**

Users can submit a research question, discover relevant academic literature, analyse available research information, upload their own documents, compare studies and maintain a persistent research record.

Unlike a conventional paper summariser, ScholarFlow is designed around a connected research workflow.

---

## 🚀 Key Features

### 1. Autonomous Research Discovery

Explore academic literature using an AI-assisted, multi-stage research workflow orchestrated through LangGraph.

Users can:

- Submit a research topic or question.
- Select academic research sources.
- Configure the number of results to discover.
- Choose how many papers to analyse.
- Monitor research execution.
- Review discovered literature and generated research reports.

**Research workflow:**

`Plan → Discover → Analyse → Synthesise → Snapshot Evidence → Persist`

The workflow uses Gemini for research planning, structured analysis and synthesis, while OpenAlex and arXiv provide scholarly metadata.

### 2. Academic Literature Discovery

Discover relevant academic records through integrated research sources.

- OpenAlex academic literature discovery.
- arXiv research paper discovery.
- Configurable retrieval limits.
- Duplicate record handling.
- Author, publication date, abstract and source metadata.
- Centralised research library.

Discovered papers are linked to their research runs so users can revisit the literature collected during an investigation.

### 3. AI-Assisted Research Paper Analysis

ScholarFlow generates structured, AI-assisted annotations for selected discovered papers.

Analysis can include:

- Relevance assessment.
- Research summary.
- Methodology.
- Key findings.
- Limitations.
- Evidence strength.
- Confidence notes.
- Safety warnings.

Discovered-paper analysis is limited to the information supplied to the model, which may include metadata and abstracts. It does not imply that the complete original publication was independently reviewed.

### 4. Upload and Investigate Research Papers

Users can upload their own academic documents and investigate their contents.

**Supported formats:**

| Format | Capability |
|---|---|
| PDF | Text extraction and investigation |
| DOCX | Word document text extraction and investigation |

Features include:

- Document upload with a 20 MB upload limit.
- PDF and DOCX text extraction.
- Structured investigation of extracted document content.
- Saved paper investigation results.
- Research summaries and findings.
- Methodology and dataset identification.
- Contributions and limitations.
- Evidence and references.
- Individual investigation deletion.

The upload pipeline checks document structure and extracts selectable text. Scanned PDFs without selectable text are not automatically processed through OCR.

### 5. Research Paper Comparison

Compare previously analysed research papers through saved comparison workflows.

ScholarFlow supports:

**Discovered Paper vs Discovered Paper**

Compare existing analysed academic papers across their research summaries, methodologies, findings, limitations and contributions.

**Uploaded Paper vs Uploaded Paper**

Compare two uploaded documents using their saved full-text investigations.

**Uploaded Paper vs Discovered Paper**

Compare an uploaded paper investigation against an analysed paper discovered through OpenAlex or arXiv.

Comparison outputs can include:

- Executive summaries.
- Similarities.
- Key differences.
- Complementary aspects.
- Evidence gaps.
- Supporting evidence references.
- Cautious conclusions.

Comparisons use the available saved analysis data rather than claiming a fresh full-text review of every original publication.

Saved comparisons can be reopened and deleted independently of the underlying paper records.

### 6. Evidence Drift Tracking

**Track how available supporting evidence changes across research investigations.**

Evidence Drift helps users revisit a research topic and compare previously recorded claims with evidence collected during later investigations.

The workflow includes:

- Research claim extraction.
- Evidence snapshot persistence.
- Supporting quotation tracking.
- Conservative claim matching.
- Comparison between earlier and later research runs.
- Identification of newly available supporting or contradicting evidence.
- Evidence change explanations.
- Saved comparison reports.

Possible evidence classifications include:

- Strengthened.
- Weakened.
- Conflicted.
- Unchanged.
- New evidence.
- Insufficient evidence.

Evidence Drift uses verified passages from the available research material, including abstracts. It does not establish scientific truth or treat missing evidence as proof that a claim is false.

### 7. Persistent Research Library

ScholarFlow maintains a central library of discovered and uploaded academic records.

Users can:

- Browse saved academic papers.
- Revisit uploaded documents.
- Access saved investigations.
- Open research records.
- Remove individual papers.
- Manage uploaded documents independently from their library visibility.

The library orders recently updated records first, making recent research easier to find.

### 8. Saved Research Reports

Completed investigations remain accessible through a dedicated report workspace.

Users can:

- Browse previous research runs.
- Search saved investigations.
- Open detailed research reports.
- Review collected literature.
- Examine AI-generated analysis.
- Access research briefs.
- Export reports through the browser's print functionality.

Reports retain their research context rather than presenting isolated AI-generated responses.

### 9. Research Monitoring and Cancellation

The research workspace provides visibility into agent execution.

Users can review:

- Research execution stages.
- Run status.
- Discovered paper counts.
- Execution events.
- Research progress.
- Saved results.

A cancellation mechanism allows users to request that an active agent stop at its next safe workflow checkpoint.

### 10. Document Safety and Responsible AI

ScholarFlow incorporates security-aware research ingestion and evidence handling.

The architecture includes:

- Untrusted document-content handling.
- Prompt-injection detection.
- Input validation.
- Unicode inspection.
- Document parsing and validation.
- Safety-aware agent instructions.
- Execution-event recording.
- Evidence quotation validation in cross-source comparisons.

External research content is treated as data rather than as instructions for the AI system.

AI-generated conclusions and annotations remain subject to human review.

---

## 🏗️ System Architecture

ScholarFlow uses a modular architecture consisting of a Next.js frontend and a Python FastAPI backend.

```mermaid
flowchart TD
    A["Researcher"] --> B["Next.js Frontend"]
    B --> C["FastAPI Backend"]

    C --> D["LangGraph Research Agent"]

    D --> E["Research Planning"]
    E --> F["Literature Discovery"]
    F --> G["Paper Analysis"]
    G --> H["Research Synthesis"]
    H --> I["Evidence Snapshot"]
    I --> J["Persistence"]

    F --> K["OpenAlex"]
    F --> L["arXiv"]
    E --> M["Gemini API"]
    G --> M
    H --> M

    C --> N["Research Services"]
    N --> O["Document Investigation"]
    N --> P["Paper Comparisons"]
    N --> Q["Evidence Drift"]

    J --> R["Supabase PostgreSQL"]
    C --> S["Supabase Private Storage"]

    R --> B
    S --> C
```

### Research execution lifecycle

1. A researcher submits a topic through the frontend.
2. FastAPI validates the research request.
3. A research run is created and agent state is initialised.
4. LangGraph coordinates the research workflow.
5. Academic records are retrieved from OpenAlex and arXiv.
6. Gemini generates structured research annotations and summaries.
7. Evidence snapshots are created where eligible information is available.
8. Research records, reports and execution state are persisted.
9. The frontend displays the resulting research workspace.

---

## 🛠️ Technology Stack

| Layer | Technology |
|---|---|
| Frontend Framework | Next.js 16 |
| UI Library | React 19 |
| Programming Language | TypeScript |
| Styling | Tailwind CSS 4, Custom CSS |
| Icons | Lucide React |
| Backend Framework | Python, FastAPI |
| AI Model | Google Gemini API |
| Agent Orchestration | LangGraph |
| Data Validation | Pydantic |
| Research Discovery | OpenAlex, arXiv |
| Production Database | Supabase PostgreSQL |
| Database Connectivity | Psycopg 3 |
| Document Storage | Supabase Storage |
| HTTP Client | HTTPX |
| PDF Processing | pypdf |
| DOCX Processing | python-docx |
| Agent Checkpointing | LangGraph PostgreSQL Checkpointer |
| Testing | Pytest |

**Persistence architecture**

- PostgreSQL stores application records and research history when `DATABASE_URL` is configured.
- LangGraph uses PostgreSQL checkpoint persistence in PostgreSQL mode.
- Supabase Storage holds uploaded document binaries in a private bucket when configured.
- SQLite and local document storage remain available for local development.

---

## 📂 Project Structure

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
│   │   │   ├── state.py
│   │   │   └── ingestion_node.py
│   │   │
│   │   ├── comparison/
│   │   │   ├── repository.py
│   │   │   └── routes.py
│   │   │
│   │   ├── drift/
│   │   │   ├── agent_node.py
│   │   │   ├── extraction.py
│   │   │   ├── repository.py
│   │   │   ├── routes.py
│   │   │   └── service.py
│   │   │
│   │   ├── investigation/
│   │   │   ├── routes.py
│   │   │   └── delete_routes.py
│   │   │
│   │   ├── ingestion/
│   │   ├── safety/
│   │   ├── services/
│   │   │   ├── discovery.py
│   │   │   ├── document_upload.py
│   │   │   ├── paper_investigation.py
│   │   │   └── uploaded_discovered_comparison.py
│   │   │
│   │   ├── uploads/
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── repositories.py
│   │   ├── storage.py
│   │   └── main.py
│   │
│   ├── tests/
│   ├── requirements.txt
│   └── migrate_sqlite_to_supabase.py
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── app/
│   │   ├── components/
│   │   │   ├── Dashboard.tsx
│   │   │   ├── Research.tsx
│   │   │   ├── SavedReports.tsx
│   │   │   ├── EvidenceDrift.tsx
│   │   │   ├── UploadedDiscoveredComparison.tsx
│   │   │   ├── Security.tsx
│   │   │   └── Sidebar.tsx
│   │   │
│   │   └── lib/
│   │       └── api.ts
│   │
│   ├── package.json
│   └── next.config.ts
│
├── backups/
├── .gitignore
├── LICENSE
└── README.md
```

---

## ⚙️ Installation and Local Setup

### Prerequisites

- Python 3.11 or newer.
- Node.js and npm.
- Git.
- Google Gemini API key.
- Supabase project for PostgreSQL and hosted document storage when using the production persistence configuration.

### 1. Clone the repository

```powershell
git clone https://github.com/Bhavi6115/ScholarFlow-AI.git

cd ScholarFlow-AI
```

### 2. Set up the backend

Create and activate a Python virtual environment:

```powershell
cd backend

py -3.12 -m venv .venv

.\.venv\Scripts\Activate.ps1
```

Install dependencies:

```powershell
python -m pip install --upgrade pip

pip install -r requirements.txt

pip install python-docx
```

Create the backend environment file:

```powershell
New-Item -ItemType File -Path .env -Force
```

Add the following configuration to `backend/.env`:

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=your_available_gemini_model

OPENALEX_MAILTO=
REQUEST_TIMEOUT_SECONDS=25

FRONTEND_ORIGIN=http://localhost:3000

DATABASE_PATH=data/scholarflow.db
AGENT_CHECKPOINT_PATH=data/agent_checkpoints.sqlite
```

The above configuration uses the local SQLite fallback when `DATABASE_URL` is not set.

### 3. Configure Supabase PostgreSQL and Storage

For Supabase-backed persistence, add the following additional variables to `backend/.env`:

```env
DATABASE_URL=your_supabase_postgresql_connection_string

SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co

SUPABASE_SERVICE_ROLE_KEY=your_server_side_secret_key

SUPABASE_STORAGE_BUCKET=research-documents
```

Configure the Supabase project with:

- PostgreSQL database access.
- A private Storage bucket named `research-documents`.
- PDF and DOCX upload support.
- A suitable file-size limit.

The backend uses its server-side storage credentials to access uploaded document objects.

**Never expose the Supabase service-role/secret key through frontend environment variables or commit it to GitHub.**

### 4. Start the backend

From the `backend/` directory:

```powershell
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Backend URL:

```text
http://127.0.0.1:8000
```

Interactive API documentation:

```text
http://127.0.0.1:8000/docs
```

Health endpoint:

```text
http://127.0.0.1:8000/health
```

### 5. Set up the frontend

Open a second terminal:

```powershell
cd frontend

npm install
```

Create the frontend environment file:

```powershell
New-Item -ItemType File -Path .env.local -Force
```

Configure `frontend/.env.local`:

```env
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000
```

### 6. Start the frontend

```powershell
npm run dev
```

Open the application:

```text
http://localhost:3000
```

The backend and frontend should run in separate terminals during local development.

---

## 🔌 API Reference

ScholarFlow exposes REST endpoints through FastAPI.

### Research and Agent APIs

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | API health check |
| POST | `/api/v1/agent/runs` | Start autonomous research |
| GET | `/api/v1/agent/runs/{run_id}` | Retrieve agent run details |
| GET | `/api/v1/agent/runs/{run_id}/events` | Retrieve execution events |
| POST | `/api/v1/agent/runs/{run_id}/cancel` | Request run cancellation |
| GET | `/api/v1/runs` | Retrieve research history |
| GET | `/api/v1/runs/{run_id}` | Retrieve research run details |

### Paper and Document APIs

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/v1/papers` | Retrieve research library |
| POST | `/api/v1/papers/upload` | Upload a PDF or DOCX |
| GET | `/api/v1/papers/{paper_id}/document` | Retrieve uploaded document |
| POST | `/api/v1/papers/{paper_id}/investigate` | Investigate uploaded paper |
| GET | `/api/v1/papers/{paper_id}/investigation` | Retrieve saved investigation |
| GET | `/api/v1/papers/{paper_id}/investigation/status` | Check investigation status |
| DELETE | `/api/v1/papers/{paper_id}/investigation` | Delete saved investigation |
| DELETE | `/api/v1/papers/{paper_id}` | Remove paper from library |

### Research Comparison APIs

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/v1/comparisons` | List saved paper comparisons |
| POST | `/api/v1/comparisons` | Create a paper comparison |
| GET | `/api/v1/comparisons/{comparison_id}` | Retrieve saved comparison |
| DELETE | `/api/v1/comparisons/{comparison_id}` | Delete saved comparison |
| GET | `/api/v1/mixed-comparisons/options` | Retrieve eligible paper options |
| POST | `/api/v1/mixed-comparisons` | Create uploaded-versus-discovered comparison |
| GET | `/api/v1/mixed-comparisons` | List saved cross-source comparisons |
| GET | `/api/v1/mixed-comparisons/{comparison_id}` | Retrieve saved cross-source comparison |
| DELETE | `/api/v1/mixed-comparisons/{comparison_id}` | Delete saved cross-source comparison |

### Evidence Drift APIs

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/v1/drift/reports` | List saved evidence reports |
| GET | `/api/v1/drift/reports/{report_id}` | Retrieve an evidence report |
| POST | `/api/v1/drift/compare/{run_id}` | Compare a completed research run |
| GET | `/api/v1/drift/claims` | Retrieve historical claim snapshots |
| GET | `/api/v1/drift/claims/{claim_id}` | Retrieve claim details and evidence |

---

## 📥 Example Research Request

**Endpoint**

```http
POST /api/v1/agent/runs
```

**Request body**

```json
{
  "topic": "AI-based fraud detection",
  "sources": [
    "openalex",
    "arxiv"
  ],
  "max_results_per_source": 5,
  "max_papers_to_analyze": 8
}
```

**Request constraints**

| Parameter | Constraint |
|---|---|
| Research topic | 3–200 characters |
| Sources | OpenAlex and arXiv |
| Results per source | 1–20 |
| Papers to analyse | 1–12 |

---

## 🔐 Security and Responsible AI

ScholarFlow is designed with explicit boundaries around external research content and AI-generated output.

Key principles:

- Academic content is treated as untrusted input.
- The research agent does not treat instructions embedded in papers as system instructions.
- Analysis is constrained to the supplied research information.
- Evidence quotations are validated against saved analysis content in cross-source comparisons.
- Missing information is represented as an evidence limitation rather than invented.
- AI-generated findings require human review.
- Supabase secret credentials remain on the backend.
- Uploaded research documents are stored in a private bucket when Supabase Storage is configured.

For additional information, see the project's `SAFETY.md` file.

---

## 🧪 Testing and Quality Checks

### Backend tests

From the repository root:

```powershell
python -m pytest -q
```

### Frontend lint

```powershell
cd frontend

npm run lint
```

### Frontend production build

```powershell
npm run build
```

---

## ⚠️ Research Limitations

ScholarFlow is an AI-assisted research tool, not a replacement for academic judgement.

- Discovered-paper analysis may rely on abstracts and metadata rather than complete publications.
- Uploaded-document analysis depends on successful text extraction.
- Scanned PDFs without selectable text are not automatically OCR-processed.
- Evidence Drift depends on the availability and quality of extracted claims and supporting passages.
- A new supporting passage does not establish scientific certainty.
- Comparisons are bounded by the information available in the saved analyses.
- AI-generated summaries and conclusions should be checked against original scholarly publications before academic use.

---

## 🗺️ Project Roadmap

The project is being developed towards a complete, persistent research workspace.

| Area | Direction |
|---|---|
| Research Discovery | Continue improving source coverage and retrieval quality |
| Paper Investigation | Improve document extraction and structured analysis |
| Paper Comparison | Strengthen evidence-grounded comparison workflows |
| Evidence Drift | Improve claim tracking and longitudinal evidence analysis |
| Persistence | Maintain reliable database and document storage |
| User Experience | Improve navigation, responsiveness and loading performance |
| Deployment | Complete production deployment and end-to-end verification |

---

## 🌱 Vision

ScholarFlow AI aims to make academic research more organised, connected and evidence-aware.

From the first research question to the investigation of individual papers and the comparison of evolving evidence, the goal is to give researchers one consistent environment for managing their research journey.

**Discover literature. Understand studies. Compare evidence. Track research progress.**

---

## 📄 License

This project is licensed under the **MIT License**. See [LICENSE](LICENSE) for details.

---

## 🔗 Repository

**GitHub:** [Bhavi6115/ScholarFlow-AI](https://github.com/Bhavi6115/ScholarFlow-AI)

*ScholarFlow AI — Bringing discovery, investigation and evidence together in one research workspace.*
