"""PDF upload: validation, page text extraction and storage."""
import hashlib
import io
import re
from pathlib import Path
from typing import Any

from pypdf import PdfReader

from app.config import settings
from app.database import get_connection
from app.repositories import upsert_paper

MAX_PDF_BYTES = 20 * 1024 * 1024
MAX_PAGES = 200


class UploadError(Exception):
    def __init__(self, message: str, status_code: int = 422):
        super().__init__(message)
        self.status_code = status_code


def upload_path(sha256: str) -> Path:
    return Path(settings.database_path).resolve().parent / "uploads" / f"{sha256}.pdf"


def _extract(data: bytes) -> tuple[list[str], str, list[str]]:
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise UploadError("This PDF is password-protected. Upload an unlocked copy.")
        if len(reader.pages) > MAX_PAGES:
            raise UploadError(f"PDF exceeds the {MAX_PAGES}-page limit.", 413)
        pages = [(page.extract_text() or "").replace("\x00", "").strip() for page in reader.pages]
        meta = reader.metadata
        title = ((meta.title if meta else None) or "").strip()
        author = ((meta.author if meta else None) or "").strip()
    except UploadError:
        raise
    except Exception as exc:
        raise UploadError("The PDF is damaged or cannot be read.") from exc

    if not pages:
        raise UploadError("The PDF has no pages.")
    if sum(len(p) for p in pages) < 50 * len(pages):
        raise UploadError(
            "Very little text was found. This looks like a scanned or empty PDF; "
            "OCR is not supported yet."
        )
    separator = r"\s*(?:;|\band\b)\s*" if (";" in author or " and " in author) else r"\s*,\s*"
    authors = [a for a in re.split(separator, author) if a]
    return pages, title, authors


def _abstract(pages: list[str]) -> str:
    match = re.search(
        r"\babstract\b[\s:.\-—]*(.+?)(?=\n\s*(?:1\.?\s+)?(?:introduction|keywords|index terms)\b|$)",
        "\n".join(pages[:2]),
        re.IGNORECASE | re.DOTALL,
    )
    return " ".join(match.group(1).split())[:3000] if match else ""


def save_upload(filename: str, data: bytes) -> dict[str, Any]:
    if len(data) > MAX_PDF_BYTES:
        raise UploadError("PDF exceeds the 20 MB size limit.", 413)
    if not filename.lower().endswith(".pdf") or not data.startswith(b"%PDF-"):
        raise UploadError("Only PDF files are accepted.", 415)

    pages, title, authors = _extract(data)
    if not title:
        first_line = next((l.strip() for l in pages[0].splitlines() if len(l.strip()) > 8), "")
        title = first_line or Path(filename).stem

    sha256 = hashlib.sha256(data).hexdigest()
    path = upload_path(sha256)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)

    paper_id, is_new = upsert_paper({
        "identity_key": f"upload:{sha256}",
        "title": title[:500],
        "authors": authors,
        "abstract": _abstract(pages),
        "sources": ["uploaded"],
    })
    with get_connection() as connection:
        connection.executemany(
            "INSERT OR IGNORE INTO uploaded_pages (paper_id, sha256, page_number, text) "
            "VALUES (?, ?, ?, ?)",
            [(paper_id, sha256, number, text) for number, text in enumerate(pages, 1)],
        )
    return {"paper_id": paper_id, "title": title[:500], "authors": authors,
            "page_count": len(pages), "duplicate": not is_new}
