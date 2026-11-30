from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, ConfigDict


SourceName = Literal["openalex", "arxiv"]
RunStatus = Literal["running", "completed", "partial", "failed", "cancelled"]


class ResearchRequest(BaseModel):
    topic: str = Field(min_length=3, max_length=200, examples=["AI-based fraud detection"])
    max_results_per_source: int = Field(default=8, ge=1, le=20)
    sources: list[SourceName] = Field(default_factory=lambda: ["openalex", "arxiv"])


class AgentResearchRequest(ResearchRequest):
    max_papers_to_analyze: int = Field(default=8, ge=1, le=12)


class PaperOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    doi: str | None = None
    arxiv_id: str | None = None
    openalex_id: str | None = None
    title: str
    abstract: str = ""
    published_date: str | None = None
    authors: list[str] = Field(default_factory=list)
    venue: str | None = None
    url: str | None = None
    sources: list[str] = Field(default_factory=list)
    cited_by_count: int | None = None
    discovered_at: datetime
    updated_at: datetime


class ResearchRunOut(BaseModel):
    id: int
    topic: str
    status: RunStatus
    sources: list[str]
    discovered_count: int
    new_count: int
    errors: list[str] = Field(default_factory=list)
    started_at: datetime
    completed_at: datetime | None = None


class ResearchExecutionResponse(BaseModel):
    run: ResearchRunOut
    papers: list[PaperOut]


class PaperListResponse(BaseModel):
    total: int
    items: list[PaperOut]


class PaperAnalysisOut(BaseModel):
    paper_id: int
    relevance_score: float
    summary: str
    methods: str
    findings: list[str]
    limitations: list[str]
    evidence_strength: Literal["low", "moderate", "high", "unclear"]
    confidence_note: str
    safety_warning: str | None = None
    analysis_model: str
    analyzed_at: datetime


class ResearchBriefOut(BaseModel):
    run_id: int
    overview: str
    key_findings: list[str]
    disagreements: list[str]
    research_gaps: list[str]
    recommended_next_steps: list[str]
    evidence_caveat: str
    created_at: datetime


class AgentEventOut(BaseModel):
    id: int
    run_id: int
    node: str
    event_type: str
    message: str
    created_at: datetime


class AgentRunDetail(BaseModel):
    run: ResearchRunOut
    papers: list[PaperOut]
    analyses: list[PaperAnalysisOut]
    brief: ResearchBriefOut | None = None
    events: list[AgentEventOut]


class AgentCancelResponse(BaseModel):
    run_id: int
    cancel_requested: bool
    message: str
