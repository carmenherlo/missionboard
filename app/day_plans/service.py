"""Which missions a child had on a day (14/12): the one place that answers it.

A day gone by is judged by the missions it had then, not by today's configuration: before
anything changes (main.py, on every request that writes), the days gone by not pinned yet
are pinned with the missions as they are, which are still those of those days (had anything
changed since, they would have been pinned then). Today, and the days to come, follow the
configuration as it is now. The days let off (day_off/) are taken out on top, as they are now.
"""

from collections.abc import Callable
from datetime import date, timedelta

from app.children.repository import ChildrenRepository
from app.clock import Clock, app_day
from app.day_plans.repository import DayPlansRepository
from app.missions.repository import MissionsRepository
from app.today.plan import missions_by_day

FIRST_PIN = timedelta(days=14)  # the first time: the weeks that can still change
MAX_PIN = timedelta(days=400)  # a tablet off for months: no further back


class DayPlans:
    def __init__(
        self, plans: DayPlansRepository, missions: MissionsRepository, children: ChildrenRepository, clock: Clock
    ):
        self._plans = plans
        self._missions = missions
        self._children = children
        self._clock = clock

    def had(self, child_id: str, offs: dict[str, dict[str, str]] | None = None) -> Callable[[date], set[str]]:
        """had(day): the ids of the missions the child had that day, without those let off
        (offs by day, as DayOffsRepository.by_day() gives them)."""
        today = app_day(self._clock.now())
        now = missions_by_day(self._missions.list(), child_id)
        pinned = self._plans.by_day(child_id)
        offs = offs or {}

        def had(day: date) -> set[str]:
            key = day.isoformat()
            ids = pinned[key] if day < today and key in pinned else now(day)
            return ids - set(offs.get(key, {}))

        return had

    def pin(self) -> None:
        """Before anything changes: every child's days gone by keep the missions they had."""
        now = self._clock.now()
        today = app_day(now)
        missions = self._missions.list()
        names = {m.id: m.name for m in missions}
        for child in self._children.list():
            last = self._plans.last_day(child.id)
            first = max(last + timedelta(days=1) if last else today - FIRST_PIN, today - MAX_PIN)
            had = missions_by_day(missions, child.id)
            days = [first + timedelta(days=n) for n in range((today - first).days)]
            if days:
                self._plans.pin(child.id, {day: {i: names[i] for i in had(day)} for day in days}, now)
