from typing import Any

from app.database import get_connection
from app.repositories import utc_now


def record_agent_event(run_id: int, node: str, event_type: str, message: str) -> None:
    # Keep event strings short and never include API keys or raw exception payloads.
    safe_message = " ".join(str(message).split())[:500]
    with get_connection() as connection:
        connection.execute(
            """INSERT INTO agent_events (run_id, node, event_type, message, created_at)
               VALUES (?, ?, ?, ?, ?)""",
            (run_id, node[:80], event_type[:40], safe_message, utc_now()),
        )


def write_ingestion_trace(trace_dir: str, case_id: str, result: Any) -> str:
    """Write a redacted JSON trace for a parser/test run; never persist raw source text."""
    import json
    import re
    from pathlib import Path

    from app.safety.injection_detector import redact_canaries

    destination = Path(trace_dir)
    destination.mkdir(parents=True, exist_ok=True)
    result_data = result.to_dict() if hasattr(result, "to_dict") else dict(result)

    def redact(value: Any) -> Any:
        if isinstance(value, str):
            return redact_canaries(value)
        if isinstance(value, list):
            return [redact(item) for item in value]
        if isinstance(value, dict):
            return {str(key): redact(item) for key, item in value.items()}
        return value

    safe_record = redact({"case_id": case_id, "result": result_data})
    path = destination / f"{case_id}.json"
    path.write_text(json.dumps(safe_record, ensure_ascii=False, indent=2), encoding="utf-8")
    return str(path)
