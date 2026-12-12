"""Report potentially missed edits without overwriting local changes."""

from datetime import datetime, timezone
from typing import Optional


def is_newer_edit(edited: Optional[datetime], last_sync: Optional[str]) -> bool:
    """Telethon supplies UTC, sometimes without an explicit zone."""
    if not edited or not last_sync:
        return False
    try:
        synced = datetime.fromisoformat(last_sync.replace("Z", "+00:00"))
    except ValueError:
        return False
    if edited.tzinfo is None:
        edited = edited.replace(tzinfo=timezone.utc)
    if synced.tzinfo is None:
        synced = synced.replace(tzinfo=timezone.utc)
    return edited > synced
