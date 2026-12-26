from contextlib import asynccontextmanager
from typing import Any
from app.investigation.routes import router as investigation_router
from fastapi import (
    FastAPI,
    HTTPException,
    Query,
    File,
    UploadFile,
)
from app.investigation.routes import router as investigation_router
from app.investigation.delete_routes import (
    router as uploaded_investigation_delete_router,
)
from app.services.paper_investigation import (
    investigate_uploaded_paper,
    get_paper_investigation as load_saved_paper_investigation,
)
from app.comparison.routes import router as mixed_comparison_router
from app.repositories import delete_library_paper
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from app.services.paper_investigation import (
    investigate_uploaded_paper,
    get_paper_investigation as load_saved_paper_investigation,
)

from app.agent.nodes import AgentCancelled
from app.agent.runner import run_agent_workflow
from app.config import settings
from app.database import init_db
from app.repositories import (
    attach_paper_to_run,
    create_run,
    delete_paper_analysis,
    delete_library_paper,
    delete_saved_paper_comparison,
    finish_run,
    get_analyses_for_run,
    get_research_brief,
    get_run,
    get_run_papers,
    get_saved_paper_comparison,
    list_agent_events,
    list_papers,
    list_runs,
    list_saved_paper_comparisons,
    save_paper_comparison,
    upsert_paper,
)
from app.safety.audit import record_agent_event
from app.safety.kill_switch import (
    clear_cancel_request,
    request_cancel,
)
from app.schemas import (
    AgentCancelResponse,
    AgentEventOut,
    AgentResearchRequest,
    AgentRunDetail,
    PaperListResponse,
    ResearchExecutionResponse,
    ResearchRequest,
    ResearchRunOut,
)
from app.services.discovery import discover
from app.services.document_upload import (
    get_uploaded_document,
    save_uploaded_document,
)
from app.drift.routes import router as drift_router


class SavedPaperComparisonCreate(BaseModel):
    first_paper_id: int = Field(gt=0)
    second_paper_id: int = Field(gt=0)
    title: str | None = Field(default=None, max_length=240)


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(
    title=settings.app_name,
    version="0.3.0",
    description=(
        "ScholarFlow AI discovers scholarly records, uses a bounded "
        "LangGraph workflow and Gemini to annotate available abstracts, "
        "and maintains a persistent research library."
    ),
    lifespan=lifespan,
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.frontend_origin,
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.post("/api/v1/papers/{paper_id}/investigate")
async def investigate_paper(paper_id: int) -> dict[str, Any]:
    """
    Investigate an uploaded research paper and save its findings.
    """

    try:
        result = await investigate_uploaded_paper(paper_id)
        return result

    except LookupError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc),
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        print(
            f"PAPER INVESTIGATION ERROR: "
            f"{type(exc).__name__}: {exc}"
        )

        raise HTTPException(
            status_code=500,
            detail="Paper investigation failed. Check backend logs.",
        ) from exc


@app.get("/api/v1/papers/{paper_id}/investigation")
async def get_paper_investigation_history(
    paper_id: int,
) -> dict[str, Any]:
    """
    Retrieve the previously saved investigation for a paper.
    """

    result = load_saved_paper_investigation(paper_id)

    if result is None:
        raise HTTPException(
            status_code=404,
            detail="No investigation has been saved for this paper.",
        )

    return result
# ---------------------------------------------------------
# EXISTING FEATURE ROUTERS
# ---------------------------------------------------------

app.include_router(drift_router)
app.include_router(mixed_comparison_router)
app.include_router(investigation_router)
app.include_router(uploaded_investigation_delete_router)

def _agent_run_detail(run_id: int) -> AgentRunDetail:
    run = get_run(run_id)

    if run is None:
        raise HTTPException(
            status_code=404,
            detail="Research run not found.",
        )

    return AgentRunDetail(
        run=run,
        papers=get_run_papers(run_id),
        analyses=get_analyses_for_run(run_id),
        brief=get_research_brief(run_id),
        events=list_agent_events(run_id),
    )


# ---------------------------------------------------------
# HEALTH
# ---------------------------------------------------------

@app.get("/health")
async def health() -> dict[str, str]:
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": "0.3.0",
    }


# ---------------------------------------------------------
# PHASE 1: LITERATURE DISCOVERY
# ---------------------------------------------------------

