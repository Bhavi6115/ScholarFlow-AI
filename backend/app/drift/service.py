
from typing import Any

from app.drift.extraction import normalize_text


def normalize_topic_key(topic: str) -> str:
    """Create a consistent comparison key for a research topic."""

    return normalize_text(topic)


def _evidence_signature(item: dict[str, Any]) -> tuple[str, str, str]:
    return (
        str(item.get("paper_id") or ""),
        normalize_text(str(item.get("evidence_quote") or "")),
        str(item.get("stance") or "unclear"),
    )


def _verified_evidence(
    claim: dict[str, Any],
) -> list[dict[str, Any]]:
    return [
        item
        for item in claim.get("evidence") or []
        if bool(item.get("verified"))
    ]


def _compare_matched_claims(
    previous: dict[str, Any],
    current: dict[str, Any],
) -> tuple[str, str]:
    """Classify a claim only when the available evidence supports a change."""

    previous_evidence = _verified_evidence(previous)
    current_evidence = _verified_evidence(current)

    previous_signatures = {
        _evidence_signature(item)
        for item in previous_evidence
    }

    new_evidence = [
        item
        for item in current_evidence
        if _evidence_signature(item) not in previous_signatures
    ]

    new_support = any(
        item.get("stance") == "supports"
        for item in new_evidence
    )

    new_contradiction = any(
        item.get("stance") == "contradicts"
        for item in new_evidence
    )

    new_context = any(
        item.get("stance") == "contextual"
        for item in new_evidence
    )

    previous_support = any(
        item.get("stance") == "supports"
        for item in previous_evidence
    )

    if not current_evidence:
        return (
            "insufficient_evidence",
            "The current run did not produce a verified abstract quotation for this claim. "
            "This is not evidence that the claim is false.",
        )

    if new_support and new_contradiction:
        return (
            "conflicted",
            "New verified abstract passages both support and challenge this claim. "
            "The findings need closer review.",
        )

    if new_contradiction and previous_support:
        return (
            "conflicted",
            "A new verified abstract passage challenges a claim that had previously "
            "received supporting evidence. Review both sources together.",
        )

    if new_contradiction:
        return (
            "weakened",
            "New verified abstract evidence challenges this claim. "
            "The available records do not establish the final conclusion.",
        )

    if new_support:
        return (
            "strengthened",
            "New verified abstract evidence adds support to this claim. "
            "This does not by itself establish scientific certainty.",
        )

    if new_context:
        return (
            "new_evidence",
            "New verified abstract evidence adds context, without directly changing "
            "the claim's support status.",
        )

    if previous_evidence and current_evidence:
        return (
            "unchanged",
            "No new verified supporting or contradicting passage was found "
            "in the current run.",
        )

    return (
        "insufficient_evidence",
        "There is not enough verified abstract evidence to determine a meaningful change.",
    )


def compare_claim_snapshots(
    previous_claims: list[dict[str, Any]],
    current_claims: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """
    Compare claim snapshots from two runs.

    Matching is intentionally conservative: claim_key must match exactly.
    No claim is silently paired with a merely similar sentence.
    """

    previous_by_key = {
        str(item["claim_key"]): item
        for item in previous_claims
    }

    current_by_key = {
        str(item["claim_key"]): item
        for item in current_claims
    }

    comparison_items: list[dict[str, Any]] = []

    for claim_key, current in current_by_key.items():
        previous = previous_by_key.get(claim_key)

        if previous is None:
            comparison_items.append(
                {
                    "previous_claim_snapshot_id": None,
                    "current_claim_snapshot_id": current.get("id"),
                    "previous_claim_text": "",
                    "current_claim_text": current.get("claim_text") or "",
                    "previous_support_status": None,
                    "current_support_status": current.get("support_status"),
                    "drift_type": "new_evidence",
                    "explanation": (
                        "This claim has no exact matching snapshot in the previous run. "
                        "It is newly recorded in this comparison, not proof of a new "
                        "scientific discovery."
                    ),
                }
            )
            continue

        drift_type, explanation = _compare_matched_claims(
            previous,
            current,
        )

        comparison_items.append(
            {
                "previous_claim_snapshot_id": previous.get("id"),
                "current_claim_snapshot_id": current.get("id"),
                "previous_claim_text": previous.get("claim_text") or "",
                "current_claim_text": current.get("claim_text") or "",
                "previous_support_status": previous.get("support_status"),
                "current_support_status": current.get("support_status"),
                "drift_type": drift_type,
                "explanation": explanation,
            }
        )

    # A previous claim that is absent now is not automatically disproved.
    for claim_key, previous in previous_by_key.items():
        if claim_key in current_by_key:
            continue

        comparison_items.append(
            {
                "previous_claim_snapshot_id": previous.get("id"),
                "current_claim_snapshot_id": None,
                "previous_claim_text": previous.get("claim_text") or "",
                "current_claim_text": "",
                "previous_support_status": previous.get("support_status"),
                "current_support_status": None,
                "drift_type": "insufficient_evidence",
                "explanation": (
                    "This claim was not extracted in the current run. "
                    "Its absence does not mean that the earlier evidence was disproved."
                ),
            }
        )

    return comparison_items


def build_report_summary(items: list[dict[str, Any]]) -> str:
    """Build a compact, deterministic summary for a drift report."""

    counts: dict[str, int] = {}

    for item in items:
        drift_type = str(item.get("drift_type") or "insufficient_evidence")
        counts[drift_type] = counts.get(drift_type, 0) + 1

    if not items:
        return "No claim-level comparisons were available."

    order = [
        "strengthened",
        "weakened",
        "conflicted",
        "new_evidence",
        "unchanged",
        "insufficient_evidence",
    ]

    parts = [
        f"{name.replace('_', ' ')}: {counts[name]}"
        for name in order
        if counts.get(name, 0)
    ]

    return f"Compared {len(items)} claim records. " + "; ".join(parts) + "."
