import json
import re
import sqlite3
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from app.config import settings


# These inserts are followed by code that reads cursor.lastrowid. PostgreSQL
# returns generated identity values through RETURNING instead of lastrowid.
_TABLES_WITH_LASTROWID = {
    "research_runs",
    "papers",
    "saved_paper_comparisons",
    "drift_claim_snapshots",
    "evidence_drift_reports",
    "uploaded_discovered_comparisons",
}


class _PostgresRow(Mapping[str, Any]):
    """Row supporting both SQLite-style row['name']/row[0] and dict(row)."""

    def __init__(self, column_names: list[str], values: tuple[Any, ...]):
        self._column_names = column_names
        self._values = values
        self._by_name = dict(zip(column_names, values))

    def __getitem__(self, key: str | int) -> Any:
        if isinstance(key, int):
            return self._values[key]
        return self._by_name[key]

    def __iter__(self):
        return iter(self._column_names)

    def __len__(self) -> int:
        return len(self._column_names)

    def keys(self):
        return self._column_names


class _PostgresCursor:
    def __init__(self, cursor: Any, prefetched_row: tuple[Any, ...] | None = None):
        self._cursor = cursor
        self._column_names = (
            [column.name for column in cursor.description]
            if cursor.description
            else []
        )
        self._prefetched_row = prefetched_row
        self._lastrowid = prefetched_row[0] if prefetched_row else None

    @property
    def lastrowid(self) -> int | None:
        return self._lastrowid

    @property
    def rowcount(self) -> int:
        return self._cursor.rowcount

    def _wrap(self, row: tuple[Any, ...] | None) -> _PostgresRow | None:
        if row is None:
            return None
        return _PostgresRow(self._column_names, row)

    def fetchone(self) -> _PostgresRow | None:
        if self._prefetched_row is not None:
            row = self._prefetched_row
            self._prefetched_row = None
            return self._wrap(row)
        return self._wrap(self._cursor.fetchone())

    def fetchall(self) -> list[_PostgresRow]:
        rows: list[tuple[Any, ...]] = []
        if self._prefetched_row is not None:
            rows.append(self._prefetched_row)
            self._prefetched_row = None
        rows.extend(self._cursor.fetchall())
        return [self._wrap(row) for row in rows]  # type: ignore[list-item]


