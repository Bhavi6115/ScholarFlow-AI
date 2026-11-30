from fastapi.testclient import TestClient

from app import main
from app.config import settings


def test_research_run_persists_and_can_be_listed(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "database_path", str(tmp_path / "scholarflow-test.sqlite3"))

    async def fake_discover(topic, limit, sources):
        return (
            [
                {
                    "identity_key": "doi:10.5555/scholarflow-test",
                    "doi": "10.5555/scholarflow-test",
                    "arxiv_id": None,
                    "openalex_id": "https://openalex.org/W-test",
                    "title": "A sample research paper",
                    "abstract": "A safe test abstract.",
                    "published_date": "2026-01-15",
                    "authors": ["A. Researcher"],
                    "venue": "Example Journal",
                    "url": "https://example.org/paper",
                    "sources": ["openalex"],
                    "cited_by_count": 2,
                }
            ],
            [],
            1,
        )

    monkeypatch.setattr(main, "discover", fake_discover)

    with TestClient(main.app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        response = client.post(
            "/api/v1/research/runs",
            json={
                "topic": "sample research topic",
                "max_results_per_source": 3,
                "sources": ["openalex"],
            },
        )
        assert response.status_code == 200, response.text
        payload = response.json()
        assert payload["run"]["status"] == "completed"
        assert payload["run"]["new_count"] == 1
        assert len(payload["papers"]) == 1

        saved = client.get("/api/v1/papers")
        assert saved.status_code == 200
        assert saved.json()["total"] == 1

        runs = client.get("/api/v1/runs")
        assert runs.status_code == 200
        assert len(runs.json()) == 1
