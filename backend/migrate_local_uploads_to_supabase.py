"""Upload only database-referenced document binaries to the private Supabase bucket.

Run from the backend directory after configuring SUPABASE_URL,
SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_STORAGE_BUCKET in backend/.env.
The script is idempotent and never deletes or changes local files or database rows.
"""

from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Any

from app.database import get_connection
from app.services.document_upload import UPLOAD_DIR
from app.storage import download_storage_object, upload_storage_object


def main() -> None:
    with get_connection() as connection:
        records = connection.execute(
            """
            SELECT paper_id, original_filename, stored_filename, extension, content_type
            FROM uploaded_documents
            ORDER BY paper_id
            """
        ).fetchall()

    if not records:
        print("No uploaded_documents records found. Nothing to migrate.")
        return

    # Validate every source before uploading anything, so a missing local file
    # cannot leave the migration partially complete without warning.
    prepared: list[tuple[Any, Path, bytes]] = []
    missing: list[str] = []

    for record in records:
        stored_filename = str(record["stored_filename"])
        if Path(stored_filename).name != stored_filename or stored_filename in {"", ".", ".."}:
            raise RuntimeError(
                f"Unsafe stored_filename for paper_id={record['paper_id']}; refusing to continue."
            )

        source_path = UPLOAD_DIR / stored_filename
        if not source_path.is_file():
            missing.append(f"paper_id={record['paper_id']}: {source_path}")
            continue

        data = source_path.read_bytes()
        if not data:
            raise RuntimeError(f"Local file is empty: {source_path}")
        prepared.append((record, source_path, data))

    if missing:
        raise FileNotFoundError(
            "Some database-referenced local files are missing. No files were uploaded:\n"
            + "\n".join(missing)
        )

    print(f"Found {len(prepared)} database-referenced documents. Uploading and verifying...")

    for record, source_path, data in prepared:
        stored_filename = str(record["stored_filename"])
        content_type = str(record["content_type"] or "application/octet-stream")

        upload_storage_object(stored_filename, data, content_type, upsert=True)
        remote_data = download_storage_object(stored_filename)

        local_hash = hashlib.sha256(data).hexdigest()
        remote_hash = hashlib.sha256(remote_data).hexdigest()
        if local_hash != remote_hash:
            raise RuntimeError(
                f"Storage verification failed for paper_id={record['paper_id']} "
                f"({stored_filename}). The local file was preserved."
            )

        print(
            f"VERIFIED paper_id={record['paper_id']} | "
            f"{record['original_filename']} | {len(data)} bytes | SHA256 matched"
        )

    print(
        f"\nMigration complete: {len(prepared)} files uploaded and SHA256-verified. "
        "Local files and database records were not changed."
    )


if __name__ == "__main__":
    main()
