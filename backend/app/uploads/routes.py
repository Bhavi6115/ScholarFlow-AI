from typing import Any

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.uploads.service import MAX_PDF_BYTES, UploadError, save_upload

router = APIRouter(prefix="/api/v1/uploads", tags=["uploads"])


@router.post("", status_code=201)
def upload_pdf(file: UploadFile = File(...)) -> dict[str, Any]:
    try:
        return save_upload(file.filename or "", file.file.read(MAX_PDF_BYTES + 1))
    except UploadError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
