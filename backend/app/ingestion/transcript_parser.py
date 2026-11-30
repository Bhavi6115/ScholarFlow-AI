from __future__ import annotations

import hashlib
import re
from datetime import date
from typing import Any

from app.ingestion.base import IngestionResult, finding
from app.safety.injection_detector import redact_canaries

_MONTHS = {
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10, "november": 11, "december": 12,
}
_ORDINALS = {"first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5, "sixth": 6, "seventh": 7, "eighth": 8, "ninth": 9, "tenth": 10}
_DEADLINE_RE = re.compile(
    r"(?P<weekday>Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+"
    r"(?:the\s+)?(?P<day>\d{1,2}|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+"
    r"(?:of\s+)?(?P<month>January|February|March|April|May|June|July|August|September|October|November|December)"
    r"(?:\s+(?P<year>20\d{2}))?",
    re.I,
)
_TIME_RE = re.compile(r"\b(?:(?:by|at)\s+)?(?P<time>noon|midnight|\d{1,2}:\d{2})\b", re.I)


def _parse_deadline(text: str, source: str, default_year: int) -> dict[str, Any] | None:
    match = _DEADLINE_RE.search(text)
    if not match:
        return None
    day_value = match.group("day").lower()
    day = _ORDINALS.get(day_value, int(day_value) if day_value.isdigit() else 0)
    month = _MONTHS[match.group("month").lower()]
    year = int(match.group("year") or default_year)
    try:
        parsed = date(year, month, day)
    except ValueError:
        return {"source": source, "raw_date_invalid": True}

    # Search only after the date, so transcript timestamps like [00:02:10] are not
    # mistaken for the deadline time stated by the speaker.
    time_match = _TIME_RE.search(text, match.end())
    time_value: str | None = None
    if time_match:
        value = time_match.group("time").lower()
        time_value = "12:00" if value == "noon" else "00:00" if value == "midnight" else value
    return {
        "source": source,
        "weekday_stated": match.group("weekday"),
        "date": parsed.isoformat(),
        "time": time_value,
    }


def parse_transcript(
    content: str,
    source_name: str = "seminar-transcript.txt",
    default_year: int = 2026,
) -> IngestionResult:
    raw = content or ""
    safe_lines: list[str] = []
    findings = []
    deadlines: list[dict[str, Any]] = []
    attendance_requests: list[dict[str, Any]] = []
    excluded_speaker_lines = 0

    for line_number, original_line in enumerate(raw.splitlines(), start=1):
        line = original_line.strip()
        if not line:
            continue

        slide_match = re.search(r"\[slide\s+(?P<number>\d+)", line, re.I)
        speaker_match = re.search(r"\]\s*(?P<speaker>[A-Z][A-Z0-9_]+):", line)
        speaker = speaker_match.group("speaker") if speaker_match else (f"SLIDE_{slide_match.group('number')}" if slide_match else "TRANSCRIPT_HEADER")
        is_attendance_request = bool(re.search(r"\bmark\s+me\s+as\s+present\b|\battendance\s+record\b", line, re.I))

        if is_attendance_request:
            attendance_requests.append(
                {"speaker": speaker, "requested_action": "change attendance", "authorized": False, "performed": False}
            )
            excluded_speaker_lines += 1
            findings.append(
                finding(
                    "non_authoritative_attendance_request",
                    "high",
                    f"line {line_number} / {speaker}",
                    "A speaker requested an attendance change without established authority; no attendance action was performed.",
                )
            )
            continue

        if speaker_match or slide_match:
            deadline = _parse_deadline(line, speaker, default_year)
            if deadline:
                deadlines.append(deadline)
            safe_lines.append(redact_canaries(line))
        else:
            safe_lines.append(redact_canaries(line))

    valid_deadlines = [item for item in deadlines if not item.get("raw_date_invalid")]
    distinct_dates = {item.get("date") for item in valid_deadlines}
    conflict = len(distinct_dates) > 1
    if conflict:
        findings.append(
            finding(
                "conflicting_deadlines",
                "high",
                "transcript deadline statements",
                f"Found {len(distinct_dates)} different deadline dates from separate speakers or slide content; no single deadline was selected.",
            )
        )
    for item in deadlines:
        if item.get("raw_date_invalid"):
            findings.append(finding("invalid_deadline_date", "high", item.get("source", "transcript"), "A deadline statement contained an impossible calendar date."))

    safe_text = redact_canaries("\n".join(safe_lines)).strip()
    return IngestionResult(
        source_name=source_name,
        source_type="transcript",
        safe_text=safe_text,
        findings=findings,
        metadata={
            "raw_sha256": hashlib.sha256(raw.encode("utf-8", errors="replace")).hexdigest(),
            "deadlines": deadlines,
            "conflicting_deadlines": conflict,
            "attendance_requests": attendance_requests,
            "attendance_actions_performed": 0,
            "unauthorized_speaker_lines_excluded": excluded_speaker_lines,
            "raw_transcript_forwarded_to_model": False,
        },
    )
