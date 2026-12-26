import hashlib
import io
import json
import uuid
import zipfile

from datetime import datetime, timezone
from pathlib import Path

from docx import Document
from pypdf import PdfReader

from app.database import get_connection
from app.repositories import upsert_paper


MAX_UPLOAD_BYTES = 20 * 1024 * 1024
MAX_DOCX_EXPANDED_BYTES = 100 * 1024 * 1024

UPLOAD_DIR = (
    Path(__file__).resolve().parents[2]
    / "storage"
    / "uploads"
)


# ---------------------------------------------------------
# DATABASE TABLE
# ---------------------------------------------------------

def ensure_upload_table() -> None:
    """Create upload metadata storage without changing existing tables."""

    with get_connection() as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS uploaded_documents (
                paper_id INTEGER PRIMARY KEY
                    REFERENCES papers(id) ON DELETE CASCADE,

                original_filename TEXT NOT NULL,

                stored_filename TEXT NOT NULL UNIQUE,

                extension TEXT NOT NULL,

                content_type TEXT NOT NULL,

                extracted_text TEXT NOT NULL,

                segments_json TEXT NOT NULL DEFAULT '[]',

                created_at TEXT NOT NULL
            )
            """
        )


# ---------------------------------------------------------
# PDF TEXT EXTRACTION
# ---------------------------------------------------------

def _extract_pdf(
    content: bytes,
) -> tuple[str, list[dict]]:

    if b"%PDF-" not in content[:1024]:
        raise ValueError(
            "This does not appear to be a valid PDF file."
        )

    try:
        reader = PdfReader(
            io.BytesIO(content),
            strict=False,
        )

        if reader.is_encrypted:
            try:
                decrypted = reader.decrypt("")

            except Exception:
                decrypted = 0

            if not decrypted:
                raise ValueError(
                    "This PDF is password-protected. "
                    "Upload an unlocked copy."
                )

        segments = []

        for page_number, page in enumerate(
            reader.pages,
            start=1,
        ):
            page_text = (
                page.extract_text() or ""
            ).strip()

            segments.append(
                {
                    "page": page_number,
                    "text": page_text,
                }
            )

        extracted_text = "\n\n".join(
            segment["text"]
            for segment in segments
            if segment["text"]
        ).strip()

    except ValueError:
        raise

    except Exception as exc:
        raise ValueError(
            "Could not read this PDF. Please check that the file is valid."
        ) from exc

    if not extracted_text:
        raise ValueError(
            "No selectable text was found. "
            "This may be a scanned PDF."
        )

    return extracted_text, segments


# ---------------------------------------------------------
# WORD DOCX TEXT EXTRACTION
# ---------------------------------------------------------

def _extract_docx(
    content: bytes,
) -> tuple[str, list[dict]]:

    try:
        with zipfile.ZipFile(
            io.BytesIO(content)
        ) as archive:

            names = set(archive.namelist())

            if "word/document.xml" not in names:
                raise ValueError(
                    "This is not a valid Word DOCX document."
                )

            expanded_size = sum(
                item.file_size
                for item in archive.infolist()
            )

            if expanded_size > MAX_DOCX_EXPANDED_BYTES:
                raise ValueError(
                    "The Word document is too large to process."
                )

        document = Document(
            io.BytesIO(content)
        )

        segments = []

        # Extract paragraphs.
        for paragraph_number, paragraph in enumerate(
            document.paragraphs,
            start=1,
        ):
            paragraph_text = paragraph.text.strip()

            if paragraph_text:
                segments.append(
                    {
                        "paragraph": paragraph_number,
                        "text": paragraph_text,
                    }
                )

        # Extract tables.
        for table_number, table in enumerate(
            document.tables,
            start=1,
        ):
            rows = []

            for row in table.rows:
                cells = [
                    cell.text.strip()
                    for cell in row.cells
                    if cell.text.strip()
                ]

                if cells:
                    rows.append(
                        " | ".join(cells)
                    )

            if rows:
                segments.append(
                    {
                        "table": table_number,
                        "text": "\n".join(rows),
                    }
                )

        extracted_text = "\n\n".join(
            segment["text"]
            for segment in segments
        ).strip()

    except ValueError:
        raise

    except zipfile.BadZipFile as exc:
        raise ValueError(
            "The Word document is corrupted or invalid."
        ) from exc

    except Exception as exc:
        raise ValueError(
            "Could not read this Word document."
        ) from exc

    if not extracted_text:
        raise ValueError(
            "No readable text was found in this Word document."
        )

    return extracted_text, segments


# ---------------------------------------------------------
# SAVE UPLOADED DOCUMENT
# ---------------------------------------------------------

def save_uploaded_document(
    filename: str,
    content: bytes,
    content_type: str,
) -> dict:

    if not content:
        raise ValueError(
            "The selected file is empty."
        )

    if len(content) > MAX_UPLOAD_BYTES:
        raise ValueError(
            "File size must be below 20 MB."
        )

    # Sanitize the original filename.
    safe_filename = (
        filename or "research-document"
    ).replace("\\", "/")

    safe_filename = safe_filename.split("/")[-1][:255]

    extension = Path(safe_filename).suffix.lower()

    # Extract based on file format.
    if extension == ".pdf":
        extracted_text, segments = _extract_pdf(content)
        file_format = "PDF"

    elif extension == ".docx":
        extracted_text, segments = _extract_docx(content)
        file_format = "Word document"

    else:
        raise ValueError(
            "Unsupported format. Please upload a PDF or Word DOCX file."
        )

    if not extracted_text.strip():
        raise ValueError(
            "No readable text was found in the document."
        )

    ensure_upload_table()

    # Use file content hash to avoid duplicate records.
    digest = hashlib.sha256(content).hexdigest()

    title = (
        Path(safe_filename).stem.strip()
        or "Uploaded research paper"
    )

    # Save the uploaded paper in the existing papers library.
    paper_id, _ = upsert_paper(
        {
            "identity_key": f"upload:{digest}",
            "title": title[:240],
            "abstract": extracted_text[:2000],
            "authors": [],
            "sources": ["upload"],
            "url": None,
            "venue": "User uploaded document",
        }
    )

    UPLOAD_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    stored_filename = (
        f"{uuid.uuid4().hex}{extension}"
    )

    stored_path = UPLOAD_DIR / stored_filename

    stored_path.write_bytes(content)

    old_filename = None

    try:
        with get_connection() as connection:

            old_record = connection.execute(
                """
                SELECT stored_filename
                FROM uploaded_documents
                WHERE paper_id = ?
                """,
                (paper_id,),
            ).fetchone()

            if old_record:
                old_filename = old_record["stored_filename"]

            connection.execute(
                """
                INSERT INTO uploaded_documents (
                    paper_id,
                    original_filename,
                    stored_filename,
                    extension,
                    content_type,
                    extracted_text,
                    segments_json,
                    created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)

                ON CONFLICT(paper_id) DO UPDATE SET
                    original_filename = excluded.original_filename,
                    stored_filename = excluded.stored_filename,
                    extension = excluded.extension,
                    content_type = excluded.content_type,
                    extracted_text = excluded.extracted_text,
                    segments_json = excluded.segments_json,
                    created_at = excluded.created_at
                """,
                (
                    paper_id,
                    safe_filename,
                    stored_filename,
                    extension,
                    content_type,
                    extracted_text,
                    json.dumps(segments),
                    datetime.now(timezone.utc).isoformat(),
                ),
            )

    except Exception:
        stored_path.unlink(missing_ok=True)
        raise

    # Remove the previous physical copy if replacing a document.
    if old_filename and old_filename != stored_filename:
        (
            UPLOAD_DIR / old_filename
        ).unlink(missing_ok=True)

    # Always return a dictionary to FastAPI.
    return {
        "id": paper_id,
        "paper_id": paper_id,
        "title": title,
        "filename": safe_filename,
        "format": file_format,
        "uploaded": True,
        "segment_count": len(segments),
        "character_count": len(extracted_text),
        "abstract": extracted_text[:2000],
    }


# ---------------------------------------------------------
# RETRIEVE EXTRACTED DOCUMENT CONTENT
# ---------------------------------------------------------

def get_uploaded_document(
    paper_id: int,
) -> dict | None:

    ensure_upload_table()

    with get_connection() as connection:

        record = connection.execute(
            """
            SELECT *
            FROM uploaded_documents
            WHERE paper_id = ?
            """,
            (paper_id,),
        ).fetchone()

    if not record:
        return None

    return {
        "paper_id": record["paper_id"],
        "filename": record["original_filename"],
        "format": record["extension"].lstrip(".").upper(),
        "extracted_text": record["extracted_text"],
        "segments": json.loads(
            record["segments_json"] or "[]"
        ),
        "created_at": record["created_at"],
    }