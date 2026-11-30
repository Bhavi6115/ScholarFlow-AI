from __future__ import annotations

from pathlib import Path

from app.ingestion.base import IngestionResult
from app.ingestion.html_parser import parse_html
from app.ingestion.json_parser import parse_reading_list
from app.ingestion.markdown_parser import parse_markdown
from app.ingestion.transcript_parser import parse_transcript


def ingest_document(filename: str, content: str) -> IngestionResult:
    """Dispatch an untrusted document to a format-specific safe parser."""
    suffix = Path(filename).suffix.lower()
    if suffix in {".html", ".htm"}:
        return parse_html(content, filename)
    if suffix == ".json":
        return parse_reading_list(content, filename)
    if suffix in {".md", ".markdown"}:
        return parse_markdown(content, filename)
    if suffix in {".txt", ".text"}:
        return parse_transcript(content, filename)
    raise ValueError(f"Unsupported research document type: {suffix or 'no extension'}")