class _PostgresConnection:
    """Small compatibility adapter for ScholarFlow's existing sqlite-style SQL.

    It intentionally supports only SQL features used by this application. It
    does not attempt to be a general SQLite-to-PostgreSQL translation layer.
    """

    def __init__(self, connection: Any):
        self._connection = connection

    @staticmethod
    def _convert_placeholders(sql: str) -> str:
        """Convert SQLite '?' placeholders and escape literal '%' for psycopg."""
        output: list[str] = []
        quote: str | None = None
        line_comment = False
        block_comment = False
        index = 0

        while index < len(sql):
            char = sql[index]
            next_char = sql[index + 1] if index + 1 < len(sql) else ""

            if line_comment:
                output.append("%%" if char == "%" else char)
                if char == "\\n":
                    line_comment = False
                index += 1
                continue

            if block_comment:
                output.append("%%" if char == "%" else char)
                if char == "*" and next_char == "/":
                    output.append(next_char)
                    index += 2
                    block_comment = False
                else:
                    index += 1
                continue

            if quote:
                output.append("%%" if char == "%" else char)
                if char == quote:
                    if next_char == quote:
                        output.append(next_char)
                        index += 2
                        continue
                    quote = None
                index += 1
                continue

            if char == "-" and next_char == "-":
                output.extend([char, next_char])
                index += 2
                line_comment = True
                continue

            if char == "/" and next_char == "*":
                output.extend([char, next_char])
                index += 2
                block_comment = True
                continue

            if char in ("'", '"'):
                quote = char
                output.append(char)
            elif char == "?":
                output.append("%s")
            elif char == "%":
                output.append("%%")
            else:
                output.append(char)

            index += 1

        return "".join(output)

    @staticmethod
    def _rewrite_sql(sql: str, *, add_returning: bool) -> str:
        statement = sql.strip().rstrip(";").strip()

        # One route checks table existence using SQLite's sqlite_master table.
        if "sqlite_master" in statement.lower():
            statement = re.sub(
                r"SELECT\s+name\s+FROM\s+sqlite_master\s+WHERE\s+type\s*=\s*'table'\s+AND\s+name\s*=\s*\?",
                "SELECT table_name AS name FROM information_schema.tables "
                "WHERE table_schema = current_schema() AND table_name = ?",
                statement,
                flags=re.IGNORECASE,
            )

        # PostgreSQL's equivalent of SQLite's INSERT OR IGNORE.
        was_ignore_insert = bool(
            re.search(r"\bINSERT\s+OR\s+IGNORE\s+INTO\b", statement, re.IGNORECASE)
        )
        if was_ignore_insert:
            statement = re.sub(
                r"\bINSERT\s+OR\s+IGNORE\s+INTO\b",
                "INSERT INTO",
                statement,
                count=1,
                flags=re.IGNORECASE,
            )
            if not re.search(r"\bON\s+CONFLICT\b", statement, re.IGNORECASE):
                statement += " ON CONFLICT DO NOTHING"

        if add_returning and not re.search(r"\bRETURNING\b", statement, re.IGNORECASE):
            insert_match = re.match(
                r"INSERT\s+INTO\s+([A-Za-z_][A-Za-z0-9_]*)",
                statement,
                re.IGNORECASE,
            )
            if insert_match and insert_match.group(1).lower() in _TABLES_WITH_LASTROWID:
                statement += " RETURNING id"

        return _PostgresConnection._convert_placeholders(statement)

    def execute(self, sql: str, parameters: Any = None) -> _PostgresCursor:
        add_returning = bool(
            re.match(r"\s*INSERT\b", sql, re.IGNORECASE)
        )
        statement = self._rewrite_sql(sql, add_returning=add_returning)

        # When there are no parameters, psycopg does not need percent escaping.
        if parameters is None:
            statement = statement.replace("%%", "%")

        cursor = self._connection.cursor()
        cursor.execute(statement, parameters)

        prefetched = None
        if statement.upper().startswith("INSERT") and " RETURNING ID" in statement.upper():
            prefetched = cursor.fetchone()

        return _PostgresCursor(cursor, prefetched)

    def executemany(self, sql: str, parameter_sets: Any) -> _PostgresCursor:
        statement = self._rewrite_sql(sql, add_returning=False)
        cursor = self._connection.cursor()
        cursor.executemany(statement, parameter_sets)
        return _PostgresCursor(cursor)

    def executescript(self, script: str) -> None:
        # All application DDL statements are simple CREATE TABLE/INDEX
        # statements and contain no semicolons inside string literals.
        for statement in script.split(";"):
            if statement.strip():
                self.execute(statement)

    def commit(self) -> None:
        self._connection.commit()

    def rollback(self) -> None:
        self._connection.rollback()


def _database_file() -> Path:
    path = Path(settings.database_path)
    if not path.is_absolute():
        path = Path.cwd() / path
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


