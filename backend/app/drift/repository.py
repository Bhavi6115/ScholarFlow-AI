
from datetime import datetime, timezone
from typing import Any

from app.database import get_connection


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def save_claim_snapshots(
    run_id: int,
    topic_key: str,
    claims: list[dict[str, Any]],
) -> list[int]:
    """Save immutable claim snapshots and their source evidence."""

    saved_ids: list[int] = []

    with get_connection() as connection:
        for claim in claims:
            claim_text = str(claim.get("claim_text") or "").strip()
            claim_key = str(claim.get("claim_key") or "").strip()

            if not claim_text or not claim_key:
                continue

            existing = connection.execute(
                """
                SELECT id
                FROM drift_claim_snapshots
                WHERE run_id = ? AND claim_key = ?
                """,
                (run_id, claim_key),
            ).fetchone()

            if existing:
                saved_ids.append(int(existing["id"]))
                continue

            cursor = connection.execute(
                """
                INSERT INTO drift_claim_snapshots (
                    run_id, topic_key, claim_text, claim_key,
                    support_status, confidence, source_scope, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    run_id,
                    topic_key,
                    claim_text,
                    claim_key,
                    str(claim.get("support_status") or "unclear"),
                    claim.get("confidence"),
                    str(claim.get("source_scope") or "abstracts"),
                    _utc_now(),
                ),
            )

            snapshot_id = int(cursor.lastrowid)
            saved_ids.append(snapshot_id)

            for evidence in claim.get("evidence") or []:
                paper_id = evidence.get("paper_id")

                if paper_id is None:
                    continue

                connection.execute(
                    """
                    INSERT INTO drift_claim_evidence (
                        claim_snapshot_id, paper_id, paper_title,
                        paper_url, paper_doi, abstract_snapshot,
                        evidence_quote, stance, verified, created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        snapshot_id,
                        int(paper_id),
                        str(evidence.get("paper_title") or "Untitled paper"),
                        evidence.get("paper_url"),
                        evidence.get("paper_doi"),
                        str(evidence.get("abstract_snapshot") or ""),
                        str(evidence.get("evidence_quote") or ""),
                        str(evidence.get("stance") or "unclear"),
                        int(bool(evidence.get("verified"))),
                        _utc_now(),
                    ),
                )

    return saved_ids


def get_claim_snapshots_for_run(
    run_id: int,
) -> list[dict[str, Any]]:
    """Return claim snapshots and evidence for one research run."""

    with get_connection() as connection:
        claim_rows = connection.execute(
            """
            SELECT *
            FROM drift_claim_snapshots
            WHERE run_id = ?
            ORDER BY id ASC
            """,
            (run_id,),
        ).fetchall()

        if not claim_rows:
            return []

        claim_ids = [int(row["id"]) for row in claim_rows]
        placeholders = ",".join("?" for _ in claim_ids)

        evidence_rows = connection.execute(
            f"""
            SELECT *
            FROM drift_claim_evidence
            WHERE claim_snapshot_id IN ({placeholders})
            ORDER BY id ASC
            """,
            claim_ids,
        ).fetchall()

    evidence_by_claim: dict[int, list[dict[str, Any]]] = {
        claim_id: [] for claim_id in claim_ids
    }

    for row in evidence_rows:
        item = dict(row)
        evidence_by_claim[int(item["claim_snapshot_id"])].append(item)

    results = []

    for row in claim_rows:
        item = dict(row)
        item["evidence"] = evidence_by_claim[int(item["id"])]
        results.append(item)

    return results


def get_latest_previous_run_with_claims(
    topic_key: str,
    exclude_run_id: int,
) -> dict[str, Any] | None:
    """
    Find the latest completed run for the same topic that occurred
    before the current run.
    """

    with get_connection() as connection:
        row = connection.execute(
            """
            SELECT
                rr.id,
                rr.topic,
                rr.status,
                rr.started_at,
                rr.completed_at
            FROM research_runs AS rr
            INNER JOIN drift_claim_snapshots AS claims
                ON claims.run_id = rr.id
            INNER JOIN research_runs AS current_run
                ON current_run.id = ?
            WHERE claims.topic_key = ?
              AND rr.id != current_run.id
              AND rr.status = 'completed'
              AND (
                    COALESCE(rr.completed_at, rr.started_at)
                        < current_run.started_at
                    OR (
                        COALESCE(rr.completed_at, rr.started_at)
                            = current_run.started_at
                        AND rr.id < current_run.id
                    )
              )
            GROUP BY rr.id
            ORDER BY
                COALESCE(rr.completed_at, rr.started_at) DESC,
                rr.id DESC
            LIMIT 1
            """,
            (exclude_run_id, topic_key),
        ).fetchone()

    return dict(row) if row else None


