import asyncio
import importlib.util

import pytest

pytestmark = pytest.mark.skipif(
    importlib.util.find_spec("langgraph") is None,
    reason="Install LangGraph checkpoint dependencies from requirements.txt to run graph integration tests.",
)

from app.agent import nodes
from app.agent.runner import run_agent_workflow
from app.agent.schemas import PaperAnalysisBatch, PaperAnnotation, ResearchBrief, ResearchPlan
from app.database import init_db
from app.repositories import (
    create_run,
    get_analyses_for_run,
    get_research_brief,
    get_run,
    list_agent_events,
)
from app.safety.kill_switch import request_cancel
from app.agent.nodes import AgentCancelled
from app.config import settings


def _sample_paper():
    return {
        "identity_key": "doi:10.5555/scholarflow-agent-test",
        "doi": "10.5555/scholarflow-agent-test",
        "arxiv_id": None,
        "openalex_id": "https://openalex.org/W-agent-test",
        "title": "Machine learning methods for fraud detection",
        "abstract": "This paper evaluates machine learning methods for fraud detection.",
        "published_date": "2026-09-10",
        "authors": ["A. Researcher"],
        "venue": "Example Transactions",
        "url": "https://example.org/fraud-paper",
        "sources": ["openalex"],
        "cited_by_count": 4,
    }


def test_langgraph_agent_persists_annotations_brief_and_events(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "database_path", str(tmp_path / "scholarflow.sqlite3"))
    monkeypatch.setattr(settings, "agent_checkpoint_path", str(tmp_path / "checkpoints.sqlite3"))
    monkeypatch.setattr(settings, "gemini_model", "gemini-test-model")
    init_db()
    run_id = create_run("AI fraud detection", ["openalex", "arxiv"])

    async def fake_plan(topic):
        return ResearchPlan(
            search_queries=["machine learning fraud detection"],
            research_questions=["Which methods are evaluated?"],
            inclusion_criteria=["Research about fraud detection"],
        )

    async def fake_discover(topic, limit, sources):
        return ([_sample_paper()], [], 2)

    async def fake_analyze(topic, questions, papers):
        return PaperAnalysisBatch(
            analyses=[
                PaperAnnotation(
                    paper_id=papers[0]["paper_id"],
                    relevance_score=0.92,
                    summary="The record describes ML methods for fraud detection.",
                    methods="Methods are not detailed in this test abstract.",
                    findings=["The paper evaluates machine learning methods."],
                    limitations=["Only the abstract is available."],
                    evidence_strength="unclear",
                    confidence_note="Based only on the supplied abstract.",
                )
            ]
        )

    async def fake_brief(topic, questions, analyses):
        return ResearchBrief(
            overview="One research record was reviewed.",
            key_findings=["A paper evaluates machine learning methods."],
            disagreements=[],
            research_gaps=["Full text is required."],
            recommended_next_steps=["Read the full paper."],
            evidence_caveat="Test brief based only on an abstract.",
        )

    monkeypatch.setattr(nodes, "create_research_plan", fake_plan)
    monkeypatch.setattr(nodes, "discover", fake_discover)
    monkeypatch.setattr(nodes, "analyze_papers", fake_analyze)
    monkeypatch.setattr(nodes, "create_research_brief", fake_brief)

    result = asyncio.run(
        run_agent_workflow(
            {
                "run_id": run_id,
                "topic": "AI fraud detection",
                "max_results_per_source": 5,
                "max_papers_to_analyze": 4,
                "sources": ["openalex", "arxiv"],
                "errors": [],
                "papers": [],
                "analyses": [],
                "successful_sources": 0,
                "discovered_count": 0,
                "new_count": 0,
            }
        )
    )
    print("\nDEBUG RESULT:", result)
    print("\nDEBUG ERRORS:", result.get("errors"))
    assert result["status"] == "completed"
    assert get_run(run_id).status == "completed"
    assert len(get_analyses_for_run(run_id)) == 1
    assert get_research_brief(run_id)["overview"] == "One research record was reviewed."
    event_nodes = {event["node"] for event in list_agent_events(run_id)}
    assert {"plan", "discover", "analyze", "synthesize", "persist"}.issubset(event_nodes)


def test_kill_switch_stops_agent_before_planning(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "database_path", str(tmp_path / "scholarflow.sqlite3"))
    monkeypatch.setattr(settings, "agent_checkpoint_path", str(tmp_path / "checkpoints.sqlite3"))
    init_db()
    run_id = create_run("AI safety research", ["openalex"])
    request_cancel(run_id)

    try:
        asyncio.run(
            run_agent_workflow(
                {
                    "run_id": run_id,
                    "topic": "AI safety research",
                    "max_results_per_source": 3,
                    "max_papers_to_analyze": 3,
                    "sources": ["openalex"],
                    "errors": [],
                }
            )
        )
    except AgentCancelled:
        pass
    else:
        raise AssertionError("The graph should stop when the kill switch is already active.")

    assert any(event["event_type"] == "cancelled" for event in list_agent_events(run_id))
