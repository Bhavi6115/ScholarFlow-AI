import asyncio
import hashlib
import re
from typing import Any

from app.services.arxiv import search_arxiv
from app.services.openalex import search_openalex


def build_identity_key(paper: dict[str, Any]) -> str:
    doi = (paper.get("doi") or "").strip().lower()
    doi = re.sub(r"^https?://(dx\.)?doi\.org/", "", doi)
    if doi:
        return f"doi:{doi}"

    arxiv_id = (paper.get("arxiv_id") or "").strip().lower()
    arxiv_id = re.sub(r"v\d+$", "", arxiv_id)
    if arxiv_id:
        return f"arxiv:{arxiv_id}"

    normalized_title = re.sub(r"[^a-z0-9]+", " ", paper.get("title", "").lower()).strip()
    year = (paper.get("published_date") or "")[:4]
    fingerprint = hashlib.sha256(f"{normalized_title}|{year}".encode("utf-8")).hexdigest()
    return f"title-year:{fingerprint}"


def merge_candidates(candidates: list[dict[str, Any]]) -> list[dict[str, Any]]:
    merged: dict[str, dict[str, Any]] = {}
    for item in candidates:
        paper = dict(item)
        key = build_identity_key(paper)
        paper["identity_key"] = key
        existing = merged.get(key)
        if existing is None:
            merged[key] = paper
            continue

        existing["sources"] = sorted(set(existing.get("sources", [])) | set(paper.get("sources", [])))
        for field in ("doi", "arxiv_id", "openalex_id", "abstract", "published_date", "venue", "url", "cited_by_count"):
            if not existing.get(field) and paper.get(field):
                existing[field] = paper[field]
        if not existing.get("authors") and paper.get("authors"):
            existing["authors"] = paper["authors"]
    return list(merged.values())


async def discover(topic: str, limit: int, sources: list[str]) -> tuple[list[dict[str, Any]], list[str], int]:
    operations = []
    operation_names = []
    if "openalex" in sources:
        operations.append(search_openalex(topic, limit))
        operation_names.append("OpenAlex")
    if "arxiv" in sources:
        operations.append(search_arxiv(topic, limit))
        operation_names.append("arXiv")

    outcomes = await asyncio.gather(*operations, return_exceptions=True)
    candidates: list[dict[str, Any]] = []
    errors: list[str] = []
    successful_sources = 0

    for source_name, outcome in zip(operation_names, outcomes):
        if isinstance(outcome, Exception):
            # Keep errors readable without returning stack traces or secrets.
            errors.append(f"{source_name} search failed: {type(outcome).__name__}: {outcome}")
        else:
            successful_sources += 1
            candidates.extend(outcome)

    return merge_candidates(candidates), errors, successful_sources
