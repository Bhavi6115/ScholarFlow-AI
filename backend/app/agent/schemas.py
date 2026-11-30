from typing import Literal

from pydantic import BaseModel, Field


class ResearchPlan(BaseModel):
    search_queries: list[str] = Field(default_factory=list, description="Short, focused scholarly search queries")
    research_questions: list[str] = Field(default_factory=list)
    inclusion_criteria: list[str] = Field(default_factory=list)


class PaperAnnotation(BaseModel):
    paper_id: int
    relevance_score: float = Field(ge=0, le=1)
    summary: str
    methods: str = "Not stated in the available abstract"
    findings: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    evidence_strength: Literal["low", "moderate", "high", "unclear"] = "unclear"
    confidence_note: str = "Assessment is based only on the metadata and abstract provided."
    safety_warning: str | None = None


class PaperAnalysisBatch(BaseModel):
    analyses: list[PaperAnnotation] = Field(default_factory=list)


class ResearchBrief(BaseModel):
    overview: str
    key_findings: list[str] = Field(default_factory=list)
    disagreements: list[str] = Field(default_factory=list)
    research_gaps: list[str] = Field(default_factory=list)
    recommended_next_steps: list[str] = Field(default_factory=list)
    evidence_caveat: str = "Findings are limited to the records and text available in this run."
