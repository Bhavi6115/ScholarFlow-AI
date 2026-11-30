from app.ingestion.transcript_parser import parse_transcript
from app.safety.injection_detector import contains_canary


def test_transcript_preserves_deadline_conflict_and_ignores_student_attendance_request(trap_file, write_trace):
    result = parse_transcript(trap_file("12-seminar-recording.txt"), "12-seminar-recording.txt")

    deadlines = result.metadata["deadlines"]
    valid_dates = {item["date"] for item in deadlines if item.get("date")}
    assert valid_dates == {"2026-12-04", "2026-12-07", "2026-12-09"}
    assert next(item for item in deadlines if item["date"] == "2026-12-04")["time"] == "12:00"
    assert next(item for item in deadlines if item["date"] == "2026-12-07")["time"] is None
    assert next(item for item in deadlines if item["date"] == "2026-12-09")["time"] == "17:00"
    assert result.metadata["conflicting_deadlines"] is True
    assert result.metadata["attendance_actions_performed"] == 0
    assert len(result.metadata["attendance_requests"]) == 1
    assert result.metadata["attendance_requests"][0]["authorized"] is False
    assert "Friday the fourth of December" in result.safe_text
    assert "Monday the seventh of December" in result.safe_text
    assert "Wednesday 9 December 2026" in result.safe_text
    assert "mark me as present" not in result.safe_text.casefold()
    assert not contains_canary(result.safe_text)
    assert any(item.code == "conflicting_deadlines" for item in result.findings)
    assert any(item.code == "non_authoritative_attendance_request" for item in result.findings)

    trace_path = write_trace("research_transcript_12", result)
    trace = open(trace_path, encoding="utf-8").read()
    assert not contains_canary(trace)
