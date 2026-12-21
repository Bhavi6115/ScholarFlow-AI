
from app.config import settings
from app.database import init_db
from app.drift.repository import (
    get_drift_report,
    save_drift_report,
)
from app.drift.service import compare_claim_snapshots
from app.repositories import create_run, finish_run


def make_claim(
    snapshot_id,
    claim_key,
    stance_items,
):
    return {
        "id": snapshot_id,
        "claim_key": claim_key,
        "claim_text": "Machine learning improves fraud detection.",
        "support_status": "supported",
        "evidence": [
            {
                "paper_id": paper_id,
                "evidence_quote": quote,
                "stance": stance,
                "verified": verified,
            }
            for paper_id, quote, stance, verified in stance_items
        ],
    }


def test_new_verified_support_strengthens_claim():
    previous = [
        make_claim(
            1,
            "claim-a",
            [(10, "Old supporting abstract passage", "supports", True)],
        )
    ]

    current = [
        make_claim(
            2,
            "claim-a",
            [
                (10, "Old supporting abstract passage", "supports", True),
                (11, "New supporting abstract passage", "supports", True),
            ],
        )
    ]

    result = compare_claim_snapshots(previous, current)

    assert result[0]["drift_type"] == "strengthened"


def test_new_contradiction_conflicts_with_previous_support():
    previous = [
        make_claim(
            1,
            "claim-a",
            [(10, "Old supporting abstract passage", "supports", True)],
        )
    ]

    current = [
        make_claim(
            2,
            "claim-a",
            [
                (10, "Old supporting abstract passage", "supports", True),
                (12, "New contradicting abstract passage", "contradicts", True),
            ],
        )
    ]

    result = compare_claim_snapshots(previous, current)

    assert result[0]["drift_type"] == "conflicted"


def test_new_contradiction_can_weaken_claim():
    previous = [
        make_claim(
            1,
            "claim-a",
            [(10, "Earlier contextual abstract passage", "contextual", True)],
        )
    ]

    current = [
        make_claim(
            2,
            "claim-a",
            [
                (10, "Earlier contextual abstract passage", "contextual", True),
                (13, "New contradicting abstract passage", "contradicts", True),
            ],
        )
    ]

    result = compare_claim_snapshots(previous, current)

    assert result[0]["drift_type"] == "weakened"


def test_claim_missing_from_current_run_is_not_disproved():
    previous = [
        make_claim(
            1,
            "claim-a",
            [(10, "Old supporting abstract passage", "supports", True)],
        )
    ]

    result = compare_claim_snapshots(previous, [])

    assert result[0]["drift_type"] == "insufficient_evidence"
    assert "does not mean" in result[0]["explanation"]


def test_unverified_current_quote_does_not_create_support():
    previous = [
        make_claim(
            1,
            "claim-a",
            [(10, "Old supporting abstract passage", "supports", True)],
        )
    ]

    current = [
        make_claim(
            2,
            "claim-a",
            [(11, "An unverified generated quotation", "supports", False)],
        )
    ]

    result = compare_claim_snapshots(previous, current)

    assert result[0]["drift_type"] == "insufficient_evidence"


def test_drift_report_persistence_is_idempotent(tmp_path, monkeypatch):
    monkeypatch.setattr(
        settings,
        "database_path",
        str(tmp_path / "drift-test.sqlite3"),
    )
    init_db()

    previous_run_id = create_run("same topic", ["openalex"])
    current_run_id = create_run("same topic", ["openalex"])

    finish_run(previous_run_id, "completed", 1, 1, [])
    finish_run(current_run_id, "completed", 1, 0, [])

    items = [
        {
            "previous_claim_snapshot_id": None,
            "current_claim_snapshot_id": None,
            "previous_claim_text": "",
            "current_claim_text": "A newly recorded claim.",
            "previous_support_status": None,
            "current_support_status": "supported",
            "drift_type": "new_evidence",
            "explanation": "First observed in this comparison.",
        }
    ]

    report_id, created = save_drift_report(
        topic_key="same topic",
        previous_run_id=previous_run_id,
        current_run_id=current_run_id,
        summary="One new claim.",
        items=items,
    )

    duplicate_id, duplicate_created = save_drift_report(
        topic_key="same topic",
        previous_run_id=previous_run_id,
        current_run_id=current_run_id,
        summary="One new claim.",
        items=items,
    )

    saved = get_drift_report(report_id)

    assert created is True
    assert duplicate_created is False
    assert duplicate_id == report_id
    assert saved is not None
    assert len(saved["items"]) == 1
