from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from app.database import get_connection
from app.config import settings

def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _loads(value: Any, fallback: Any) -> Any:
    if value in (None, ""):
        return fallback
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(str(value))
    except (TypeError, ValueError, json.JSONDecodeError):
        return fallback

def _ensure_table(connection: Any) -> None:
    """Ensure the mixed-comparison table exists for the active database."""

    # PostgreSQL tables and indexes are created centrally by init_db().
    # Avoid executing SQLite-specific AUTOINCREMENT syntax on PostgreSQL.
    if settings.database_url:
        return

    # SQLite local-development schema.
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS uploaded_discovered_comparisons (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uploaded_paper_id INTEGER NOT NULL
                REFERENCES papers(id) ON DELETE CASCADE,
            discovered_paper_id INTEGER NOT NULL
                REFERENCES papers(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            uploaded_snapshot_json TEXT NOT NULL,
            discovered_snapshot_json TEXT NOT NULL,
            comparison_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            CHECK (uploaded_paper_id != discovered_paper_id)
        )
        """
    )

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_uploaded_discovered_comparisons_created
        ON uploaded_discovered_comparisons(created_at DESC, id DESC)
        """
    )


def _paper_metadata(row: Any, *, uploaded: bool) -> dict[str, Any]:
    return {
        "paper_id": int(row["id"]),
        "title": row["title"] or "Untitled paper",
        "abstract": row["abstract"] or "",
        "authors": _loads(row["authors_json"], []),
        "published_date": row["published_date"],
        "url": row["url"],
        "sources": _loads(row["source_names_json"], []),
        "source_type": "uploaded" if uploaded else "discovered",
        "original_filename": row["original_filename"] if uploaded else None,
    }


def list_comparison_options() -> dict[str, list[dict[str, Any]]]:
    """Return uploaded documents and discovered papers with completed analyses."""
    with get_connection() as connection:
        _ensure_table(connection)

        uploaded_rows = connection.execute(
            """
            SELECT
                p.id, p.title, p.abstract, p.authors_json, p.published_date,
                p.url, p.source_names_json, d.original_filename,
                a.created_at AS analyzed_at
            FROM papers AS p
            INNER JOIN uploaded_documents AS d ON d.paper_id = p.id
            INNER JOIN uploaded_paper_analyses AS a ON a.paper_id = p.id
            WHERE p.identity_key LIKE 'upload:%'
            ORDER BY d.created_at DESC, p.id DESC
            LIMIT 200
            """
        ).fetchall()

        discovered_rows = connection.execute(
            """
            SELECT
                p.id, p.title, p.abstract, p.authors_json, p.published_date,
                p.url, p.source_names_json, pa.analysis_model,
                pa.analyzed_at
            FROM papers AS p
            INNER JOIN paper_analyses AS pa ON pa.paper_id = p.id
            WHERE p.identity_key NOT LIKE 'upload:%'
            ORDER BY pa.analyzed_at DESC, p.published_date DESC, p.id DESC
            LIMIT 300
            """
        ).fetchall()

    uploaded = []
    for row in uploaded_rows:
        item = _paper_metadata(row, uploaded=True)
        item["analyzed_at"] = row["analyzed_at"]
        uploaded.append(item)

    discovered = []
    for row in discovered_rows:
        item = _paper_metadata(row, uploaded=False)
        item["analyzed_at"] = row["analyzed_at"]
        discovered.append(item)

    return {"uploaded_papers": uploaded, "discovered_papers": discovered}


