
from typing import Any, TypedDict


class AgentState(TypedDict, total=False):
    run_id: int
    topic: str
    max_results_per_source: int
    max_papers_to_analyze: int
    sources: list[str]
    search_queries: list[str]
    research_questions: list[str]
    inclusion_criteria: list[str]
    papers: list[dict[str, Any]]
    analyses: list[dict[str, Any]]
    brief: dict[str, Any]
    errors: list[str]
    successful_sources: int
    discovered_count: int
    new_count: int
    status: str

    # Existing Phase 3 document ingestion state
    research_documents: list[dict[str, Any]]
    ingested_documents: list[dict[str, Any]]
    ingestion_errors: list[str]

    # Evidence Drift Tracker state
    claim_snapshots: list[dict[str, Any]]
    drift_report: dict[str, Any] | None
    previous_run_id: int | None
