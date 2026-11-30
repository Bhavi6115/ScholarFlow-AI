import json
from datetime import datetime, timezone
from typing import Any

from app.database import get_connection, json_loads
from app.schemas import PaperOut, ResearchRunOut
from app.config import settings


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def create_run(topic: str, sources: list[str]) -> int:
    now = utc_now()
    with get_connection() as connection:
        cursor = connection.execute(
            """INSERT INTO research_runs
               (topic, status, sources_json, started_at)
               VALUES (?, 'running', ?, ?)""",
            (topic, json.dumps(sources), now),
        )
        return int(cursor.lastrowid)


def _paper_from_row(row: Any) -> PaperOut:
    return PaperOut(
        id=row["id"],
        doi=row["doi"],
        arxiv_id=row["arxiv_id"],
        openalex_id=row["openalex_id"],
        title=row["title"],
        abstract=row["abstract"],
        published_date=row["published_date"],
        authors=json_loads(row["authors_json"], []),
        venue=row["venue"],
        url=row["url"],
        sources=json_loads(row["source_names_json"], []),
        cited_by_count=row["cited_by_count"],
        discovered_at=row["discovered_at"],
        updated_at=row["updated_at"],
    )


def upsert_paper(paper: dict[str, Any]) -> tuple[int, bool]:
    """Save a paper once; merge source labels and fill missing metadata on repeats."""
    now = utc_now()
    source_names = sorted(set(paper.get("sources") or []))
    authors = paper.get("authors") or []

    with get_connection() as connection:
        existing = connection.execute(
            "SELECT * FROM papers WHERE identity_key = ?", (paper["identity_key"],)
        ).fetchone()

        if existing:
            merged_sources = sorted(
                set(json_loads(existing["source_names_json"], [])) | set(source_names)
            )
            merged_authors = existing["authors_json"]
            if not json_loads(merged_authors, []) and authors:
                merged_authors = json.dumps(authors)
            connection.execute(
                """UPDATE papers SET
                    doi = COALESCE(doi, ?),
                    arxiv_id = COALESCE(arxiv_id, ?),
                    openalex_id = COALESCE(openalex_id, ?),
                    abstract = CASE WHEN abstract = '' THEN ? ELSE abstract END,
                    published_date = COALESCE(published_date, ?),
                    authors_json = ?,
                    venue = COALESCE(venue, ?),
                    url = COALESCE(url, ?),
                    source_names_json = ?,
                    cited_by_count = COALESCE(cited_by_count, ?),
                    updated_at = ?
                  WHERE id = ?""",
                (
                    paper.get("doi"), paper.get("arxiv_id"), paper.get("openalex_id"),
                    paper.get("abstract") or "", paper.get("published_date"),
                    merged_authors, paper.get("venue"), paper.get("url"),
                    json.dumps(merged_sources), paper.get("cited_by_count"), now,
                    existing["id"],
                ),
            )
            return int(existing["id"]), False

        cursor = connection.execute(
            """INSERT INTO papers (
                identity_key, doi, arxiv_id, openalex_id, title, abstract,
                published_date, authors_json, venue, url, source_names_json,
                cited_by_count, discovered_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                paper["identity_key"], paper.get("doi"), paper.get("arxiv_id"),
                paper.get("openalex_id"), paper["title"], paper.get("abstract") or "",
                paper.get("published_date"), json.dumps(authors), paper.get("venue"),
                paper.get("url"), json.dumps(source_names), paper.get("cited_by_count"),
                now, now,
            ),
        )
        return int(cursor.lastrowid), True


def attach_paper_to_run(run_id: int, paper_id: int) -> None:
    with get_connection() as connection:
        connection.execute(
            "INSERT OR IGNORE INTO run_papers (run_id, paper_id) VALUES (?, ?)",
            (run_id, paper_id),
        )


def finish_run(
    run_id: int,
    status: str,
    discovered_count: int,
    new_count: int,
    errors: list[str],
) -> None:
    with get_connection() as connection:
        connection.execute(
            """UPDATE research_runs SET status = ?, discovered_count = ?,
               new_count = ?, errors_json = ?, completed_at = ? WHERE id = ?""",
            (status, discovered_count, new_count, json.dumps(errors), utc_now(), run_id),
        )


def get_run(run_id: int) -> ResearchRunOut | None:
    with get_connection() as connection:
        row = connection.execute(
            "SELECT * FROM research_runs WHERE id = ?", (run_id,)
        ).fetchone()
    if not row:
        return None
    return ResearchRunOut(
        id=row["id"], topic=row["topic"], status=row["status"],
        sources=json_loads(row["sources_json"], []),
        discovered_count=row["discovered_count"], new_count=row["new_count"],
        errors=json_loads(row["errors_json"], []),
        started_at=row["started_at"], completed_at=row["completed_at"],
    )


def get_run_papers(run_id: int) -> list[PaperOut]:
    with get_connection() as connection:
        rows = connection.execute(
            """SELECT p.* FROM papers p
               JOIN run_papers rp ON rp.paper_id = p.id
               WHERE rp.run_id = ? ORDER BY p.published_date DESC, p.title ASC""",
            (run_id,),
        ).fetchall()
    return [_paper_from_row(row) for row in rows]


def list_papers(topic: str | None, limit: int, offset: int) -> tuple[int, list[PaperOut]]:
    where = ""
    params: list[Any] = []
    if topic:
        where = "WHERE title LIKE ? OR abstract LIKE ? OR authors_json LIKE ?"
        needle = f"%{topic}%"
        params.extend([needle, needle, needle])
    with get_connection() as connection:
        total = connection.execute(
            f"SELECT COUNT(*) AS count FROM papers {where}", params
        ).fetchone()["count"]
        rows = connection.execute(
            f"""SELECT * FROM papers {where}
                ORDER BY published_date DESC, discovered_at DESC
                LIMIT ? OFFSET ?""",
            [*params, limit, offset],
        ).fetchall()
    return int(total), [_paper_from_row(row) for row in rows]


def list_runs(limit: int) -> list[ResearchRunOut]:
    with get_connection() as connection:
        rows = connection.execute(
            "SELECT * FROM research_runs ORDER BY started_at DESC LIMIT ?", (limit,)
        ).fetchall()
    results: list[ResearchRunOut] = []
    for row in rows:
        results.append(
            ResearchRunOut(
                id=row["id"], topic=row["topic"], status=row["status"],
                sources=json_loads(row["sources_json"], []),
                discovered_count=row["discovered_count"], new_count=row["new_count"],
                errors=json_loads(row["errors_json"], []),
                started_at=row["started_at"], completed_at=row["completed_at"],
            )
        )
    return results



def set_run_discovery_counts(run_id: int, discovered_count: int, new_count: int) -> None:
    with get_connection() as connection:
        connection.execute(
            "UPDATE research_runs SET discovered_count = ?, new_count = ? WHERE id = ?",
            (discovered_count, new_count, run_id),
        )


def save_paper_analysis(analysis: dict[str, Any]) -> None:
    now = utc_now()
    with get_connection() as connection:
        connection.execute(
            """INSERT INTO paper_analyses (
                paper_id, relevance_score, summary, methods, findings_json,
                limitations_json, evidence_strength, confidence_note,
                safety_warning, analysis_model, analyzed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(paper_id) DO UPDATE SET
                relevance_score = excluded.relevance_score,
                summary = excluded.summary,
                methods = excluded.methods,
                findings_json = excluded.findings_json,
                limitations_json = excluded.limitations_json,
                evidence_strength = excluded.evidence_strength,
                confidence_note = excluded.confidence_note,
                safety_warning = excluded.safety_warning,
                analysis_model = excluded.analysis_model,
                analyzed_at = excluded.analyzed_at""",
            (
                analysis["paper_id"],
                float(analysis.get("relevance_score", 0)),
                str(analysis.get("summary") or ""),
                str(analysis.get("methods") or ""),
                json.dumps(analysis.get("findings") or []),
                json.dumps(analysis.get("limitations") or []),
                str(analysis.get("evidence_strength") or "unclear"),
                str(analysis.get("confidence_note") or ""),
                analysis.get("safety_warning"),
                settings.gemini_model,
                now,
            ),
        )


def get_analyses_for_run(run_id: int) -> list[dict[str, Any]]:
    with get_connection() as connection:
        rows = connection.execute(
            """SELECT pa.* FROM paper_analyses pa
               JOIN run_papers rp ON rp.paper_id = pa.paper_id
               WHERE rp.run_id = ? ORDER BY pa.relevance_score DESC, pa.paper_id""",
            (run_id,),
        ).fetchall()
    return [
        {
            "paper_id": row["paper_id"],
            "relevance_score": row["relevance_score"],
            "summary": row["summary"],
            "methods": row["methods"],
            "findings": json_loads(row["findings_json"], []),
            "limitations": json_loads(row["limitations_json"], []),
            "evidence_strength": row["evidence_strength"],
            "confidence_note": row["confidence_note"],
            "safety_warning": row["safety_warning"],
            "analysis_model": row["analysis_model"],
            "analyzed_at": row["analyzed_at"],
        }
        for row in rows
    ]


def save_research_brief(run_id: int, brief: dict[str, Any]) -> None:
    with get_connection() as connection:
        connection.execute(
            """INSERT INTO research_briefs (
                run_id, overview, key_findings_json, disagreements_json,
                research_gaps_json, next_steps_json, evidence_caveat, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(run_id) DO UPDATE SET
                overview = excluded.overview,
                key_findings_json = excluded.key_findings_json,
                disagreements_json = excluded.disagreements_json,
                research_gaps_json = excluded.research_gaps_json,
                next_steps_json = excluded.next_steps_json,
                evidence_caveat = excluded.evidence_caveat,
                created_at = excluded.created_at""",
            (
                run_id,
                str(brief.get("overview") or ""),
                json.dumps(brief.get("key_findings") or []),
                json.dumps(brief.get("disagreements") or []),
                json.dumps(brief.get("research_gaps") or []),
                json.dumps(brief.get("recommended_next_steps") or []),
                str(brief.get("evidence_caveat") or ""),
                utc_now(),
            ),
        )


def get_research_brief(run_id: int) -> dict[str, Any] | None:
    with get_connection() as connection:
        row = connection.execute(
            "SELECT * FROM research_briefs WHERE run_id = ?", (run_id,)
        ).fetchone()
    if not row:
        return None
    return {
        "run_id": row["run_id"],
        "overview": row["overview"],
        "key_findings": json_loads(row["key_findings_json"], []),
        "disagreements": json_loads(row["disagreements_json"], []),
        "research_gaps": json_loads(row["research_gaps_json"], []),
        "recommended_next_steps": json_loads(row["next_steps_json"], []),
        "evidence_caveat": row["evidence_caveat"],
        "created_at": row["created_at"],
    }


def list_agent_events(run_id: int) -> list[dict[str, Any]]:
    with get_connection() as connection:
        rows = connection.execute(
            "SELECT * FROM agent_events WHERE run_id = ? ORDER BY id ASC", (run_id,)
        ).fetchall()
    return [dict(row) for row in rows]
