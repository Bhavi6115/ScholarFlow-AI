from app.database import init_db
from app.repositories import (
    attach_paper_to_run,
    create_run,
    get_analyses_for_run,
    get_research_brief,
    list_agent_events,
    save_paper_analysis,
    save_research_brief,
    upsert_paper,
)
from app.safety.audit import record_agent_event
from app.config import settings


def test_agent_annotations_brief_and_audit_events_persist(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "database_path", str(tmp_path / "storage.sqlite3"))
    monkeypatch.setattr(settings, "gemini_model", "gemini-test-model")
    init_db()

    run_id = create_run("research topic", ["openalex"])
    paper = {
        "identity_key": "doi:10.9876/agent-storage-test",
        "doi": "10.9876/agent-storage-test",
        "title": "A sample paper",
        "abstract": "A short abstract.",
        "sources": ["openalex"],
        "authors": [],
    }
    paper_id, is_new = upsert_paper(paper)
    assert is_new is True
    attach_paper_to_run(run_id, paper_id)

    save_paper_analysis(
        {
            "paper_id": paper_id,
            "relevance_score": 0.8,
            "summary": "A test annotation.",
            "methods": "Not stated.",
            "findings": ["A finding"],
            "limitations": ["Abstract only"],
            "evidence_strength": "unclear",
            "confidence_note": "Test only.",
            "safety_warning": None,
        }
    )
    save_research_brief(
        run_id,
        {
            "overview": "A short brief.",
            "key_findings": ["Finding one"],
            "disagreements": [],
            "research_gaps": ["Need full text"],
            "recommended_next_steps": ["Read the paper"],
            "evidence_caveat": "Not a systematic review.",
        },
    )
    record_agent_event(run_id, "test", "completed", "Storage test completed.")

    analyses = get_analyses_for_run(run_id)
    brief = get_research_brief(run_id)
    events = list_agent_events(run_id)
    assert len(analyses) == 1
    assert analyses[0]["analysis_model"] == "gemini-test-model"
    assert brief["overview"] == "A short brief."
    assert events[0]["message"] == "Storage test completed."
