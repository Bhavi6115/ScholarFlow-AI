
import asyncio
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any

import httpx

from app.config import settings

ARXIV_QUERY_URL = "https://export.arxiv.org/api/query"

ATOM_NS = "http://www.w3.org/2005/Atom"
ARXIV_NS = "http://arxiv.org/schemas/atom"

_ARXIV_REQUEST_LOCK = asyncio.Lock()
_LAST_ARXIV_REQUEST_STARTED = 0.0
_ARXIV_MIN_REQUEST_INTERVAL_SECONDS = 3.0


async def _respect_arxiv_rate_limit() -> None:
    """Keep sequential arXiv requests at least three seconds apart."""

    global _LAST_ARXIV_REQUEST_STARTED

    async with _ARXIV_REQUEST_LOCK:
        elapsed = time.monotonic() - _LAST_ARXIV_REQUEST_STARTED

        wait_seconds = (
            _ARXIV_MIN_REQUEST_INTERVAL_SECONDS - elapsed
        )

        if wait_seconds > 0:
            await asyncio.sleep(wait_seconds)

        _LAST_ARXIV_REQUEST_STARTED = time.monotonic()


def canonical_arxiv_id(raw_id: str) -> str:
    tail = raw_id.rstrip("/").split("/")[-1]

    return re.sub(r"v\d+$", "", tail)


def _text(
    element: ET.Element,
    path: str,
) -> str | None:

    found = element.find(path)

    if found is None or found.text is None:
        return None

    return " ".join(found.text.split())


def parse_arxiv_feed(
    xml_text: str,
) -> list[dict[str, Any]]:

    root = ET.fromstring(xml_text)

    papers: list[dict[str, Any]] = []

    for entry in root.findall(f"{{{ATOM_NS}}}entry"):

        raw_id = _text(
            entry,
            f"{{{ATOM_NS}}}id",
        )

        title = _text(
            entry,
            f"{{{ATOM_NS}}}title",
        )

        if not raw_id or not title:
            continue

        authors = [
            " ".join((node.text or "").split())
            for node in entry.findall(
                f"{{{ATOM_NS}}}author/{{{ATOM_NS}}}name"
            )
            if node.text
        ]

        published = _text(
            entry,
            f"{{{ATOM_NS}}}published",
        )

        abstract = _text(
            entry,
            f"{{{ATOM_NS}}}summary",
        ) or ""

        doi = _text(
            entry,
            f"{{{ARXIV_NS}}}doi",
        )

        journal_ref = _text(
            entry,
            f"{{{ARXIV_NS}}}journal_ref",
        )

        primary_category = entry.find(
            f"{{{ARXIV_NS}}}primary_category"
        )

        category = (
            primary_category.attrib.get("term")
            if primary_category is not None
            else None
        )

        arxiv_id = canonical_arxiv_id(raw_id)

        papers.append(
            {
                "doi": doi,
                "arxiv_id": arxiv_id,
                "openalex_id": None,
                "title": title,
                "abstract": abstract,
                "published_date": (
                    published[:10] if published else None
                ),
                "authors": authors[:30],
                "venue": journal_ref or category,
                "url": f"https://arxiv.org/abs/{arxiv_id}",
                "sources": ["arxiv"],
                "cited_by_count": None,
            }
        )

    return papers


def _is_current_and_usable(
    paper: dict[str, Any],
) -> bool:
    """Reject future-dated or abstract-less records."""

    published_date = paper.get("published_date")
    abstract = str(paper.get("abstract") or "").strip()

    if not published_date or len(abstract) < 80:
        return False

    try:
        published = datetime.strptime(
            str(published_date)[:10],
            "%Y-%m-%d",
        ).date()
    except ValueError:
        return False

    today = datetime.now(timezone.utc).date()

    return published <= today


async def search_arxiv(
    topic: str,
    limit: int,
) -> list[dict[str, Any]]:
    """Search arXiv by relevance and exclude future-dated records."""

    safe_limit = max(1, min(int(limit), 100))

    # Fetch extra records so filtering does not leave too few results.
    fetch_limit = min(safe_limit * 3, 100)

    params = {
        "search_query": f"all:{topic}",
        "start": 0,
        "max_results": fetch_limit,
        "sortBy": "relevance",
        "sortOrder": "descending",
    }

    headers = {
        "User-Agent": "ScholarFlowAI/0.1 (research discovery prototype)"
    }

    await _respect_arxiv_rate_limit()

    async with httpx.AsyncClient(
        timeout=settings.request_timeout_seconds,
        headers=headers,
    ) as client:

        response = await client.get(
            ARXIV_QUERY_URL,
            params=params,
        )

        response.raise_for_status()

        parsed_papers = parse_arxiv_feed(response.text)

    eligible = [
        paper
        for paper in parsed_papers
        if _is_current_and_usable(paper)
    ]

    return eligible[:safe_limit]
