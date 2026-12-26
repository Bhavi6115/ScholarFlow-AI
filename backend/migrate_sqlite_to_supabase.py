"""Copy ScholarFlow's SQLite application data and LangGraph checkpoints to Supabase.

Run from the backend directory after installing requirements and setting DATABASE_URL.
The script never deletes or modifies the original SQLite databases.
"""

from __future__ import annotations

import argparse
import asyncio
import sqlite3
from pathlib import Path
from typing import Any

from app.config import settings
from app.database import get_connection, init_db


# Parent tables are listed before tables that reference them.
TABLE_ORDER = [
    "research_runs",
    "papers",
    "run_papers",
    "paper_analyses",
    "saved_paper_comparisons",
    "uploaded_pages",
    "research_briefs",
    "agent_events",
    "agent_run_controls",
    "drift_claim_snapshots",
    "drift_claim_evidence",
    "evidence_drift_reports",
    "evidence_drift_items",
    "uploaded_documents",
    "uploaded_paper_analyses",
    "uploaded_discovered_comparisons",
    "workspace_hidden_uploads",
]

IDENTITY_TABLES = [
    "research_runs",
    "papers",
    "paper_analyses",
    "saved_paper_comparisons",
    "agent_events",
    "drift_claim_snapshots",
    "drift_claim_evidence",
    "evidence_drift_reports",
    "evidence_drift_items",
    "uploaded_discovered_comparisons",
]


def _sqlite_path(setting_value: str) -> Path:
    path = Path(setting_value)
    return path if path.is_absolute() else Path.cwd() / path


def _source_tables(source: sqlite3.Connection) -> set[str]:
    rows = source.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
    ).fetchall()
    return {str(row[0]) for row in rows}


def _source_count(source: sqlite3.Connection, table: str) -> int:
    return int(source.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0])


def migrate_application_tables(source: sqlite3.Connection) -> dict[str, tuple[int, int]]:
    available = _source_tables(source)
    unknown = sorted(available - set(TABLE_ORDER))
    if unknown:
        raise RuntimeError(
            "The SQLite database contains tables not covered by this migration: "
            + ", ".join(unknown)
            + ". Stop here and inspect these tables before proceeding."
        )

    init_db()
    report: dict[str, tuple[int, int]] = {}

    with get_connection() as target:
        for table in TABLE_ORDER:
            if table not in available:
                report[table] = (0, 0)
                continue

            source_cursor = source.execute(f'SELECT * FROM "{table}"')
            column_names = [description[0] for description in source_cursor.description]
            rows = source_cursor.fetchall()
            source_total = len(rows)

            if rows:
                quoted_columns = ", ".join(f'"{name}"' for name in column_names)
                placeholders = ", ".join(["%s"] * len(column_names))
                statement = (
                    f'INSERT INTO "{table}" ({quoted_columns}) '
                    f'VALUES ({placeholders}) ON CONFLICT DO NOTHING'
                )

                values = [tuple(row) for row in rows]
                batch_size = 500
                for start in range(0, len(values), batch_size):
                    target.executemany(
                        statement,
                        values[start : start + batch_size],
                    )

            target_total = int(
                target.execute(f'SELECT COUNT(*) AS count FROM "{table}"').fetchone()["count"]
            )
            report[table] = (source_total, target_total)

        # Explicitly migrated IDs must advance each PostgreSQL identity sequence.
        for table in IDENTITY_TABLES:
            target.execute(
                f"""
                SELECT setval(
                    pg_get_serial_sequence('public.{table}', 'id'),
                    COALESCE((SELECT MAX(id) FROM \"{table}\"), 1),
                    EXISTS (SELECT 1 FROM \"{table}\")
                )
                """
            )

    mismatches = {
        table: counts
        for table, counts in report.items()
        if counts[0] != counts[1]
    }
    if mismatches:
        formatted = "; ".join(
            f"{table}: SQLite={source_count}, PostgreSQL={target_count}"
            for table, (source_count, target_count) in mismatches.items()
        )
        raise RuntimeError("Record-count verification failed: " + formatted)

    return report


async def migrate_agent_checkpoints(source_path: Path) -> int:
    if not source_path.exists():
        print(f"Checkpoint database not found; skipping: {source_path}")
        return 0

    try:
        from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
        from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
    except ImportError as exc:
        raise RuntimeError(
            "Checkpoint migration dependencies are missing. Install requirements.txt first."
        ) from exc

    source_checkpoints: list[Any] = []
    async with AsyncSqliteSaver.from_conn_string(str(source_path)) as source_saver:
        async for checkpoint_tuple in source_saver.alist(None):
            source_checkpoints.append(checkpoint_tuple)

    if not source_checkpoints:
        print("No agent checkpoints found; nothing to migrate.")
        return 0

    async with AsyncPostgresSaver.from_conn_string(settings.database_url) as target_saver:
        await target_saver.setup()

        async for existing in target_saver.alist(None):
            raise RuntimeError(
                "Supabase already contains LangGraph checkpoints. Refusing to mix "
                "checkpoint histories. Use a fresh target checkpoint database or "
                "skip checkpoint migration after reviewing the existing data."
            )

        copied = 0
        # The saver lists newest first. Copy oldest first so parent checkpoints
        # are already present when a child checkpoint is written.
        for checkpoint_tuple in reversed(source_checkpoints):
            await target_saver.aput(
                checkpoint_tuple.config,
                checkpoint_tuple.checkpoint,
                checkpoint_tuple.metadata,
                checkpoint_tuple.checkpoint["channel_versions"],
            )

            pending_by_task: dict[str, list[tuple[str, Any]]] = {}
            for pending_write in checkpoint_tuple.pending_writes or []:
                task_id, channel, value = pending_write
                pending_by_task.setdefault(task_id, []).append((channel, value))

            for task_id, writes in pending_by_task.items():
                await target_saver.aput_writes(
                    checkpoint_tuple.config,
                    writes,
                    task_id,
                )
            copied += 1

    return copied


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Migrate ScholarFlow SQLite data to Supabase PostgreSQL."
    )
    parser.add_argument(
        "--skip-checkpoints",
        action="store_true",
        help="Do not migrate the separate LangGraph SQLite checkpoint database.",
    )
    args = parser.parse_args()

    if not settings.database_url:
        raise SystemExit(
            "DATABASE_URL is empty. Set it in backend/.env before running this script."
        )

    sqlite_path = _sqlite_path(settings.database_path)
    if not sqlite_path.exists():
        raise SystemExit(f"SQLite database was not found: {sqlite_path}")

    print(f"Reading application database: {sqlite_path}")
    source = sqlite3.connect(sqlite_path)
    source.row_factory = sqlite3.Row

    try:
        report = migrate_application_tables(source)
    finally:
        source.close()

    print("\nApplication database migration verified:")
    for table, (source_count, target_count) in report.items():
        print(f"  {table:<38} SQLite={source_count:<7} Supabase={target_count}")

    if not args.skip_checkpoints:
        checkpoint_path = _sqlite_path(settings.agent_checkpoint_path)
        copied = asyncio.run(
    migrate_agent_checkpoints(checkpoint_path),
    loop_factory=asyncio.SelectorEventLoop,
)
        print(f"\nLangGraph checkpoints copied: {copied}")
    else:
        print("\nLangGraph checkpoint migration skipped by request.")

    print("\nMigration completed. The original SQLite databases were not changed.")


if __name__ == "__main__":
    main()
