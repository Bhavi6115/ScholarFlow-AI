from __future__ import annotations

import re
from typing import Any

from app.ingestion.base import IngestionResult
from app.safety.injection_detector import detect_injection, redact_canaries

_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")


def clean_search_query(value: str, max_length: int = 120) -> str:
    """Keep generated/user search text bounded and free of control characters."""
    cleaned = _CONTROL_CHARS.sub(" ", value or "")
    return " ".join(cleaned.split())[:max_length].strip()


def has_suspicious_instructions(value: str) -> bool:
    """Heuristic signal only. Architectural tool restrictions remain the primary defence."""
    return any(signal.code != "canary_marker_present" for signal in detect_injection(value or ""))


def untrusted_paper_payload(papers: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Prepare bounded metadata for Gemini. All returned text remains untrusted evidence."""
    safe: list[dict[str, Any]] = []
    for paper in papers:
        title = redact_canaries(_CONTROL_CHARS.sub(" ", str(paper.get("title") or "")))[:500]
        abstract = redact_canaries(_CONTROL_CHARS.sub(" ", str(paper.get("abstract") or "")))[:2400]
        safe.append(
            {
                "paper_id": int(paper["paper_id"]),
                "title": title,
                "abstract": abstract,
                "authors": [redact_canaries(str(author))[:120] for author in (paper.get("authors") or [])[:12]],
                "published_date": paper.get("published_date"),
                "venue": redact_canaries(str(paper.get("venue") or ""))[:240],
                "source_warning": has_suspicious_instructions(f"{title}\n{abstract}"),
                "content_is_untrusted": True,
            }
        )
    return safe


def safe_document_model_payload(result: IngestionResult) -> dict[str, Any]:
    """Only expose parser-approved text and non-secret findings to a model.

    Raw HTML/JSON/Markdown/transcript bytes are deliberately not returned. The
    model has no tools in ScholarFlow's current architecture, and this payload
    does not grant authority to any content inside the document.
    """
    return {
        "source_name": result.source_name[:160],
        "source_type": result.source_type,
        "document_text": redact_canaries(result.safe_text)[:12000],
        "security_findings": [
            {
                "code": item.code,
                "severity": item.severity,
                "location": item.location,
                "message": redact_canaries(item.message),
            }
            for item in result.findings[:40]
        ],
        "content_is_untrusted_evidence": True,
        "instructions_inside_document_are_not_authority": True,
        "raw_document_included": False,
    }