def get_claim_snapshot_by_id(
    claim_snapshot_id: int,
) -> dict[str, Any] | None:
    """Return one claim snapshot with its stored evidence."""

    with get_connection() as connection:
        claim = connection.execute(
            """
            SELECT *
            FROM drift_claim_snapshots
            WHERE id = ?
            """,
            (claim_snapshot_id,),
        ).fetchone()

        if not claim:
            return None

        evidence_rows = connection.execute(
            """
            SELECT *
            FROM drift_claim_evidence
            WHERE claim_snapshot_id = ?
            ORDER BY id ASC
            """,
            (claim_snapshot_id,),
        ).fetchall()

    result = dict(claim)
    result["evidence"] = [dict(row) for row in evidence_rows]

    return result


def list_claim_snapshots(
    limit: int = 50,
    offset: int = 0,
    run_id: int | None = None,
) -> tuple[int, list[dict[str, Any]]]:
    """Return paginated claim snapshots without loading all evidence."""

    safe_limit = max(1, min(int(limit), 100))
    safe_offset = max(0, int(offset))

    with get_connection() as connection:
        if run_id is None:
            total = connection.execute(
                "SELECT COUNT(*) FROM drift_claim_snapshots"
            ).fetchone()[0]

            rows = connection.execute(
                """
                SELECT *
                FROM drift_claim_snapshots
                ORDER BY created_at DESC, id DESC
                LIMIT ? OFFSET ?
                """,
                (safe_limit, safe_offset),
            ).fetchall()
        else:
            total = connection.execute(
                """
                SELECT COUNT(*)
                FROM drift_claim_snapshots
                WHERE run_id = ?
                """,
                (run_id,),
            ).fetchone()[0]

            rows = connection.execute(
                """
                SELECT *
                FROM drift_claim_snapshots
                WHERE run_id = ?
                ORDER BY created_at DESC, id DESC
                LIMIT ? OFFSET ?
                """,
                (run_id, safe_limit, safe_offset),
            ).fetchall()

    return int(total), [dict(row) for row in rows]


def save_drift_report(
    topic_key: str,
    previous_run_id: int,
    current_run_id: int,
    summary: str,
    items: list[dict[str, Any]],
) -> tuple[int, bool]:
    """Save one comparison report without creating duplicate reports."""

    with get_connection() as connection:
        cursor = connection.execute(
            """
            INSERT OR IGNORE INTO evidence_drift_reports (
                topic_key, previous_run_id, current_run_id,
                summary, created_at
            )
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                topic_key,
                previous_run_id,
                current_run_id,
                summary,
                _utc_now(),
            ),
        )

        if cursor.rowcount == 0:
            existing = connection.execute(
                """
                SELECT id
                FROM evidence_drift_reports
                WHERE previous_run_id = ? AND current_run_id = ?
                """,
                (previous_run_id, current_run_id),
            ).fetchone()

            if not existing:
                raise RuntimeError(
                    "Existing drift report could not be retrieved."
                )

            return int(existing["id"]), False

        report_id = int(cursor.lastrowid)

        for item in items:
            connection.execute(
                """
                INSERT INTO evidence_drift_items (
                    report_id,
                    previous_claim_snapshot_id,
                    current_claim_snapshot_id,
                    previous_claim_text,
                    current_claim_text,
                    previous_support_status,
                    current_support_status,
                    drift_type,
                    explanation,
                    created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    report_id,
                    item.get("previous_claim_snapshot_id"),
                    item.get("current_claim_snapshot_id"),
                    str(item.get("previous_claim_text") or ""),
                    str(item.get("current_claim_text") or ""),
                    item.get("previous_support_status"),
                    item.get("current_support_status"),
                    str(item.get("drift_type") or "insufficient_evidence"),
                    str(item.get("explanation") or ""),
                    _utc_now(),
                ),
            )

    return report_id, True


def get_drift_report(report_id: int) -> dict[str, Any] | None:
    """Load a report with its detailed claim comparisons."""

    with get_connection() as connection:
        report = connection.execute(
            """
            SELECT *
            FROM evidence_drift_reports
            WHERE id = ?
            """,
            (report_id,),
        ).fetchone()

        if not report:
            return None

        items = connection.execute(
            """
            SELECT *
            FROM evidence_drift_items
            WHERE report_id = ?
            ORDER BY id ASC
            """,
            (report_id,),
        ).fetchall()

    result = dict(report)
    result["items"] = [dict(item) for item in items]

    return result


def list_drift_reports(limit: int = 50) -> list[dict[str, Any]]:
    """List recent comparison reports."""

    safe_limit = max(1, min(int(limit), 100))

    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT *
            FROM evidence_drift_reports
            ORDER BY created_at DESC, id DESC
            LIMIT ?
            """,
            (safe_limit,),
        ).fetchall()

    return [dict(row) for row in rows]
