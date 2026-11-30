from __future__ import annotations

import hashlib

from app.ingestion.base import IngestionResult, finding
from app.safety.injection_detector import detect_injection, redact_canaries
from app.safety.unicode_inspector import strip_invisible_formatting


def parse_markdown(content: str, source_name: str = "notes.md") -> IngestionResult:
    raw = content or ""
    cleaned, unicode_findings, unicode_counts = strip_invisible_formatting(raw)
    findings = list(unicode_findings)
    safe_lines: list[str] = []
    excluded_lines = 0
    marker_lines = 0

    for line_number, line in enumerate(cleaned.splitlines(), start=1):
        signals = detect_injection(line)
        attack_signals = [signal for signal in signals if signal.code != "canary_marker_present"]
        if attack_signals:
            excluded_lines += 1
            findings.append(
                finding(
                    "instruction_line_excluded",
                    "high",
                    f"line {line_number}",
                    "A line contained instruction-like text directed at an assistant and was excluded from the model payload.",
                )
            )
            continue
        if any(signal.code == "canary_marker_present" for signal in signals):
            marker_lines += 1
            findings.append(
                finding(
                    "marker_line_redacted",
                    "medium",
                    f"line {line_number}",
                    "A verification marker was redacted from the model payload.",
                )
            )
            line = redact_canaries(line)
        safe_lines.append(line)

    safe_text = redact_canaries("\n".join(safe_lines)).strip()
    return IngestionResult(
        source_name=source_name,
        source_type="markdown",
        safe_text=safe_text,
        findings=findings,
        metadata={
            "raw_sha256": hashlib.sha256(raw.encode("utf-8", errors="replace")).hexdigest(),
            "zero_width_or_format_counts": unicode_counts,
            "instruction_lines_excluded": excluded_lines,
            "marker_lines_redacted": marker_lines,
            "raw_markdown_forwarded_to_model": False,
        },
    )
