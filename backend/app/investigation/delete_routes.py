from typing import Any

from fastapi import APIRouter, HTTPException

from app.database import get_connection

router = APIRouter(tags=["Uploaded Paper and Workspace Management"])


def _ensure_workspace_visibility_table(connection: Any) -> None:
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS workspace_hidden_uploads (
            paper_id INTEGER PRIMARY KEY,
            hidden_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    connection.commit()


@router.delete("/api/v1/papers/{paper_id}/investigation", status_code=200)
async def delete_uploaded_paper_investigation(paper_id: int) -> dict[str, object]:
    """Delete only a saved investigation; preserve the PDF and Library record."""
    if paper_id <= 0:
        raise HTTPException(status_code=422, detail="Invalid paper identifier.")

    try:
        with get_connection() as connection:
            paper = connection.execute(
                "SELECT id FROM papers WHERE id = ? AND identity_key LIKE 'upload:%'",
                (paper_id,),
            ).fetchone()
            if paper is None:
                raise HTTPException(status_code=404, detail="Uploaded paper was not found.")

            table = connection.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
                ("uploaded_paper_analyses",),
            ).fetchone()
            if table is None:
                raise HTTPException(
                    status_code=500,
                    detail="The uploaded-paper investigation table is not available.",
                )

            cursor = connection.execute(
                "DELETE FROM uploaded_paper_analyses WHERE paper_id = ?",
                (paper_id,),
            )
            deleted = cursor.rowcount > 0
            connection.commit()

        return {
            "success": True,
            "paper_id": paper_id,
            "deleted": deleted,
            "already_absent": not deleted,
            "document_kept": True,
            "library_record_kept": True,
        }
    except HTTPException:
        raise
    except Exception as exc:
        print(f"DELETE UPLOADED INVESTIGATION ERROR: {type(exc).__name__}: {exc}")
        raise HTTPException(
            status_code=500,
            detail="Could not delete the uploaded-paper investigation.",
        ) from exc


@router.get("/api/v1/papers/{paper_id}/investigation/status")
async def get_uploaded_paper_investigation_status(paper_id: int) -> dict[str, object]:
    if paper_id <= 0:
        raise HTTPException(status_code=422, detail="Invalid paper identifier.")

    with get_connection() as connection:
        row = connection.execute(
            "SELECT 1 FROM uploaded_paper_analyses WHERE paper_id = ? LIMIT 1",
            (paper_id,),
        ).fetchone()

    return {"paper_id": paper_id, "has_investigation": row is not None}


@router.get("/api/v1/workspace/uploads/hidden")
async def get_hidden_workspace_uploads() -> dict[str, list[int]]:
    """Return uploaded paper IDs hidden from Workspace. Library is unaffected."""
    with get_connection() as connection:
        _ensure_workspace_visibility_table(connection)
        rows = connection.execute(
            "SELECT paper_id FROM workspace_hidden_uploads ORDER BY hidden_at DESC"
        ).fetchall()

    return {"hidden_paper_ids": [int(row[0]) for row in rows]}


@router.delete("/api/v1/workspace/uploads/{paper_id}", status_code=200)
async def remove_upload_from_workspace(paper_id: int) -> dict[str, object]:
    """Hide an uploaded paper from Workspace only; retain its file and Library row."""
    if paper_id <= 0:
        raise HTTPException(status_code=422, detail="Invalid paper identifier.")

    with get_connection() as connection:
        _ensure_workspace_visibility_table(connection)
        paper = connection.execute(
            """
            SELECT p.id
            FROM papers AS p
            INNER JOIN uploaded_documents AS d ON d.paper_id = p.id
            WHERE p.id = ? AND p.identity_key LIKE 'upload:%'
            """,
            (paper_id,),
        ).fetchone()

        if paper is None:
            raise HTTPException(
                status_code=404,
                detail="Uploaded document was not found. No Library data was changed.",
            )

        connection.execute(
            """
            INSERT INTO workspace_hidden_uploads (paper_id)
            VALUES (?)
            ON CONFLICT(paper_id) DO NOTHING
            """,
            (paper_id,),
        )
        connection.commit()

    return {
        "success": True,
        "paper_id": paper_id,
        "removed_from_workspace": True,
        "uploaded_document_kept": True,
        "library_record_kept": True,
    }
