
import hashlib
import re
import unicodedata
from datetime import date, datetime, timezone
from typing import Any

from app.agent.gemini import extract_research_claims


MIN_RELEVANCE_SCORE = 0.4

ALLOWED_STANCES = {
    "supports",
    "contradicts",
    "contextual",
    "unclear",
}


def normalize_text(value: str) -> str:
    """Normalize text for conservative quotation matching."""

    value = unicodedata.normalize("NFKC", value or "").casefold()
    value = re.sub(r"[^\w]+", " ", value, flags=re.UNICODE)

    return " ".join(value.split())


def normalize_claim_key(claim_text: str) -> str:
    """Create a stable identifier for an equivalent normalized claim."""

    normalized = normalize_text(claim_text)

    if not normalized:
        raise ValueError("A claim cannot be empty.")

    return hashlib.sha256(
        normalized.encode("utf-8")
    ).hexdigest()


def verify_quote(
    quote: str,
    abstract: str,
) -> bool:
    """
    Verify that a proposed quotation appears in its original abstract.

    This checks text presence, not scientific truth.
    """

    normalized_quote = normalize_text(quote)
    normalized_abstract = normalize_text(abstract)

    if not normalized_quote or not normalized_abstract:
        return False

    if len(normalized_quote.split()) < 4:
        return False

    return normalized_quote in normalized_abstract


def is_future_dated(
    published_date: str | None,
    today: date | None = None,
) -> bool:
    """Identify records with a publication date later than today."""

    if not published_date:
        return False

    raw_date = str(published_date).strip()

    try:
        parsed_date = date.fromisoformat(raw_date[:10])
    except ValueError:
        try:
            parsed_date = date(int(raw_date[:4]), 1, 1)
        except (ValueError, TypeError):
            return False

    reference_date = today or datetime.now(timezone.utc).date()

    return parsed_date > reference_date


def _derive_support_status(
    evidence: list[dict[str, Any]],
) -> str:
    """Derive a status only from quotations verified against abstracts."""

    verified_stances = {
        item["stance"]
        for item in evidence
        if item["verified"]
    }

    has_support = "supports" in verified_stances
    has_contradiction = "contradicts" in verified_stances

    if has_support and has_contradiction:
        return "mixed"

    if has_support:
        return "supported"

    if has_contradiction:
        return "challenged"

    return "unclear"


async def extract_run_claims(
    topic: str,
    papers: list[dict[str, Any]],
    analyses: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """
    Extract claims from sufficiently relevant analysed papers,
    verify every quotation against its original abstract, and
    prepare immutable evidence snapshots.
    """

    if not papers or not analyses:
        return []

    analysis_by_id: dict[int, dict[str, Any]] = {}

    for analysis in analyses:
        try:
            paper_id = int(analysis["paper_id"])
            score = float(analysis.get("relevance_score", 0))
        except (KeyError, TypeError, ValueError):
            continue

        if score >= MIN_RELEVANCE_SCORE:
            analysis_by_id[paper_id] = analysis

    if not analysis_by_id:
        return []

    paper_by_id: dict[int, dict[str, Any]] = {}

    for paper in papers:
        try:
            paper_id = int(paper["paper_id"])
        except (KeyError, TypeError, ValueError):
            continue

        if paper_id not in analysis_by_id:
            continue

        abstract = str(paper.get("abstract") or "").strip()

        if len(abstract) < 80:
            continue

        if is_future_dated(paper.get("published_date")):
            continue

        paper_by_id[paper_id] = paper

    eligible_papers = list(paper_by_id.values())[:12]

    if not eligible_papers:
        return []

    batch = await extract_research_claims(
        topic=topic,
        papers=eligible_papers,
    )

    grouped: dict[str, dict[str, Any]] = {}

    # One model record represents one claim and one source passage.
    # Repeated claims are combined below.
    for extracted_claim in batch.claims[:24]:

        claim_text = " ".join(
            extracted_claim.claim_text.split()
        ).strip()

        if len(claim_text) < 10:
            continue

        try:
            paper_id = int(extracted_claim.paper_id)
        except (TypeError, ValueError):
            continue

        paper = paper_by_id.get(paper_id)

        if paper is None:
            continue

        quote = " ".join(
            extracted_claim.quote.split()
        ).strip()

        if not quote:
            continue

        stance = str(
            extracted_claim.stance or "unclear"
        ).strip().lower()

        if stance not in ALLOWED_STANCES:
            stance = "unclear"

        try:
            confidence = float(extracted_claim.confidence)
        except (TypeError, ValueError):
            confidence = 0.5

        # Keep database confidence within its existing CHECK constraint.
        confidence = max(0.0, min(1.0, confidence))

        claim_key = normalize_claim_key(claim_text)

        abstract = str(paper.get("abstract") or "")

        evidence_item = {
            "paper_id": paper_id,
            "paper_title": str(
                paper.get("title") or "Untitled paper"
            ),
            "paper_url": paper.get("url"),
            "paper_doi": paper.get("doi"),
            "abstract_snapshot": abstract,
            "evidence_quote": quote,
            "stance": stance,
            "verified": verify_quote(quote, abstract),
        }

        if claim_key not in grouped:
            grouped[claim_key] = {
                "claim_text": claim_text,
                "claim_key": claim_key,
                "confidence": confidence,
                "evidence": [],
            }

        else:
            grouped[claim_key]["confidence"] = max(
                grouped[claim_key]["confidence"],
                confidence,
            )

        evidence_key = (
            paper_id,
            normalize_text(quote),
            stance,
        )

        existing_keys = {
            (
                item["paper_id"],
                normalize_text(item["evidence_quote"]),
                item["stance"],
            )
            for item in grouped[claim_key]["evidence"]
        }

        if evidence_key not in existing_keys:
            grouped[claim_key]["evidence"].append(evidence_item)

    snapshots: list[dict[str, Any]] = []

    for claim in grouped.values():

        evidence = claim["evidence"]

        snapshots.append(
            {
                "claim_text": claim["claim_text"],
                "claim_key": claim["claim_key"],
                "support_status": _derive_support_status(evidence),
                "confidence": claim["confidence"],
                "source_scope": "abstracts",
                "evidence": evidence,
            }
        )

    return snapshots