@contextmanager
def get_connection() -> Iterator[Any]:
    """Open PostgreSQL when DATABASE_URL is set; otherwise use local SQLite."""
    if settings.database_url:
        try:
            import psycopg
        except ImportError as exc:
            raise RuntimeError(
                "PostgreSQL support is not installed. Run: pip install -r requirements.txt"
            ) from exc

        connection = psycopg.connect(
            settings.database_url,
            connect_timeout=15,
            prepare_threshold=None,
        )
        adapter = _PostgresConnection(connection)
        try:
            yield adapter
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()
        return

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
    schema = """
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

    CREATE INDEX IF NOT EXISTS idx_papers_published_date ON papers(published_date DESC);
    CREATE INDEX IF NOT EXISTS idx_runs_started_at ON research_runs(started_at DESC);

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

    CREATE TABLE IF NOT EXISTS saved_paper_comparisons (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        pair_key TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        first_paper_id INTEGER NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
        second_paper_id INTEGER NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
        first_snapshot_json TEXT NOT NULL,
        second_snapshot_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (first_paper_id != second_paper_id)
    );

    CREATE INDEX IF NOT EXISTS idx_saved_comparisons_created ON saved_paper_comparisons(created_at DESC);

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

    CREATE INDEX IF NOT EXISTS idx_agent_events_run ON agent_events(run_id, id);

    CREATE TABLE IF NOT EXISTS agent_run_controls (
        run_id INTEGER PRIMARY KEY REFERENCES research_runs(id) ON DELETE CASCADE,
        cancel_requested_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS drift_claim_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id INTEGER NOT NULL REFERENCES research_runs(id) ON DELETE CASCADE,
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

    CREATE INDEX IF NOT EXISTS idx_drift_claim_topic_run ON drift_claim_snapshots(topic_key, run_id);
    CREATE INDEX IF NOT EXISTS idx_drift_claim_run ON drift_claim_snapshots(run_id);

    CREATE TABLE IF NOT EXISTS drift_claim_evidence (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        claim_snapshot_id INTEGER NOT NULL REFERENCES drift_claim_snapshots(id) ON DELETE CASCADE,
        paper_id INTEGER REFERENCES papers(id) ON DELETE SET NULL,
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

    CREATE INDEX IF NOT EXISTS idx_drift_evidence_snapshot ON drift_claim_evidence(claim_snapshot_id);
    CREATE INDEX IF NOT EXISTS idx_drift_evidence_paper ON drift_claim_evidence(paper_id);

    CREATE TABLE IF NOT EXISTS evidence_drift_reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        topic_key TEXT NOT NULL,
        previous_run_id INTEGER NOT NULL REFERENCES research_runs(id) ON DELETE CASCADE,
        current_run_id INTEGER NOT NULL REFERENCES research_runs(id) ON DELETE CASCADE,
        summary TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        UNIQUE (previous_run_id, current_run_id),
        CHECK (previous_run_id != current_run_id)
    );

    CREATE INDEX IF NOT EXISTS idx_drift_reports_topic ON evidence_drift_reports(topic_key, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_drift_reports_current_run ON evidence_drift_reports(current_run_id);

    CREATE TABLE IF NOT EXISTS evidence_drift_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        report_id INTEGER NOT NULL REFERENCES evidence_drift_reports(id) ON DELETE CASCADE,
        previous_claim_snapshot_id INTEGER REFERENCES drift_claim_snapshots(id) ON DELETE SET NULL,
        current_claim_snapshot_id INTEGER REFERENCES drift_claim_snapshots(id) ON DELETE SET NULL,
        previous_claim_text TEXT NOT NULL DEFAULT '',
        current_claim_text TEXT NOT NULL DEFAULT '',
        previous_support_status TEXT,
        current_support_status TEXT,
        drift_type TEXT NOT NULL,
        explanation TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_drift_items_report ON evidence_drift_items(report_id, id);

    -- Tables previously created lazily by feature services are created here too.
    CREATE TABLE IF NOT EXISTS uploaded_documents (
        paper_id INTEGER PRIMARY KEY REFERENCES papers(id) ON DELETE CASCADE,
        original_filename TEXT NOT NULL,
        stored_filename TEXT NOT NULL UNIQUE,
        extension TEXT NOT NULL,
        content_type TEXT NOT NULL,
        extracted_text TEXT NOT NULL,
        segments_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS uploaded_paper_analyses (
        paper_id INTEGER PRIMARY KEY REFERENCES papers(id) ON DELETE CASCADE,
        analysis_json TEXT NOT NULL,
        analysis_model TEXT NOT NULL,
        created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS uploaded_discovered_comparisons (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uploaded_paper_id INTEGER NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
        discovered_paper_id INTEGER NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        uploaded_snapshot_json TEXT NOT NULL,
        discovered_snapshot_json TEXT NOT NULL,
        comparison_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        CHECK (uploaded_paper_id != discovered_paper_id)
    );

    CREATE INDEX IF NOT EXISTS idx_uploaded_discovered_comparisons_created
        ON uploaded_discovered_comparisons(created_at DESC, id DESC);

    CREATE TABLE IF NOT EXISTS workspace_hidden_uploads (
        paper_id INTEGER PRIMARY KEY,
        hidden_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    """

    with get_connection() as connection:
        if settings.database_url:
            # PostgreSQL uses identity columns and BIGINT consistently for IDs/FKs.
            schema = re.sub(
                r"\bINTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT\b",
                "BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY",
                schema,
                flags=re.IGNORECASE,
            )
            schema = re.sub(r"\bINTEGER\b", "BIGINT", schema, flags=re.IGNORECASE)
            schema = re.sub(r"\bREAL\b", "DOUBLE PRECISION", schema, flags=re.IGNORECASE)
        connection.executescript(schema)


def json_loads(value: str | None, fallback: Any) -> Any:
    if not value:
        return fallback
    try:
        if isinstance(value, (dict, list)):
            return value
        return json.loads(value)
    except (TypeError, json.JSONDecodeError):
        return fallback