def load_comparison_sources(
    uploaded_paper_id: int,
    discovered_paper_id: int,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Load one uploaded full-text investigation and one discovered paper analysis."""
    if uploaded_paper_id == discovered_paper_id:
        raise ValueError("Choose two different papers.")

    with get_connection() as connection:
        uploaded_row = connection.execute(
            """
            SELECT
                p.id, p.identity_key, p.title, p.abstract, p.authors_json,
                p.published_date, p.url, p.source_names_json,
                d.original_filename, d.content_type,
                a.analysis_json, a.analysis_model, a.created_at AS analyzed_at
            FROM papers AS p
            INNER JOIN uploaded_documents AS d ON d.paper_id = p.id
            INNER JOIN uploaded_paper_analyses AS a ON a.paper_id = p.id
            WHERE p.id = ? AND p.identity_key LIKE 'upload:%'
            """,
            (uploaded_paper_id,),
        ).fetchone()

        discovered_row = connection.execute(
            """
            SELECT
                p.id, p.identity_key, p.title, p.abstract, p.authors_json,
                p.published_date, p.url, p.source_names_json,
                pa.relevance_score, pa.summary, pa.methods,
                pa.findings_json, pa.limitations_json, pa.evidence_strength,
                pa.confidence_note, pa.safety_warning, pa.analysis_model,
                pa.analyzed_at
            FROM papers AS p
            INNER JOIN paper_analyses AS pa ON pa.paper_id = p.id
            WHERE p.id = ? AND p.identity_key NOT LIKE 'upload:%'
            """,
            (discovered_paper_id,),
        ).fetchone()

    if uploaded_row is None:
        raise LookupError(
            "The selected uploaded paper does not have a saved full-text investigation."
        )
    if discovered_row is None:
        raise LookupError(
            "The selected discovered paper does not have a saved analysis. "
            "Analyse it from Research Desk first."
        )

    uploaded_paper = {
        "paper_id": int(uploaded_row["id"]),
        "title": uploaded_row["title"] or "Uploaded paper",
        "abstract": uploaded_row["abstract"] or "",
        "authors": _loads(uploaded_row["authors_json"], []),
        "published_date": uploaded_row["published_date"],
        "url": uploaded_row["url"],
        "sources": _loads(uploaded_row["source_names_json"], []),
        "source_type": "uploaded",
        "original_filename": uploaded_row["original_filename"],
        "content_type": uploaded_row["content_type"],
        "analyzed_at": uploaded_row["analyzed_at"],
    }
    uploaded_analysis = _loads(uploaded_row["analysis_json"], {})
    if not isinstance(uploaded_analysis, dict) or not uploaded_analysis:
        raise LookupError("The uploaded paper investigation is empty. Run it again before comparing.")

    discovered_paper = {
        "paper_id": int(discovered_row["id"]),
        "title": discovered_row["title"] or "Discovered paper",
        "abstract": discovered_row["abstract"] or "",
        "authors": _loads(discovered_row["authors_json"], []),
        "published_date": discovered_row["published_date"],
        "url": discovered_row["url"],
        "sources": _loads(discovered_row["source_names_json"], []),
        "source_type": "discovered",
        "analyzed_at": discovered_row["analyzed_at"],
    }
    discovered_analysis = {
        "relevance_score": discovered_row["relevance_score"],
        "summary": discovered_row["summary"],
        "methods": discovered_row["methods"],
        "findings": _loads(discovered_row["findings_json"], []),
        "limitations": _loads(discovered_row["limitations_json"], []),
        "evidence_strength": discovered_row["evidence_strength"],
        "confidence_note": discovered_row["confidence_note"],
        "safety_warning": discovered_row["safety_warning"],
        "analysis_model": discovered_row["analysis_model"],
        "analyzed_at": discovered_row["analyzed_at"],
    }

    return (
        {"paper": uploaded_paper, "analysis": uploaded_analysis},
        {"paper": discovered_paper, "analysis": discovered_analysis},
    )


def _record_from_row(row: Any) -> dict[str, Any]:
    uploaded_snapshot = _loads(row["uploaded_snapshot_json"], {})
    discovered_snapshot = _loads(row["discovered_snapshot_json"], {})
    comparison = _loads(row["comparison_json"], {})
    return {
        "id": int(row["id"]),
        "title": row["title"],
        "uploaded_paper_id": int(row["uploaded_paper_id"]),
        "discovered_paper_id": int(row["discovered_paper_id"]),
        "uploaded_paper": uploaded_snapshot.get("paper", {}),
        "discovered_paper": discovered_snapshot.get("paper", {}),
        "comparison": comparison,
        "created_at": row["created_at"],
    }


def save_mixed_comparison(
    uploaded_snapshot: dict[str, Any],
    discovered_snapshot: dict[str, Any],
    comparison: dict[str, Any],
) -> dict[str, Any]:
    uploaded_id = int(uploaded_snapshot["paper"]["paper_id"])
    discovered_id = int(discovered_snapshot["paper"]["paper_id"])
    title = (
        f"{uploaded_snapshot['paper'].get('title') or 'Uploaded paper'} vs "
        f"{discovered_snapshot['paper'].get('title') or 'Discovered paper'}"
    )[:240]
    created_at = _now()

    with get_connection() as connection:
        _ensure_table(connection)
        cursor = connection.execute(
            """
            INSERT INTO uploaded_discovered_comparisons (
                uploaded_paper_id, discovered_paper_id, title,
                uploaded_snapshot_json, discovered_snapshot_json,
                comparison_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                uploaded_id,
                discovered_id,
                title,
                json.dumps(uploaded_snapshot, ensure_ascii=False),
                json.dumps(discovered_snapshot, ensure_ascii=False),
                json.dumps(comparison, ensure_ascii=False),
                created_at,
            ),
        )
        comparison_id = int(cursor.lastrowid)
        row = connection.execute(
            "SELECT * FROM uploaded_discovered_comparisons WHERE id = ?",
            (comparison_id,),
        ).fetchone()
        return _record_from_row(row)


def list_mixed_comparisons(limit: int = 50) -> list[dict[str, Any]]:
    safe_limit = max(1, min(int(limit), 100))
    with get_connection() as connection:
        _ensure_table(connection)
        rows = connection.execute(
            """
            SELECT * FROM uploaded_discovered_comparisons
            ORDER BY created_at DESC, id DESC
            LIMIT ?
            """,
            (safe_limit,),
        ).fetchall()
    return [_record_from_row(row) for row in rows]


def get_mixed_comparison(comparison_id: int) -> dict[str, Any] | None:
    with get_connection() as connection:
        _ensure_table(connection)
        row = connection.execute(
            "SELECT * FROM uploaded_discovered_comparisons WHERE id = ?",
            (comparison_id,),
        ).fetchone()
    return _record_from_row(row) if row else None


def delete_mixed_comparison(comparison_id: int) -> bool:
    with get_connection() as connection:
        _ensure_table(connection)
        cursor = connection.execute(
            "DELETE FROM uploaded_discovered_comparisons WHERE id = ?",
            (comparison_id,),
        )
        return cursor.rowcount > 0
