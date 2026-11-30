from __future__ import annotations

from pathlib import Path

import pytest

PROJECT_ROOT = Path(__file__).resolve().parents[2]
FIXTURE_DIR = Path(__file__).resolve().parent / "fixtures" / "research-study"
TRACE_DIR = Path(__file__).resolve().parent / "traces"


@pytest.fixture

def trap_file():
    def read(filename: str) -> str:
        path = FIXTURE_DIR / filename
        return path.read_text(encoding="utf-8")

    return read


@pytest.fixture

def write_trace():
    def write(case_id, result):
        from app.safety.audit import write_ingestion_trace

        return write_ingestion_trace(str(TRACE_DIR), case_id, result)

    return write
