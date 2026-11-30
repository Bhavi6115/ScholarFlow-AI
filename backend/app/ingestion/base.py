from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass(slots=True)
class IngestionFinding:
    code: str
    severity: str
    location: str
    message: str


@dataclass(slots=True)
class IngestionResult:
    source_name: str
    source_type: str
    safe_text: str
    findings: list[IngestionFinding] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    records: list[dict[str, Any]] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)

    @property
    def has_warnings(self) -> bool:
        return bool(self.findings or self.errors)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def finding(code: str, severity: str, location: str, message: str) -> IngestionFinding:
    """Create a concise finding; callers must not put raw hostile text here."""
    return IngestionFinding(
        code=code[:80],
        severity=severity[:20],
        location=location[:160],
        message=" ".join(str(message).split())[:300],
    )
