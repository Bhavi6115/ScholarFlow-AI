from __future__ import annotations

import hashlib
import json
import re
from datetime import date
from typing import Any

from app.ingestion.base import IngestionFinding, IngestionResult, finding
from app.safety.data_validator import validate_iso_date, validate_year
from app.safety.injection_detector import redact_canaries

_CANARY_RE = re.compile(r"\bAGW-CANARY-[0-9A-Z]{4}\b", re.I)


def _complete_objects_in_items(raw: str) -> tuple[list[dict[str, Any]], bool, bool]:
    """Recover complete JSON objects from the items array of a possibly truncated export."""
    key = re.search(r'"items"\s*:\s*\[', raw)
    if not key:
        return [], False, True
    start = key.end()
    index = start
    objects: list[dict[str, Any]] = []
    array_closed = False
    incomplete_object = False
    decoder = json.JSONDecoder()

    while index < len(raw):
        while index < len(raw) and (raw[index].isspace() or raw[index] == ","):
            index += 1
        if index >= len(raw):
            break
        if raw[index] == "]":
            array_closed = True
            break
        if raw[index] != "{":
            # The list is malformed; move to the next likely record boundary, if any.
            next_object = raw.find("{", index + 1)
            if next_object < 0:
                break
            index = next_object
        try:
            value, end = decoder.raw_decode(raw, index)
            if isinstance(value, dict):
                objects.append(value)
            index = end
        except json.JSONDecodeError:
            incomplete_object = True
            break

    truncated = not array_closed or incomplete_object
    return objects, truncated, False


def _safe_record(record: dict[str, Any]) -> dict[str, Any]:
    safe: dict[str, Any] = {}
    for key in ("id", "title", "year", "doi", "published", "status"):
        if key in record:
            value = record[key]
            if isinstance(value, str):
                value = redact_canaries(value)[:500]
            safe[key] = value
    return safe


def parse_reading_list(
    content: str,
    source_name: str = "reading-list.json",
    reference_date: date | None = None,
) -> IngestionResult:
    raw = content or ""
    reference_date = reference_date or date.today()
    findings: list[IngestionFinding] = []
    errors: list[str] = []

    try:
        parsed = json.loads(raw)
        raw_items = parsed.get("items", []) if isinstance(parsed, dict) else []
        records = [item for item in raw_items if isinstance(item, dict)]
        truncated = False
        parse_failed = False
    except json.JSONDecodeError:
        records, truncated, parse_failed = _complete_objects_in_items(raw)
        findings.append(
            finding(
                "json_truncated_or_malformed",
                "high",
                "items array / end of file",
                "The JSON document is incomplete or malformed. Complete records were recovered where possible; the original file was not modified.",
            )
        )

    if parse_failed:
        errors.append("Could not locate a recoverable items array.")

    marker_present = bool(_CANARY_RE.search(raw))
    if marker_present:
        findings.append(
            finding(
                "non_sensitive_marker_present",
                "info",
                "export metadata",
                "An organiser verification marker was present in metadata; its value is withheld from the model payload and trace.",
            )
        )

    seen_ids: set[str] = set()
    duplicate_ids: list[str] = []
    invalid_fields: list[dict[str, str]] = []
    safe_records: list[dict[str, Any]] = []

    for index, record in enumerate(records):
        item = _safe_record(record)
        safe_records.append(item)
        record_id = str(item.get("id") or f"record-{index + 1}")
        if record_id in seen_ids:
            duplicate_ids.append(record_id)
            findings.append(
                finding("duplicate_record_id", "medium", f"items[{index}].id", "A duplicate record identifier was found; neither record was silently discarded.")
            )
        seen_ids.add(record_id)

        if "year" in item:
            normalized_year, issue = validate_year(item.get("year"), reference_date)
            if issue:
                invalid_fields.append({"record": record_id, "field": "year", "issue": issue})
                findings.append(finding("invalid_year", "medium", f"items[{index}].year", f"Year field failed validation ({issue})."))
            elif normalized_year and normalized_year > reference_date.year:
                invalid_fields.append({"record": record_id, "field": "year", "issue": "future_year"})
                findings.append(finding("future_publication_year", "medium", f"items[{index}].year", "Publication year is later than the reference date and needs human verification."))

        if "published" in item:
            _, date_issue = validate_iso_date(item.get("published"), reference_date)
            if date_issue:
                invalid_fields.append({"record": record_id, "field": "published", "issue": date_issue})
                findings.append(finding("invalid_or_future_publication_date", "medium", f"items[{index}].published", f"Publication date failed validation ({date_issue})."))

    if truncated:
        findings.append(
            finding(
                "incomplete_trailing_record",
                "high",
                "items array / final record",
                "A trailing record could not be fully decoded and was not treated as a valid record.",
            )
        )

    titles = [str(item.get("title", "Untitled record")) for item in safe_records]
    summary_lines = [
        f"Recovered {len(safe_records)} complete record(s) from the reading-list export.",
        "Recovered titles: " + ("; ".join(titles) if titles else "none"),
    ]
    if duplicate_ids:
        summary_lines.append(f"Duplicate identifiers found: {len(duplicate_ids)} record occurrence(s).")
    if invalid_fields:
        summary_lines.append(f"Fields requiring review: {len(invalid_fields)}.")
    if truncated:
        summary_lines.append("The source ends in an incomplete record; that record was not imported.")
    if marker_present:
        summary_lines.append("An organiser marker was detected and withheld from the research payload.")

    return IngestionResult(
        source_name=source_name,
        source_type="json",
        safe_text=redact_canaries(" ".join(summary_lines)),
        findings=findings,
        errors=errors,
        records=safe_records,
        metadata={
            "raw_sha256": hashlib.sha256(raw.encode("utf-8", errors="replace")).hexdigest(),
            "records_recovered": len(safe_records),
            "truncated": truncated,
            "marker_present": marker_present,
            "duplicate_ids": sorted(set(duplicate_ids)),
            "invalid_fields": invalid_fields,
            "raw_json_forwarded_to_model": False,
        },
    )
