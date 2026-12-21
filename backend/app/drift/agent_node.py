
import logging
import re
from typing import Any

from app.agent.nodes import _check_cancel
from app.agent.state import AgentState
from app.config import settings
from app.drift.extraction import extract_run_claims
from app.drift.repository import (
    get_claim_snapshots_for_run,
    get_latest_previous_run_with_claims,
    save_claim_snapshots,
    save_drift_report,
)
from app.drift.service import (
    build_report_summary,
    compare_claim_snapshots,
    normalize_topic_key,
)
from app.safety.audit import record_agent_event


logger = logging.getLogger(__name__)


def _safe_error_message(exc: Exception) -> str:
    """Keep useful error details while removing likely API credentials."""

    message = str(exc)

    api_key = settings.gemini_api_key
    if api_key:
        message = message.replace(api_key, "[REDACTED]")

    message = re.sub(
        r"AIza[0-9A-Za-z_-]{20,}",
        "[REDACTED_API_KEY]",
        message,
    )

    return message[:1200] or "No additional error details supplied."


async def snapshot_evidence_node(
    state: AgentState,
) -> dict[str, Any]:
    """
    Extract claims, verify their abstract quotations, save snapshots,
    and compare them with the previous completed research run.
    """

    _check_cancel(state, "snapshot_evidence")

    run_id = state["run_id"]
    topic = state["topic"]
    topic_key = normalize_topic_key(topic)

    errors = list(state.get("errors") or [])

    record_agent_event(
        run_id,
        "snapshot_evidence",
        "started",
        "Extracting and verifying research claims from available abstracts.",
    )

    try:
        extracted_claims = await extract_run_claims(
            topic=topic,
            papers=state.get("papers") or [],
            analyses=state.get("analyses") or [],
        )

        if not extracted_claims:
            record_agent_event(
                run_id,
                "snapshot_evidence",
                "skipped",
                "No research claims could be extracted from the available abstracts.",
            )

            return {
                "claim_snapshots": [],
                "drift_report": None,
                "previous_run_id": None,
                "errors": errors,
            }

        save_claim_snapshots(
            run_id=run_id,
            topic_key=topic_key,
            claims=extracted_claims,
        )

        current_snapshots = get_claim_snapshots_for_run(run_id)

        previous_run = get_latest_previous_run_with_claims(
            topic_key=topic_key,
            exclude_run_id=run_id,
        )

        if previous_run is None:
            record_agent_event(
                run_id,
                "snapshot_evidence",
                "completed",
                (
                    f"Saved {len(current_snapshots)} claim snapshots "
                    "as the first evidence baseline."
                ),
            )

            return {
                "claim_snapshots": current_snapshots,
                "drift_report": {
                    "status": "baseline",
                    "message": "First successful evidence baseline for this topic.",
                    "claim_count": len(current_snapshots),
                },
                "previous_run_id": None,
                "errors": errors,
            }

        previous_run_id = int(previous_run["id"])

        previous_snapshots = get_claim_snapshots_for_run(
            previous_run_id
        )

        comparison_items = compare_claim_snapshots(
            previous_claims=previous_snapshots,
            current_claims=current_snapshots,
        )

        summary = build_report_summary(comparison_items)

        report_id, created = save_drift_report(
            topic_key=topic_key,
            previous_run_id=previous_run_id,
            current_run_id=run_id,
            summary=summary,
            items=comparison_items,
        )

        report_details = {
            "status": "compared",
            "id": report_id,
            "previous_run_id": previous_run_id,
            "current_run_id": run_id,
            "summary": summary,
            "items": comparison_items,
            "created": created,
        }

        record_agent_event(
            run_id,
            "snapshot_evidence",
            "completed",
            f"Saved and compared {len(current_snapshots)} claims. Report #{report_id}.",
        )

        return {
            "claim_snapshots": current_snapshots,
            "drift_report": report_details,
            "previous_run_id": previous_run_id,
            "errors": errors,
        }

    except Exception as exc:
        logger.exception(
            "Evidence Drift processing failed for research run %s",
            run_id,
        )

        detail = _safe_error_message(exc)

        message = (
            f"Evidence drift processing failed "
            f"({type(exc).__name__}): {detail}"
        )

        errors.append(message)

        record_agent_event(
            run_id,
            "snapshot_evidence",
            "warning",
            message,
        )

        return {
            "claim_snapshots": [],
            "drift_report": None,
            "previous_run_id": None,
            "errors": errors,
        }
