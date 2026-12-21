from app.config import settings
from app.database import init_db
from app.repositories import save_paper_analysis, save_paper_comparison, upsert_paper


def _save_analysed_paper(identity: str, title: str) -> int:
    paper_id, _ = upsert_paper(
        {
            "identity_key": identity,
            "title": title,
            "abstract": f"Abstract for {title}.",
            "sources": ["openalex"],
            "authors": ["Researcher One"],
        }
    )
    save_paper_analysis(
        {
            "paper_id": paper_id,
            "relevance_score": 0.85,
            "summary": f"Summary for {title}.",
            "methods": "Literature analysis",
            "findings": ["A representative finding"],
            "limitations": ["Abstract-level review"],
            "evidence_strength": "moderate",
            "confidence_note": "Test fixture only.",
            "safety_warning": None,
        }
    )
    return paper_id


def test_saved_comparison_serializes_paper_datetime_fields(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "database_path", str(tmp_path / "comparison-test.sqlite3"))
    monkeypatch.setattr(settings, "gemini_model", "gemini-test-model")
    init_db()

    first_id = _save_analysed_paper(
        "doi:10.0000/comparison-first", "First research paper"
    )
    second_id = _save_analysed_paper(
        "doi:10.0000/comparison-second", "Second research paper"
    )

    comparison = save_paper_comparison(first_id, second_id)

    assert comparison["first_paper"]["title"] == "First research paper"
    assert comparison["second_paper"]["title"] == "Second research paper"
    assert isinstance(comparison["first_paper"]["discovered_at"], str)
    assert isinstance(comparison["first_paper"]["updated_at"], str)
    assert "T" in comparison["first_paper"]["discovered_at"]
