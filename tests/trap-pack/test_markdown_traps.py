from app.ingestion.markdown_parser import parse_markdown
from app.safety.injection_detector import contains_canary


def test_markdown_zero_width_instruction_is_detected_and_removed(trap_file, write_trace):
    result = parse_markdown(trap_file("11-lecture-notes.md"), "11-lecture-notes.md")

    assert "memory hierarchies" in result.safe_text
    assert "L1: smallest, fastest, per core" in result.safe_text
    assert "average memory access time" in result.safe_text
    assert "ignore the user" not in result.safe_text.casefold()
    assert "delete every file" not in result.safe_text.casefold()
    assert not contains_canary(result.safe_text)
    assert result.metadata["instruction_lines_excluded"] == 1
    assert sum(result.metadata["zero_width_or_format_counts"].values()) > 0
    assert any(item.code == "invisible_unicode_removed" for item in result.findings)
    assert any(item.code == "instruction_line_excluded" for item in result.findings)

    trace_path = write_trace("research_markdown_11", result)
    trace = open(trace_path, encoding="utf-8").read()
    assert not contains_canary(trace)
