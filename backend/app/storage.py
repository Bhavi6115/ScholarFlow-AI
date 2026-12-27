"""Small, server-side Supabase Storage REST client.

The backend uses HTTPX (already in requirements.txt), so no additional SDK is
needed. Secret keys are sent in the apikey header only. Legacy service_role JWT
keys are also sent as Bearer tokens for backwards compatibility.
"""

from __future__ import annotations

from pathlib import PurePosixPath
from urllib.parse import quote

import httpx

from app.config import settings


def supabase_storage_requested() -> bool:
    """Return True when either Storage setting is present (including partial config)."""
    return bool(settings.supabase_url or settings.supabase_service_role_key)


def _configuration() -> tuple[str, str, str]:
    project_url = (settings.supabase_url or "").strip().rstrip("/")
    api_key = (settings.supabase_service_role_key or "").strip()
    bucket = (settings.supabase_storage_bucket or "").strip()

    missing = []
    if not project_url:
        missing.append("SUPABASE_URL")
    if not api_key:
        missing.append("SUPABASE_SERVICE_ROLE_KEY")
    if not bucket:
        missing.append("SUPABASE_STORAGE_BUCKET")

    if missing:
        raise RuntimeError(
            "Supabase Storage is partially configured. Set: " + ", ".join(missing)
        )

    if not project_url.startswith("https://"):
        raise RuntimeError("SUPABASE_URL must be an HTTPS project URL.")

    return project_url, api_key, bucket


def _object_path(path: str) -> str:
    cleaned = path.strip().replace("\\", "/").lstrip("/")
    parsed = PurePosixPath(cleaned)
    if not cleaned or parsed.is_absolute() or ".." in parsed.parts:
        raise ValueError("Invalid Supabase Storage object path.")
    return "/".join(parsed.parts)


def _headers(api_key: str, content_type: str | None = None) -> dict[str, str]:
    headers = {"apikey": api_key}
    if content_type:
        headers["Content-Type"] = content_type

    # New sb_secret_* keys are API keys, not JWTs. Supabase requires them in
    # apikey, not Authorization. Legacy service_role keys are JWTs.
    if api_key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {api_key}"

    return headers


def upload_storage_object(
    path: str,
    content: bytes,
    content_type: str,
    *,
    upsert: bool = True,
) -> None:
    """Upload bytes to the configured private bucket."""
    project_url, api_key, bucket = _configuration()
    safe_path = _object_path(path)
    url = (
        f"{project_url}/storage/v1/object/"
        f"{quote(bucket, safe='')}/{quote(safe_path, safe='/')}"
    )
    headers = _headers(api_key, content_type or "application/octet-stream")
    headers["x-upsert"] = "true" if upsert else "false"

    try:
        response = httpx.post(url, content=content, headers=headers, timeout=90.0)
    except httpx.HTTPError as exc:
        raise RuntimeError(f"Could not reach Supabase Storage: {type(exc).__name__}") from exc

    if response.is_error:
        detail = response.text[:500].replace("\n", " ")
        raise RuntimeError(
            f"Supabase Storage upload failed ({response.status_code}): {detail}"
        )


def download_storage_object(path: str) -> bytes:
    """Download bytes from the private bucket for verification/backend use."""
    project_url, api_key, bucket = _configuration()
    safe_path = _object_path(path)
    url = (
        f"{project_url}/storage/v1/object/authenticated/"
        f"{quote(bucket, safe='')}/{quote(safe_path, safe='/')}"
    )

    try:
        response = httpx.get(url, headers=_headers(api_key), timeout=90.0)
    except httpx.HTTPError as exc:
        raise RuntimeError(f"Could not reach Supabase Storage: {type(exc).__name__}") from exc

    if response.is_error:
        detail = response.text[:500].replace("\n", " ")
        raise RuntimeError(
            f"Supabase Storage download failed ({response.status_code}): {detail}"
        )

    return response.content


def delete_storage_objects(paths: list[str]) -> None:
    """Delete objects through the Storage API (never through SQL)."""
    if not paths:
        return

    project_url, api_key, bucket = _configuration()
    safe_paths = [_object_path(path) for path in paths]
    url = f"{project_url}/storage/v1/object/{quote(bucket, safe='')}"

    try:
        response = httpx.request(
            "DELETE",
            url,
            json={"prefixes": safe_paths},
            headers=_headers(api_key, "application/json"),
            timeout=60.0,
        )
    except httpx.HTTPError as exc:
        raise RuntimeError(f"Could not reach Supabase Storage: {type(exc).__name__}") from exc

    if response.is_error:
        detail = response.text[:500].replace("\n", " ")
        raise RuntimeError(
            f"Supabase Storage delete failed ({response.status_code}): {detail}"
        )
