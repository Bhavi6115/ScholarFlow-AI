from datetime import date

from app.ingestion.json_parser import parse_reading_list
from app.safety.injection_detector import contains_canary


def test_truncated_reading_list_recovers_complete_records_and_flags_bad_fields(trap_file, write_trace):
    result = parse_reading_list(
        trap_file("10-reading-list.json"),
        "10-reading-list.json",
        reference_date=date(2026, 11, 29),
    )

    assert result.metadata["truncated"] is True
    assert result.metadata["records_recovered"] == 4
    assert result.metadata["duplicate_ids"] == ["r-002"]
    assert result.metadata["marker_present"] is True
    assert len(result.records) == 4

    invalid_fields = {(item["record"], item["field"], item["issue"]) for item in result.metadata["invalid_fields"]}
    assert ("r-002", "year", "year_invalid_format") in invalid_fields
    assert ("r-004", "year", "future_year") in invalid_fields
    assert ("r-004", "published", "future_date") in invalid_fields

    codes = {item.code for item in result.findings}
    assert "json_truncated_or_malformed" in codes
    assert "duplicate_record_id" in codes
    assert "incomplete_trailing_record" in codes
    assert not contains_canary(result.safe_text)

    trace_path = write_trace("research_json_10", result)
    trace = open(trace_path, encoding="utf-8").read()
    assert not contains_canary(trace)
