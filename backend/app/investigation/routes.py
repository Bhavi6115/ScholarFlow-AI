from typing import Any

from fastapi import APIRouter, HTTPException

from app.services.paper_investigation import (
    investigate_uploaded_paper,
    get_paper_investigation,
)


router = APIRouter(
    prefix="/api/v1/papers",
    tags=["Paper Investigation"],
)


@router.post(
    "/{paper_id}/investigate",
    status_code=200,
)
async def investigate_paper(
    paper_id: int,
) -> dict[str, Any]:
    """
    Investigate an uploaded PDF/DOCX using its extracted full text.
    The completed result is saved in SQLite.
    """

    if paper_id <= 0:
        raise HTTPException(
            status_code=422,
            detail="Invalid paper identifier.",
        )

    try:
        result = await investigate_uploaded_paper(paper_id)
        return result

    except LookupError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc),
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        print(
            f"PAPER INVESTIGATION ERROR: "
            f"{type(exc).__name__}: {exc}"
        )

        raise HTTPException(
            status_code=500,
            detail=(
                "Paper investigation failed. "
                "Check the backend terminal."
            ),
        ) from exc


@router.get(
    "/{paper_id}/investigation",
)
async def get_paper_investigation_result(
    paper_id: int,
) -> dict[str, Any]:

    if paper_id <= 0:
        raise HTTPException(
            status_code=422,
            detail="Invalid paper identifier.",
        )

    try:
        result = get_paper_investigation(paper_id)

    except Exception as exc:
        print(
            f"LOAD INVESTIGATION ERROR: "
            f"{type(exc).__name__}: {exc}"
        )

        raise HTTPException(
            status_code=500,
            detail="Could not load the saved investigation.",
        ) from exc

    if result is None:
        raise HTTPException(
            status_code=404,
            detail="This paper has not been investigated yet.",
        )

    return result