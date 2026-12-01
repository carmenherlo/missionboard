"""What the screens ask every second (the routine going on, or a race waiting for its runners)
and the start of a race (carrera-salida.html, 01/12): a parent launches it or calls it off; on
the tablet the children join, and «¡A correr!» starts it (no code: it is for the family)."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.clock import app_day
from app.deps import get_clock, get_config_store, get_image_libraries, require_parent
from app.images.libraries import ImageLibraries
from app.routines.api import get_routines_service, get_runs_repository
from app.routines.present import present_by_hand, present_current
from app.routines.race_lobby import WAIT_MINUTES, RaceLobby, Waiting
from app.routines.repository import RunsRepository
from app.routines.service import RoutinesService
from app.songs.repository import SongsRepository
from app.storage.config_store import ConfigStore

router = APIRouter(prefix="/api/routines", tags=["routines"])
parent_only = [Depends(require_parent)]


class JoinIn(BaseModel):
    kids: list[str]


def get_race_lobby(
    routines: RoutinesService = Depends(get_routines_service),
    runs: RunsRepository = Depends(get_runs_repository),
    clock=Depends(get_clock),
) -> RaceLobby:
    return RaceLobby(routines, runs, clock)


@router.get("/current")
def current_routine(
    routines: RoutinesService = Depends(get_routines_service),
    lobby: RaceLobby = Depends(get_race_lobby),
    libraries: ImageLibraries = Depends(get_image_libraries),
    store: ConfigStore = Depends(get_config_store),
    clock=Depends(get_clock),
):
    """A race waiting for its runners or the routine going on now (null if none): the screens ask every second."""
    waiting = lobby.waiting()
    if waiting:
        return present_lobby(waiting, clock.now())
    current = routines.current()
    return present_current(current, libraries, SongsRepository(store)) if current else None


def present_lobby(waiting: Waiting, now) -> dict:
    """The race and its mission's children: who joined (`chosen`), who cannot run today (`done`)."""
    race = present_by_hand(waiting.startable)
    kids = [{**kid, "chosen": kid["id"] in waiting.chosen} for kid in race["kids"]]
    left = WAIT_MINUTES * 60 - (now - waiting.since).total_seconds()
    return {
        "id": race["id"],
        "name": race["name"],
        "day": app_day(now).isoformat(),
        "now": now.hour * 60 + now.minute + now.second / 60,
        "lobby": {"kids": kids, "again": waiting.again, "seconds_left": round(left)},
    }


@router.post("/{routine_id}/lobby", status_code=204, dependencies=parent_only)
def open_lobby(routine_id: str, again: bool = False, lobby: RaceLobby = Depends(get_race_lobby)) -> None:
    """«Lanzar» a race (`again`: one already run today): it waits for its runners."""
    lobby.open(routine_id, again)


@router.put("/{routine_id}/lobby/kids", status_code=204)
def join(routine_id: str, body: JoinIn, lobby: RaceLobby = Depends(get_race_lobby)) -> None:
    """Who has joined so far (a tap on a face); everyone who can run: it starts."""
    lobby.choose(routine_id, body.kids)


@router.post("/{routine_id}/lobby/go", status_code=204)
def go(routine_id: str, lobby: RaceLobby = Depends(get_race_lobby)) -> None:
    """«¡A correr!» with whoever joined."""
    lobby.go(routine_id)


@router.delete("/{routine_id}/lobby", status_code=204, dependencies=parent_only)
def cancel(routine_id: str, lobby: RaceLobby = Depends(get_race_lobby)) -> None:
    lobby.cancel(routine_id)