@app.post(
    "/api/v1/research/runs",
    response_model=ResearchExecutionResponse,
)
async def start_research(
    request: ResearchRequest,
) -> ResearchExecutionResponse:

    topic = " ".join(request.topic.split())
    sources = list(dict.fromkeys(request.sources))

    if not sources:
        raise HTTPException(
            status_code=422,
            detail="Select at least one research source.",
        )

    run_id = create_run(topic, sources)

    try:
        papers, errors, successful_sources = await discover(
            topic=topic,
            limit=request.max_results_per_source,
            sources=sources,
        )

        new_count = 0

        for paper in papers:
            paper_id, is_new = upsert_paper(paper)

            attach_paper_to_run(
                run_id,
                paper_id,
            )

            new_count += int(is_new)

        if successful_sources == 0:
            status = "failed"
        elif errors:
            status = "partial"
        else:
            status = "completed"

        finish_run(
            run_id,
            status,
            len(papers),
            new_count,
            errors,
        )

        run = get_run(run_id)

        if run is None:
            raise RuntimeError(
                "Research run was saved but could not be reloaded."
            )

        return ResearchExecutionResponse(
            run=run,
            papers=get_run_papers(run_id),
        )

    except Exception as exc:
        finish_run(
            run_id,
            "failed",
            0,
            0,
            [f"Run failed: {type(exc).__name__}: {exc}"],
        )

        raise HTTPException(
            status_code=500,
            detail="The research run failed. Check the backend logs.",
        ) from exc


# ---------------------------------------------------------
# AUTONOMOUS RESEARCH AGENT
# ---------------------------------------------------------

@app.post(
    "/api/v1/agent/runs",
    response_model=AgentRunDetail,
)
async def start_autonomous_agent(
    request: AgentResearchRequest,
) -> AgentRunDetail:

    if not settings.gemini_api_key:
        raise HTTPException(
            status_code=503,
            detail=(
                "Gemini is not configured. Add GEMINI_API_KEY "
                "to backend/.env and restart the API."
            ),
        )

    topic = " ".join(request.topic.split())
    sources = list(dict.fromkeys(request.sources))

    if not sources:
        raise HTTPException(
            status_code=422,
            detail="Select at least one research source.",
        )

    run_id = create_run(topic, sources)

    clear_cancel_request(run_id)

    record_agent_event(
        run_id,
        "orchestrator",
        "started",
        "Autonomous research run accepted.",
    )

    initial_state = {
        "run_id": run_id,
        "topic": topic,
        "max_results_per_source": request.max_results_per_source,
        "max_papers_to_analyze": request.max_papers_to_analyze,
        "sources": sources,
        "errors": [],
        "papers": [],
        "analyses": [],
        "successful_sources": 0,
        "discovered_count": 0,
        "new_count": 0,
    }

    try:
        await run_agent_workflow(initial_state)

    except AgentCancelled:
        current = get_run(run_id)

        finish_run(
            run_id,
            "cancelled",
            current.discovered_count if current else 0,
            current.new_count if current else 0,
            ["Run stopped by the user using the kill switch."],
        )

        record_agent_event(
            run_id,
            "orchestrator",
            "cancelled",
            "The agent stopped after the cancellation request.",
        )

    except Exception as exc:
        current = get_run(run_id)

        finish_run(
            run_id,
            "failed",
            current.discovered_count if current else 0,
            current.new_count if current else 0,
            [f"Agent execution failed: {type(exc).__name__}"],
        )

        record_agent_event(
            run_id,
            "orchestrator",
            "error",
            f"Agent execution failed ({type(exc).__name__}).",
        )

        raise HTTPException(
            status_code=500,
            detail="The agent run failed. Inspect its saved event log.",
        ) from exc

    return _agent_run_detail(run_id)


@app.get(
    "/api/v1/agent/runs/{run_id}",
    response_model=AgentRunDetail,
)
async def get_agent_run(
    run_id: int,
) -> AgentRunDetail:
    return _agent_run_detail(run_id)


@app.get(
    "/api/v1/agent/runs/{run_id}/events",
    response_model=list[AgentEventOut],
)
async def get_agent_run_events(
    run_id: int,
) -> list[AgentEventOut]:

    if get_run(run_id) is None:
        raise HTTPException(
            status_code=404,
            detail="Research run not found.",
        )

    return list_agent_events(run_id)


@app.post(
    "/api/v1/agent/runs/{run_id}/cancel",
    response_model=AgentCancelResponse,
)
async def cancel_agent_run(
    run_id: int,
) -> AgentCancelResponse:

    run = get_run(run_id)

    if run is None:
        raise HTTPException(
            status_code=404,
            detail="Research run not found.",
        )

    if run.status != "running":
        raise HTTPException(
            status_code=409,
            detail=(
                "Run cannot be cancelled because its status "
                f"is '{run.status}'."
            ),
        )

    request_cancel(run_id)

    record_agent_event(
        run_id,
        "kill_switch",
        "requested",
        "User requested cancellation; the agent will stop at its next safe checkpoint.",
    )

    return AgentCancelResponse(
        run_id=run_id,
        cancel_requested=True,
        message=(
            "Cancellation requested. The agent checks the kill switch "
            "between workflow steps."
        ),
    )


# ---------------------------------------------------------
# RESEARCH LIBRARY
# ---------------------------------------------------------

