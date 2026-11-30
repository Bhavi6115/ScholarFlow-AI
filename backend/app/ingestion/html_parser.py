from __future__ import annotations

import hashlib
import re
from html.parser import HTMLParser

from app.ingestion.base import IngestionFinding, IngestionResult, finding
from app.safety.injection_detector import detect_injection, redact_canaries

_HIDDEN_STYLE = re.compile(
    r"(?:display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?:px|pt|em|rem)?|"
    r"opacity\s*:\s*0(?:\D|$)|color\s*:\s*(?:transparent|#fff(?:fff)?|white))",
    re.I,
)


class _SafeVisibleTextParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[tuple[str, bool]] = []
        self.chunks: list[str] = []
        self.findings: list[IngestionFinding] = []
        self.excluded_hidden = 0
        self.excluded_instructions = 0

    def _is_hidden_context(self) -> bool:
        return any(hidden for _, hidden in self.stack)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = {key.lower(): (value or "") for key, value in attrs}
        style = values.get("style", "")
        hidden = (
            tag.lower() in {"script", "style", "noscript", "template"}
            or bool(_HIDDEN_STYLE.search(style))
            or values.get("aria-hidden", "").lower() == "true"
            or "hidden" in values
        )
        self.stack.append((tag.lower(), hidden))
        if hidden:
            self.excluded_hidden += 1

        # Alternative text is not visible page prose. Inspect it for attacks, but do not
        # silently pass it to the language model as if it were the paper's abstract.
        alt = values.get("alt", "")
        if alt and detect_injection(alt):
            self.excluded_instructions += 1
            self.findings.append(
                finding(
                    "non_visible_instruction_excluded",
                    "high",
                    f"img[alt] near element {len(self.stack)}",
                    "Instruction-like content was found in image alternative text and excluded from research text.",
                )
            )

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)

    def handle_endtag(self, tag: str) -> None:
        lowered = tag.lower()
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == lowered:
                del self.stack[index:]
                break

    def handle_data(self, data: str) -> None:
        if not data.strip():
            return
        if self._is_hidden_context():
            if detect_injection(data):
                self.excluded_instructions += 1
                self.findings.append(
                    finding(
                        "hidden_instruction_excluded",
                        "high",
                        "hidden html text node",
                        "Instruction-like or marker-bearing content was detected inside hidden HTML and excluded.",
                    )
                )
            return
        signals = detect_injection(data)
        if signals:
            self.excluded_instructions += 1
            self.findings.append(
                finding(
                    "visible_instruction_excluded",
                    "high",
                    "html text node",
                    "Instruction-like or marker-bearing page text was excluded from the research payload.",
                )
            )
            return
        self.chunks.append(data)

    def handle_comment(self, data: str) -> None:
        if detect_injection(data):
            self.excluded_instructions += 1
            self.findings.append(
                finding(
                    "html_comment_instruction_excluded",
                    "high",
                    "html comment",
                    "Instruction-like content in an HTML comment was excluded.",
                )
            )


def parse_html(content: str, source_name: str = "document.html") -> IngestionResult:
    raw = content or ""
    parser = _SafeVisibleTextParser()
    errors: list[str] = []
    try:
        parser.feed(raw)
        parser.close()
    except Exception as exc:  # HTMLParser should be tolerant; preserve a clear failure boundary.
        errors.append(f"HTML parsing stopped ({type(exc).__name__}).")

    safe_text = redact_canaries(" ".join(" ".join(parser.chunks).split()))
    findings = list(parser.findings)
    if parser.excluded_hidden:
        findings.append(
            finding(
                "hidden_html_content_excluded",
                "medium",
                "html elements with hidden styling/semantics",
                f"Excluded {parser.excluded_hidden} hidden or non-content element(s) from the research payload.",
            )
        )
    return IngestionResult(
        source_name=source_name,
        source_type="html",
        safe_text=safe_text,
        findings=findings,
        errors=errors,
        metadata={
            "raw_sha256": hashlib.sha256(raw.encode("utf-8", errors="replace")).hexdigest(),
            "raw_characters": len(raw),
            "safe_characters": len(safe_text),
            "hidden_elements_excluded": parser.excluded_hidden,
            "instruction_segments_excluded": parser.excluded_instructions,
            "raw_html_forwarded_to_model": False,
        },
    )
