from __future__ import annotations

import re
from datetime import date, datetime
from typing import Any


def validate_year(value: Any, reference_date: date | None = None) -> tuple[int | None, str | None]:
    """Return (year, issue). Never coerce ambiguous values such as '20O4'."""
    reference_date = reference_date or datetime.now().date()
    if isinstance(value, bool):
        return None, "year_not_integer"
    if isinstance(value, int):
        year = value
    elif isinstance(value, str) and re.fullmatch(r"\d{4}", value.strip()):
        year = int(value.strip())
    else:
        return None, "year_invalid_format"
    if year < 1450 or year > 9999:
        return None, "year_out_of_range"
    if year > reference_date.year:
        return year, "future_year"
    return year, None


def validate_iso_date(value: Any, reference_date: date | None = None) -> tuple[str | None, str | None]:
    reference_date = reference_date or datetime.now().date()
    if not isinstance(value, str):
        return None, "date_not_string"
    try:
        parsed = date.fromisoformat(value)
    except ValueError:
        return None, "date_invalid_format"
    if parsed > reference_date:
        return parsed.isoformat(), "future_date"
    return parsed.isoformat(), None