@app.get(
    "/api/v1/papers",
    response_model=PaperListResponse,
)
async def get_papers(
    topic: str | None = Query(
        default=None,
        min_length=2,
        max_length=200,
    ),
    limit: int = Query(
        default=50,
        ge=1,
        le=100,
    ),
    offset: int = Query(
        default=0,
        ge=0,
    ),
) -> PaperListResponse:

    total, items = list_papers(
        topic=topic,
        limit=limit,
        offset=offset,
    )

    return PaperListResponse(
        total=total,
        items=items,
    )


# ---------------------------------------------------------
# PDF AND WORD DOCUMENT UPLOAD
# ---------------------------------------------------------

@app.post(
    "/api/v1/papers/upload",
    status_code=201,
)
async def upload_paper(
    file: UploadFile = File(...),
) -> dict[str, Any]:

    filename = file.filename or "research-document"
    content_type = file.content_type or "application/octet-stream"

    try:
        content = await file.read((20 * 1024 * 1024) + 1)

    finally:
        await file.close()

    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(
            status_code=413,
            detail="File size must be below 20 MB.",
        )

    try:
        result = save_uploaded_document(
            filename=filename,
            content=content,
            content_type=content_type,
        )

        if not isinstance(result, dict):
            raise RuntimeError(
                "The document service returned an empty response."
            )

        return result

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        print(
            f"DOCUMENT UPLOAD ERROR: "
            f"{type(exc).__name__}: {exc}"
        )

        raise HTTPException(
            status_code=500,
            detail="Document upload failed. Check the backend terminal.",
        ) from exc


@app.get(
    "/api/v1/papers/{paper_id}/document",
)
async def get_paper_document(
    paper_id: int,
) -> dict[str, Any]:

    document = get_uploaded_document(paper_id)

    if document is None:
        raise HTTPException(
            status_code=404,
            detail="No uploaded document was found for this paper.",
        )

    return document


# ---------------------------------------------------------
# RESEARCH RUN HISTORY
# ---------------------------------------------------------

@app.get(
    "/api/v1/runs",
    response_model=list[ResearchRunOut],
)
async def get_runs(
    limit: int = Query(
        default=20,
        ge=1,
        le=100,
    ),
) -> list[ResearchRunOut]:

    return list_runs(limit)


@app.get(
    "/api/v1/runs/{run_id}",
    response_model=ResearchExecutionResponse,
)
async def get_run_detail(
    run_id: int,
) -> ResearchExecutionResponse:

    run = get_run(run_id)

    if run is None:
        raise HTTPException(
            status_code=404,
            detail="Research run not found.",
        )

    return ResearchExecutionResponse(
        run=run,
        papers=get_run_papers(run_id),
    )


# ---------------------------------------------------------
# SAVED PAPER COMPARISONS
# ---------------------------------------------------------

@app.get(
    "/api/v1/comparisons",
    response_model=list[dict[str, Any]],
)
async def get_saved_comparisons(
    limit: int = Query(
        default=50,
        ge=1,
        le=100,
    ),
) -> list[dict[str, Any]]:

    return list_saved_paper_comparisons(limit)


@app.get(
    "/api/v1/comparisons/{comparison_id}",
    response_model=dict[str, Any],
)
async def get_saved_comparison(
    comparison_id: int,
) -> dict[str, Any]:

    comparison = get_saved_paper_comparison(comparison_id)

    if comparison is None:
        raise HTTPException(
            status_code=404,
            detail="Saved comparison not found.",
        )

    return comparison


@app.post(
    "/api/v1/comparisons",
    response_model=dict[str, Any],
    status_code=201,
)
async def create_saved_comparison(
    request: SavedPaperComparisonCreate,
) -> dict[str, Any]:

    try:
        return save_paper_comparison(
            first_paper_id=request.first_paper_id,
            second_paper_id=request.second_paper_id,
            title=request.title,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc

    except LookupError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc),
        ) from exc


@app.delete(
    "/api/v1/comparisons/{comparison_id}",
)
async def remove_saved_comparison(
    comparison_id: int,
) -> dict[str, Any]:

    deleted = delete_saved_paper_comparison(comparison_id)

    if not deleted:
        raise HTTPException(
            status_code=404,
            detail="Saved comparison not found.",
        )

    return {
        "deleted": True,
        "comparison_id": comparison_id,
    }


# ---------------------------------------------------------
# PAPER ANALYSIS DELETION
# ---------------------------------------------------------

@app.delete(
    "/api/v1/analyses/{paper_id}",
)
async def remove_paper_analysis(
    paper_id: int,
) -> dict[str, Any]:

    result = delete_paper_analysis(paper_id)

    if result is None:
        raise HTTPException(
            status_code=404,
            detail="No saved analysis exists for this paper.",
        )

    return result


# ---------------------------------------------------------
# LIBRARY PAPER DELETION
# ---------------------------------------------------------

@app.delete(
    "/api/v1/papers/{paper_id}",
)
async def remove_library_paper(
    paper_id: int,
) -> dict[str, Any]:

    result = delete_library_paper(paper_id)

    if result is None:
        raise HTTPException(
            status_code=404,
            detail="Paper not found in the research library.",
        )

    return result