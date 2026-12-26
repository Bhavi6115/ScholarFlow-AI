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

            /* Saved paper comparisons are independent records. Each comparison
               stores snapshots so its content does not silently change when a
               paper is analysed again. The pair_key prevents reversed duplicates. */
            CREATE TABLE IF NOT EXISTS saved_paper_comparisons (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                pair_key TEXT NOT NULL UNIQUE,
                title TEXT NOT NULL,
                first_paper_id INTEGER NOT NULL
                    REFERENCES papers(id) ON DELETE CASCADE,
                second_paper_id INTEGER NOT NULL
                    REFERENCES papers(id) ON DELETE CASCADE,
                first_snapshot_json TEXT NOT NULL,
                second_snapshot_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                CHECK (first_paper_id != second_paper_id)
            );

            CREATE INDEX IF NOT EXISTS idx_saved_comparisons_created
                ON saved_paper_comparisons(created_at DESC);

            /* Page text of uploaded PDFs, kept for page-level evidence. */
            CREATE TABLE IF NOT EXISTS uploaded_pages (
                paper_id INTEGER NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
                sha256 TEXT NOT NULL,
                page_number INTEGER NOT NULL,
                text TEXT NOT NULL,
                PRIMARY KEY (paper_id, page_number)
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

            /* Evidence Drift Tracker
               Each claim snapshot belongs to one research run, so later runs
               cannot overwrite the evidence captured by earlier runs. */
            CREATE TABLE IF NOT EXISTS drift_claim_snapshots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                run_id INTEGER NOT NULL
                    REFERENCES research_runs(id) ON DELETE CASCADE,
                topic_key TEXT NOT NULL,
                claim_text TEXT NOT NULL,
                claim_key TEXT NOT NULL,
                support_status TEXT NOT NULL DEFAULT 'unclear',
                confidence REAL,
                source_scope TEXT NOT NULL DEFAULT 'abstracts',
                created_at TEXT NOT NULL,
                UNIQUE (run_id, claim_key),
                CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1))
            );

            CREATE INDEX IF NOT EXISTS idx_drift_claim_topic_run
                ON drift_claim_snapshots(topic_key, run_id);

            CREATE INDEX IF NOT EXISTS idx_drift_claim_run
                ON drift_claim_snapshots(run_id);

            CREATE TABLE IF NOT EXISTS drift_claim_evidence (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                claim_snapshot_id INTEGER NOT NULL
                    REFERENCES drift_claim_snapshots(id) ON DELETE CASCADE,
                paper_id INTEGER
                    REFERENCES papers(id) ON DELETE SET NULL,
                paper_title TEXT NOT NULL,
                paper_url TEXT,
                paper_doi TEXT,
                abstract_snapshot TEXT NOT NULL DEFAULT '',
                evidence_quote TEXT NOT NULL,
                stance TEXT NOT NULL DEFAULT 'unclear',
                verified INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                CHECK (verified IN (0, 1))
            );

            CREATE INDEX IF NOT EXISTS idx_drift_evidence_snapshot
                ON drift_claim_evidence(claim_snapshot_id);

            CREATE INDEX IF NOT EXISTS idx_drift_evidence_paper
                ON drift_claim_evidence(paper_id);

            CREATE TABLE IF NOT EXISTS evidence_drift_reports (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                topic_key TEXT NOT NULL,
                previous_run_id INTEGER NOT NULL
                    REFERENCES research_runs(id) ON DELETE CASCADE,
                current_run_id INTEGER NOT NULL
                    REFERENCES research_runs(id) ON DELETE CASCADE,
                summary TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                UNIQUE (previous_run_id, current_run_id),
                CHECK (previous_run_id != current_run_id)
            );

            CREATE INDEX IF NOT EXISTS idx_drift_reports_topic
                ON evidence_drift_reports(topic_key, created_at DESC);

            CREATE INDEX IF NOT EXISTS idx_drift_reports_current_run
                ON evidence_drift_reports(current_run_id);

            CREATE TABLE IF NOT EXISTS evidence_drift_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                report_id INTEGER NOT NULL
                    REFERENCES evidence_drift_reports(id) ON DELETE CASCADE,
                previous_claim_snapshot_id INTEGER
                    REFERENCES drift_claim_snapshots(id) ON DELETE SET NULL,
                current_claim_snapshot_id INTEGER
                    REFERENCES drift_claim_snapshots(id) ON DELETE SET NULL,
                previous_claim_text TEXT NOT NULL DEFAULT '',
                current_claim_text TEXT NOT NULL DEFAULT '',
                previous_support_status TEXT,
                current_support_status TEXT,
                drift_type TEXT NOT NULL,
                explanation TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_drift_items_report
                ON evidence_drift_items(report_id, id);
            """
        )


def json_loads(value: str | None, fallback: Any) -> Any:
    if not value:
        return fallback
    try:
        return json.loads(value)
    except (TypeError, json.JSONDecodeError):
        return fallback
