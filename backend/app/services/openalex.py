
from datetime import datetime, timezone
import re
from typing import Any

import httpx

from app.config import settings

OPENALEX_WORKS_URL = "https://api.openalex.org/works"


def reconstruct_abstract(
    inverted_index: dict[str, list[int]] | None,
) -> str:
    """Convert OpenAlex's word-position abstract index into readable text."""

    if not inverted_index:
        return ""

    positioned_words: dict[int, str] = {}

    for word, positions in inverted_index.items():
        for position in positions:
            positioned_words[position] = word

    if not positioned_words:
        return ""

    return " ".join(
        positioned_words[index]
        for index in sorted(positioned_words)
    )


def _arxiv_id_from_ids(
    ids: dict[str, Any] | None,
) -> str | None:
    if not ids:
        return None

    candidate = ids.get("arxiv")

    if not candidate:
        return None

    match = re.search(
        r"(\d{4}\.\d{4,5})(?:v\d+)?",
        str(candidate),
    )

    return match.group(1) if match else str(candidate).strip()


def normalize_openalex_work(
    work: dict[str, Any],
) -> dict[str, Any] | None:

    title = (work.get("title") or "").strip()

    if not title:
        return None

    authorships = work.get("authorships") or []

    authors = [
        item.get("author", {}).get("display_name", "").strip()
        for item in authorships[:30]
        if item.get("author", {}).get("display_name")
    ]

    primary_location = work.get("primary_location") or {}
    source = primary_location.get("source") or {}

    return {
        "doi": work.get("doi"),
        "arxiv_id": _arxiv_id_from_ids(work.get("ids")),
        "openalex_id": work.get("id"),
        "title": title,
        "abstract": reconstruct_abstract(
            work.get("abstract_inverted_index")
        ),
        "published_date": work.get("publication_date"),
        "authors": authors,
        "venue": source.get("display_name"),
        "url": (
            primary_location.get("landing_page_url")
            or work.get("id")
        ),
        "sources": ["openalex"],
        "cited_by_count": work.get("cited_by_count"),
    }


async def search_openalex(
    topic: str,
    limit: int,
) -> list[dict[str, Any]]:
    """Search OpenAlex by relevance, excluding future publications."""

    today = datetime.now(timezone.utc).date().isoformat()

    params: dict[str, Any] = {
        "search": topic,
        "per_page": max(1, min(int(limit), 100)),
        "sort": "relevance_score:desc",
        "filter": f"to_publication_date:{today}",
        "select": (
            "id,doi,title,publication_date,authorships,primary_location,"
            "cited_by_count,ids,abstract_inverted_index"
        ),
    }

    if settings.openalex_mailto:
        params["mailto"] = settings.openalex_mailto

    headers = {
        "User-Agent": "ScholarFlowAI/0.1 (research discovery prototype)"
    }

    async with httpx.AsyncClient(
        timeout=settings.request_timeout_seconds,
        headers=headers,
    ) as client:

        response = await client.get(
            OPENALEX_WORKS_URL,
            params=params,
        )

        response.raise_for_status()
        payload = response.json()

    results = payload.get("results", [])

    normalized = [
        normalize_openalex_work(item)
        for item in results
    ]

    return [
        item
        for item in normalized
        if item is not None
    ]
