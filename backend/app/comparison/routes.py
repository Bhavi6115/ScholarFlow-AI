from typing import Any

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.comparison.repository import (
    delete_mixed_comparison,
    get_mixed_comparison,
    list_comparison_options,
    list_mixed_comparisons,
)
from app.services.uploaded_discovered_comparison import (
    compare_uploaded_with_discovered_paper,
)


router = APIRouter(
    prefix="/api/v1/mixed-comparisons",
    tags=["Uploaded vs Discovered Paper Comparison"],
)


class MixedComparisonCreate(BaseModel):
    uploaded_paper_id: int = Field(gt=0)
    discovered_paper_id: int = Field(gt=0)


@router.get("/options", response_model=dict[str, list[dict[str, Any]]])
async def get_mixed_comparison_options() -> dict[str, list[dict[str, Any]]]:
    """Papers eligible for mixed comparison (each must already be analysed)."""
    try:
        return list_comparison_options()
    except Exception as exc:
        print(f"MIXED COMPARISON OPTIONS ERROR: {type(exc).__name__}: {exc}")
        raise HTTPException(
            status_code=500,
            detail="Could not load papers available for comparison.",
        ) from exc


@router.post("", status_code=201, response_model=dict[str, Any])
async def create_mixed_comparison(
    request: MixedComparisonCreate,
) -> dict[str, Any]:
    """Generate and persist an uploaded-vs-discovered paper comparison."""
    try:
        return await compare_uploaded_with_discovered_paper(
            request.uploaded_paper_id,
            request.discovered_paper_id,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        print(f"MIXED COMPARISON ERROR: {type(exc).__name__}: {exc}")
        raise HTTPException(
            status_code=500,
            detail="Could not compare these papers. Check the backend terminal for details.",
        ) from exc


@router.get("", response_model=list[dict[str, Any]])
async def get_mixed_comparisons(
    limit: int = Query(default=50, ge=1, le=100),
) -> list[dict[str, Any]]:
    try:
        return list_mixed_comparisons(limit)
    except Exception as exc:
        print(f"MIXED COMPARISON HISTORY ERROR: {type(exc).__name__}: {exc}")
        raise HTTPException(
            status_code=500,
            detail="Could not load saved mixed comparisons.",
        ) from exc


@router.get("/{comparison_id}", response_model=dict[str, Any])
async def get_mixed_comparison_detail(
    comparison_id: int,
) -> dict[str, Any]:
    if comparison_id <= 0:
        raise HTTPException(status_code=422, detail="Invalid comparison identifier.")
    comparison = get_mixed_comparison(comparison_id)
    if comparison is None:
        raise HTTPException(status_code=404, detail="Saved comparison was not found.")
    return comparison


@router.delete("/{comparison_id}")
async def remove_mixed_comparison(comparison_id: int) -> dict[str, Any]:
    if comparison_id <= 0:
        raise HTTPException(status_code=422, detail="Invalid comparison identifier.")
    deleted = delete_mixed_comparison(comparison_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Saved comparison was not found.")
    return {"deleted": True, "comparison_id": comparison_id}
