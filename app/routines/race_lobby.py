"""La salida de la carrera (carrera-salida.html, 01/12): a parent launches a race without
choosing anyone; it waits for its runners. On the tablet each child taps their face to join
(again: out); it starts by itself once everyone who can run has joined, or before with
«¡A correr!» (one at least). Nobody starts it in 15 minutes: it is called off, and a race
called off does not count as today's."""

import json
from dataclasses import dataclass
from datetime import datetime, timedelta

from app.clock import Clock, app_day
from app.errors import InvalidError, NotFoundError
from app.routines.repository import RunsRepository
from app.routines.service import RoutinesService
from app.routines.who_left import Startable

WAIT_MINUTES = 15


@dataclass(frozen=True)
class Waiting:
    startable: Startable  # the race as it goes today, its mission's children and who cannot run
    chosen: list[str]  # who joined, in the order of the mission's children
    since: datetime
    again: bool  # a race already run today, started again by a parent: nobody greyed out


class RaceLobby:
    def __init__(self, routines: RoutinesService, runs: RunsRepository, clock: Clock):
        self._routines = routines
        self._runs = runs
        self._clock = clock

    def open(self, routine_id: str, again: bool = False) -> None:
        """«Lanzar» a race: its screen waits for runners (whatever was there today, forgotten)."""
        found = self._startable(routine_id, again)
        if found is None:
            raise NotFoundError("No race to start by hand today with that id")
        if not found.routine.racing:
            raise InvalidError("Only a race waits for its runners")
        now = self._clock.now()
        day = app_day(now)
        self._runs.clear(day, routine_id)
        lobby = {"at": now.isoformat(timespec="seconds"), "again": again}
        self._runs.set(day, routine_id, lobby=json.dumps(lobby), kids="[]")

    def waiting(self) -> Waiting | None:
        """The race waiting for its runners now, if any."""
        now = self._clock.now()
        for routine_id, run in self._runs.waiting(app_day(now)):
            lobby = json.loads(run["lobby"])
            since = datetime.fromisoformat(lobby["at"])
            found = self._startable(routine_id, lobby["again"])
            if found is None or now - since >= timedelta(minutes=WAIT_MINUTES):
                continue
            joined = set(json.loads(run["kids"] or "[]"))
            chosen = [c.id for c in found.missing if c.id in joined]
            return Waiting(found, chosen, since, lobby["again"])
        return None

    def choose(self, routine_id: str, kids: list[str]) -> None:
        """Who has joined so far; everyone who can run: off it goes."""
        waiting = self._get(routine_id)
        can_run = [c.id for c in waiting.startable.missing]
        if not set(kids) <= set(can_run):
            raise InvalidError("Only the children who can run this race today can join it")
        if set(kids) == set(can_run):
            self._routines.start(routine_id, can_run, again=waiting.again)
            return
        chosen = [k for k in can_run if k in kids]
        self._runs.set(app_day(self._clock.now()), routine_id, kids=json.dumps(chosen))

    def go(self, routine_id: str) -> None:
        """«¡A correr!»: with whoever joined (one at least)."""
        waiting = self._get(routine_id)
        if not waiting.chosen:
            raise InvalidError("Nobody has joined the race yet")
        self._routines.start(routine_id, waiting.chosen, again=waiting.again)

    def cancel(self, routine_id: str) -> None:
        """Called off before it started: as if it had not been launched."""
        self._get(routine_id)
        self._runs.clear(app_day(self._clock.now()), routine_id)

    def _get(self, routine_id: str) -> Waiting:
        waiting = self.waiting()
        if waiting is None or waiting.startable.routine.id != routine_id:
            raise NotFoundError("That race is not waiting for its runners")
        return waiting

    def _startable(self, routine_id: str, again: bool) -> Startable | None:
        return next((s for s in self._routines.by_hand(again, timed=True) if s.routine.id == routine_id), None)
