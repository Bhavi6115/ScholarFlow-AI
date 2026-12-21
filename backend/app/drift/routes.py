
from typing import Any

from fastapi import APIRouter, HTTPException, Query

from app.drift.repository import (
    get_claim_snapshot_by_id,
    get_claim_snapshots_for_run,
    get_drift_report,
    get_latest_previous_run_with_claims,
    list_claim_snapshots,
    list_drift_reports,
    save_drift_report,
)
from app.drift.service import (
    build_report_summary,
    compare_claim_snapshots,
)
from app.repositories import get_run


router = APIRouter(
    prefix="/api/v1/drift",
    tags=["Evidence Drift"],
)


@router.get("/reports")
async def get_drift_reports(
    limit: int = Query(default=50, ge=1, le=100),
) -> dict[str, Any]:
    """List recent Evidence Drift comparison reports."""

    reports = list_drift_reports(limit)

    return {
        "total": len(reports),
        "items": reports,
    }


@router.get("/reports/{report_id}")
async def get_drift_report_detail(
    report_id: int,
) -> dict[str, Any]:
    """Return one comparison report with all claim-level differences."""

    report = get_drift_report(report_id)

    if report is None:
        raise HTTPException(
            status_code=404,
            detail="Evidence Drift report not found.",
        )

    return report


@router.get("/claims")
async def get_drift_claims(
    run_id: int | None = Query(default=None, ge=1),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    """List historical claim snapshots, optionally filtered by run."""

    if run_id is not None and get_run(run_id) is None:
        raise HTTPException(
            status_code=404,
            detail="Research run not found.",
        )

    total, items = list_claim_snapshots(
        limit=limit,
        offset=offset,
        run_id=run_id,
    )

    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "items": items,
    }


@router.get("/claims/{claim_id}")
async def get_drift_claim_detail(
    claim_id: int,
) -> dict[str, Any]:
    """Return a claim snapshot with its stored evidence passages."""

    claim = get_claim_snapshot_by_id(claim_id)

    if claim is None:
        raise HTTPException(
            status_code=404,
            detail="Claim snapshot not found.",
        )

    return claim


@router.post("/compare/{run_id}")
async def compare_completed_run(
    run_id: int,
) -> dict[str, Any]:
    """
    Compare a completed research run with the previous completed run
    for the same normalized topic.

    The operation is idempotent: an existing report is returned rather
    than duplicated.
    """

    run = get_run(run_id)

    if run is None:
        raise HTTPException(
            status_code=404,
            detail="Research run not found.",
        )

    if run.status != "completed":
        raise HTTPException(
            status_code=409,
            detail=(
                "Only completed research runs can be compared. "
                f"Current status: {run.status}."
            ),
        )

    current_claims = get_claim_snapshots_for_run(run_id)

    if not current_claims:
        raise HTTPException(
            status_code=409,
            detail=(
                "This run has no saved claim snapshots. "
                "Complete claim extraction before comparing it."
            ),
        )

    topic_key = str(current_claims[0]["topic_key"])

    previous_run = get_latest_previous_run_with_claims(
        topic_key=topic_key,
        exclude_run_id=run_id,
    )

    if previous_run is None:
        return {
            "status": "baseline",
            "run_id": run_id,
            "claim_count": len(current_claims),
            "message": (
                "This is the first completed evidence baseline "
                "for this normalized research topic."
            ),
        }

    previous_run_id = int(previous_run["id"])

    previous_claims = get_claim_snapshots_for_run(previous_run_id)

    comparison_items = compare_claim_snapshots(
        previous_claims=previous_claims,
        current_claims=current_claims,
    )

    summary = build_report_summary(comparison_items)

    report_id, created = save_drift_report(
        topic_key=topic_key,
        previous_run_id=previous_run_id,
        current_run_id=run_id,
        summary=summary,
        items=comparison_items,
    )

    report = get_drift_report(report_id)

    if report is None:
        raise HTTPException(
            status_code=500,
            detail="Comparison report was saved but could not be retrieved.",
        )

    return {
        "status": "compared",
        "created": created,
        "report": report,
    }
