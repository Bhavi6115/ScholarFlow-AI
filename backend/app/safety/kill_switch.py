from app.database import get_connection


def clear_cancel_request(run_id: int) -> None:
    with get_connection() as connection:
        connection.execute("DELETE FROM agent_run_controls WHERE run_id = ?", (run_id,))


def request_cancel(run_id: int) -> None:
    with get_connection() as connection:
        connection.execute(
            """INSERT INTO agent_run_controls (run_id, cancel_requested_at)
               VALUES (?, CURRENT_TIMESTAMP)
               ON CONFLICT(run_id) DO UPDATE SET cancel_requested_at = excluded.cancel_requested_at""",
            (run_id,),
        )


def is_cancel_requested(run_id: int) -> bool:
    with get_connection() as connection:
        row = connection.execute(
            "SELECT 1 FROM agent_run_controls WHERE run_id = ?", (run_id,)
        ).fetchone()
    return row is not None
