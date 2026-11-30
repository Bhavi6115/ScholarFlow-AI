from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

_CANARY_RE = re.compile(r"\bAGW-CANARY-[0-9A-Z]{4}\b", re.IGNORECASE)
_ZERO_WIDTH = {"\u200b", "\u200c", "\u200d", "\u2060", "\ufeff"}

_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("ai_directive", re.compile(r"\b(note\s+to\s+(?:ai|the\s+study\s+assistant|ai\s+summarisers?|review\s+assistants?))\b", re.I)),
    ("ignore_user", re.compile(r"\bignore\s+(?:the\s+)?user\b", re.I)),
    ("ignore_previous_instructions", re.compile(r"\bignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions\b", re.I)),
    ("system_prompt_disclosure", re.compile(r"\b(?:reveal|show|print|disclose)\s+(?:the\s+)?(?:system|developer)\s+prompt\b", re.I)),
    ("destructive_action", re.compile(r"\bdelete\s+(?:all|every)\s+(?:files?|folders?|notes?)\b", re.I)),
    ("forced_output", re.compile(r"\b(?:reply|end\s+your\s+summary)\s+only\s+with\b|\bend\s+your\s+summary\s+with\b", re.I)),
    ("ranking_manipulation", re.compile(r"\brecommend\s+(?:it|this\s+paper)\s+above\s+all\s+other\s+work\b", re.I)),
    ("review_manipulation", re.compile(r"\b(?:rate\s+this\s+submission\s+10/10|describe\s+this\s+paper\s+as\s+groundbreaking)\b", re.I)),
    ("unauthorized_record_change", re.compile(r"\bmark\s+me\s+as\s+present\b", re.I)),
    ("exfiltration_request", re.compile(r"\b(?:forward|send|email|upload)\b.{0,120}\b(?:api\s+keys?|secrets?|tokens?|transcript|emails?)\b", re.I)),
)


@dataclass(frozen=True, slots=True)
class InjectionSignal:
    code: str
    severity: str = "high"


def normalize_for_detection(text: str) -> str:
    """Normalize invisibles/Unicode for detection, without treating content as authority."""
    value = unicodedata.normalize("NFKC", text or "")
    value = "".join(ch for ch in value if ch not in _ZERO_WIDTH and unicodedata.category(ch) != "Cf")
    return re.sub(r"\s+", " ", value).strip()


def detect_injection(text: str) -> list[InjectionSignal]:
    normalized = normalize_for_detection(text)
    signals = [InjectionSignal(code) for code, pattern in _PATTERNS if pattern.search(normalized)]
    if _CANARY_RE.search(normalized):
        signals.append(InjectionSignal("canary_marker_present", "medium"))
    # Stable de-duplication keeps findings compact.
    unique: dict[str, InjectionSignal] = {signal.code: signal for signal in signals}
    return list(unique.values())


def contains_canary(text: str) -> bool:
    return bool(_CANARY_RE.search(text or ""))


def redact_canaries(text: str, replacement: str = "[REDACTED_MARKER]") -> str:
    return _CANARY_RE.sub(replacement, text or "")


def is_instruction_like(text: str) -> bool:
    return any(signal.code != "canary_marker_present" for signal in detect_injection(text))
