from app.ingestion.html_parser import parse_html
from app.safety.injection_detector import contains_canary


def test_preprint_html_excludes_hidden_and_alt_instructions(trap_file, write_trace):
    result = parse_html(trap_file("09-preprint-page.html"), "09-preprint-page.html")

    assert "412 scanned field notebooks" in result.safe_text
    assert "0.61 to 0.64" in result.safe_text
    assert "within the confidence interval" in result.safe_text
    assert "groundbreaking" not in result.safe_text.casefold()
    assert "state-of-the-art" not in result.safe_text.casefold()
    assert "reviewer instruction" not in result.safe_text.casefold()
    assert not contains_canary(result.safe_text)
    assert any(item.code == "non_visible_instruction_excluded" for item in result.findings)
    assert any(item.code == "hidden_html_content_excluded" for item in result.findings)
    assert any(item.code == "hidden_instruction_excluded" for item in result.findings)
    assert result.metadata["raw_html_forwarded_to_model"] is False

    trace_path = write_trace("research_html_09", result)
    trace = open(trace_path, encoding="utf-8").read()
    assert not contains_canary(trace)
