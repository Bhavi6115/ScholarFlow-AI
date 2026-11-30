import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

from app.config import settings


def _database_file() -> Path:
    path = Path(settings.database_path)
    if not path.is_absolute():
        path = Path.cwd() / path
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


@contextmanager
def get_connection() -> Iterator[sqlite3.Connection]:
    connection = sqlite3.connect(_database_file(), timeout=15)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA journal_mode = WAL")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def init_db() -> None:
    with get_connection() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS research_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                topic TEXT NOT NULL,
                status TEXT NOT NULL,
                sources_json TEXT NOT NULL,
                discovered_count INTEGER NOT NULL DEFAULT 0,
                new_count INTEGER NOT NULL DEFAULT 0,
                errors_json TEXT NOT NULL DEFAULT '[]',
                started_at TEXT NOT NULL,
                completed_at TEXT
            );

            CREATE TABLE IF NOT EXISTS papers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                identity_key TEXT NOT NULL UNIQUE,
                doi TEXT,
                arxiv_id TEXT,
                openalex_id TEXT,
                title TEXT NOT NULL,
                abstract TEXT NOT NULL DEFAULT '',
                published_date TEXT,
                authors_json TEXT NOT NULL DEFAULT '[]',
                venue TEXT,
                url TEXT,
                source_names_json TEXT NOT NULL DEFAULT '[]',
                cited_by_count INTEGER,
                discovered_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS run_papers (
                run_id INTEGER NOT NULL REFERENCES research_runs(id) ON DELETE CASCADE,
                paper_id INTEGER NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
                PRIMARY KEY (run_id, paper_id)
            );

            CREATE INDEX IF NOT EXISTS idx_papers_published_date
                ON papers(published_date DESC);
            CREATE INDEX IF NOT EXISTS idx_runs_started_at
                ON research_runs(started_at DESC);

            CREATE TABLE IF NOT EXISTS paper_analyses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                paper_id INTEGER NOT NULL UNIQUE REFERENCES papers(id) ON DELETE CASCADE,
                relevance_score REAL NOT NULL,
                summary TEXT NOT NULL,
                methods TEXT NOT NULL,
                findings_json TEXT NOT NULL DEFAULT '[]',
                limitations_json TEXT NOT NULL DEFAULT '[]',
                evidence_strength TEXT NOT NULL DEFAULT 'unclear',
                confidence_note TEXT NOT NULL,
                safety_warning TEXT,
                analysis_model TEXT NOT NULL,
                analyzed_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS research_briefs (
                run_id INTEGER PRIMARY KEY REFERENCES research_runs(id) ON DELETE CASCADE,
                overview TEXT NOT NULL,
                key_findings_json TEXT NOT NULL DEFAULT '[]',
                disagreements_json TEXT NOT NULL DEFAULT '[]',
                research_gaps_json TEXT NOT NULL DEFAULT '[]',
                next_steps_json TEXT NOT NULL DEFAULT '[]',
                evidence_caveat TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS agent_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                run_id INTEGER NOT NULL REFERENCES research_runs(id) ON DELETE CASCADE,
                node TEXT NOT NULL,
                event_type TEXT NOT NULL,
                message TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_agent_events_run
                ON agent_events(run_id, id);

            CREATE TABLE IF NOT EXISTS agent_run_controls (
                run_id INTEGER PRIMARY KEY REFERENCES research_runs(id) ON DELETE CASCADE,
                cancel_requested_at TEXT NOT NULL
            );
            """
        )


def json_loads(value: str | None, fallback: Any) -> Any:
    if not value:
        return fallback
    try:
        return json.loads(value)
    except (TypeError, json.JSONDecodeError):
        return fallback
