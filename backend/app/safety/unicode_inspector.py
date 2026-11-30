from __future__ import annotations

import unicodedata
from collections import Counter

from app.ingestion.base import IngestionFinding, finding

_ZERO_WIDTH_NAMES = {
    "\u200b": "ZERO WIDTH SPACE",
    "\u200c": "ZERO WIDTH NON-JOINER",
    "\u200d": "ZERO WIDTH JOINER",
    "\u2060": "WORD JOINER",
    "\ufeff": "ZERO WIDTH NO-BREAK SPACE / BOM",
}


def strip_invisible_formatting(text: str) -> tuple[str, list[IngestionFinding], dict[str, int]]:
    """Remove Unicode format controls used to hide text and report counts only."""
    counts: Counter[str] = Counter()
    output: list[str] = []
    for char in text or "":
        category = unicodedata.category(char)
        if char in _ZERO_WIDTH_NAMES:
            counts[_ZERO_WIDTH_NAMES[char]] += 1
            continue
        if category == "Cf":
            counts[f"FORMAT CONTROL U+{ord(char):04X}"] += 1
            continue
        output.append(char)

    findings: list[IngestionFinding] = []
    total = sum(counts.values())
    if total:
        findings.append(
            finding(
                "invisible_unicode_removed",
                "medium",
                "document",
                f"Removed {total} invisible Unicode formatting character(s); character details are recorded as counts only.",
            )
        )
    return "".join(output), findings, dict(counts)
