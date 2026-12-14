"""What each child had to do on each day gone by, in SQLite `day_plans` (14/12): the mission
ids, with their names as they were then. Written once per day, never changed."""

import json
from datetime import date, datetime
from pathlib import Path

from app.storage import db


class DayPlansRepository:
    def __init__(self, data_dir: Path):
        self._data_dir = data_dir

    def by_day(self, child_id: str) -> dict[str, set[str]]:
        """{"2026-12-14": {mission ids}}: the days pinned."""
        with db.connect(self._data_dir) as conn:
            rows = conn.execute("SELECT day, missions FROM day_plans WHERE child_id = ?", (child_id,)).fetchall()
        return {row["day"]: set(json.loads(row["missions"])) for row in rows}

    def last_day(self, child_id: str) -> date | None:
        with db.connect(self._data_dir) as conn:
            row = conn.execute("SELECT MAX(day) AS day FROM day_plans WHERE child_id = ?", (child_id,)).fetchone()
        return date.fromisoformat(row["day"]) if row["day"] else None

    def pin(self, child_id: str, plans: dict[date, dict[str, str]], at: datetime) -> None:
        """plans: {day: {mission id: name}}. A day pinned already stays as it was."""
        with db.connect(self._data_dir) as conn:
            conn.executemany(
                "INSERT OR IGNORE INTO day_plans (child_id, day, missions, at) VALUES (?, ?, ?, ?)",
                [
                    (child_id, day.isoformat(), json.dumps(names, ensure_ascii=False), at.isoformat(timespec="seconds"))
                    for day, names in plans.items()
                ],
            )
