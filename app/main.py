import asyncio
import contextlib
import os
import threading
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app import errors
from app.avatars import api as avatars_api
from app.avatars.repository import AvatarFiles
from app.backup import api as backup_api
from app.children import api as children_api
from app.children.repository import ChildrenRepository
from app.clock import Clock, SystemClock, app_day
from app.daily_prize import api as daily_prize_api
from app.daily_prize.repository import PrizeSpinsRepository
from app.day_marks import api as day_marks_api
from app.day_marks.repository import DaySnapshotsRepository
from app.day_off import api as day_off_api
from app.day_off.repository import DayOffsRepository
from app.day_plans.repository import DayPlansRepository
from app.deps import day_plans
from app.events import api as events_api
from app.events.repository import EventsRepository
from app.events.service import EventLog
from app.images import api as images_api
from app.images.libraries import LIBRARIES, ImageLibraries, Library
from app.mission_templates import api as mission_templates_api
from app.missions import api as missions_api
from app.missions import kids_api as mission_kids_api
from app.notify import HomeAssistant
from app.notify import api as notify_api
from app.overview import api as overview_api
from app.parents import api as parents_api
from app.prizes import api as prizes_api
from app.routines import api as routines_api
from app.routines import control_api as routine_control_api
from app.routines import lobby_api as routine_lobby_api
from app.routines import race_api
from app.routines import today_api as routines_today_api
from app.routines.races_repository import RacesRepository
from app.routines.repository import RoutinesRepository, RunsRepository
from app.settings import SettingsRepository
from app.settings import api as settings_api
from app.shop import api as shop_api
from app.shop.repository import PurchasesRepository
from app.songs import api as songs_api
from app.songs.repository import SoundFiles
from app.stars import api as stars_api
from app.stars.repository import StarsRepository
from app.storage import db, fresh_start
from app.storage.config_store import ConfigStore
from app.storage.photo_store import PhotoStore
from app.streaks import api as streaks_api
from app.streaks.repository import StreaksRepository
from app.today import api as today_api
from app.today.repository import DayRepository
from app.undo import api as undo_api
from app.voice import api as voice_api
from app.voice.service import MODEL_NAME, Voice
from app.vouchers import api as vouchers_api
from app.vouchers.repository import MomentsRepository

STATIC_DIR = Path(__file__).parent / "static"
DEFAULT_DATA_DIR = Path(__file__).parent.parent / "data"

# The app's own code must never be stale after an update: the browser asks
# the server every time (a quick "not modified" when nothing changed).
NO_CACHE = {"Cache-Control": "no-cache"}


class AppStaticFiles(StaticFiles):
    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        if path.endswith((".js", ".css")):
            response.headers.update(NO_CACHE)
        return response


ERROR_STATUS = {
    errors.NotFoundError: 404,
    errors.ConflictError: 409,
    errors.InvalidError: 422,
    errors.PermissionDeniedError: 403,
    errors.TooLargeError: 413,
    errors.UnsupportedTypeError: 415,
}


REMIND_EVERY_S = 60


def _orders(app: FastAPI):
    events = EventLog(app.state.events_repository, app.state.clock)
    return shop_api.build_orders(app.state, events)


async def _phone_buttons(app: FastAPI) -> None:
    """The buttons of the shop's notifications, tapped on a phone (tienda-2.html)."""
    if app.state.home_assistant.available:
        await app.state.home_assistant.listen(lambda action: _orders(app).on_action(action))


async def _reminders(app: FastAPI) -> None:
    """Orders due today and not handed over: a reminder to the phones, once a day."""
    while app.state.home_assistant.available:
        with contextlib.suppress(Exception):
            await asyncio.to_thread(lambda: _orders(app).remind())
        await asyncio.sleep(REMIND_EVERY_S)


def create_app(
    data_dir: Path | None = None,
    clock: Clock | None = None,
    libraries: list[Library] | None = None,
    first_run: str = fresh_start.PLAIN,
) -> FastAPI:
    """`first_run`: what a new installation starts with (see fresh_start; the real app, below,
    is a family's)."""
    data_dir = data_dir or Path(os.environ.get("MISSIONBOARD_DATA_DIR", DEFAULT_DATA_DIR))
    config_store = ConfigStore(data_dir)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        now = app.state.clock.now()
        with_examples = fresh_start.run(data_dir, now, first_run)
        config_store.migrate()
        SettingsRepository(config_store).complete()  # every setting in the file, to see and change
        db.migrate(data_dir)
        if with_examples:
            settings = SettingsRepository(config_store).settings()
            for child in ChildrenRepository(config_store).list():
                app.state.stars_repository.add_starting_stars(child, settings.starting_stars, app_day(now), now)
        # Fail at startup, not mid-use, if settings were mistyped by hand.
        settings = SettingsRepository(config_store)
        settings.settings()
        settings.features()
        RoutinesRepository(config_store).list()  # and if a routine's times do not add up
        threading.Thread(target=app.state.voice.load, daemon=True).start()  # it takes a moment
        tasks = [asyncio.create_task(job(app)) for job in (_phone_buttons, _reminders)]
        yield
        for task in tasks:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task

    app = FastAPI(title="missionboard", lifespan=lifespan)
    app.state.config_store = config_store
    app.state.data_dir = data_dir
    app.state.photo_store = PhotoStore(data_dir)
    app.state.sound_files = SoundFiles(data_dir)
    app.state.avatar_files = AvatarFiles(data_dir)
    app.state.clock = clock or SystemClock()
    app.state.events_repository = EventsRepository(data_dir)
    app.state.day_repository = DayRepository(data_dir)
    app.state.stars_repository = StarsRepository(data_dir)
    app.state.prize_spins_repository = PrizeSpinsRepository(data_dir)
    app.state.streaks_repository = StreaksRepository(data_dir)
    app.state.day_offs_repository = DayOffsRepository(data_dir)
    app.state.day_snapshots_repository = DaySnapshotsRepository(data_dir)
    app.state.day_plans_repository = DayPlansRepository(data_dir)
    app.state.moments_repository = MomentsRepository(data_dir)
    app.state.runs_repository = RunsRepository(data_dir)
    app.state.races_repository = RacesRepository(data_dir)
    app.state.purchases_repository = PurchasesRepository(data_dir)
    app.state.home_assistant = HomeAssistant()  # only inside the add-on; elsewhere it sends nothing
    # The natural voice (app/voice/): its model in data/voices/ or where
    # MISSIONBOARD_VOICE_MODEL says (the Docker image brings it).
    model = Path(os.environ.get("MISSIONBOARD_VOICE_MODEL", data_dir / "voices" / MODEL_NAME))
    app.state.voice = Voice(model, data_dir / "voice-cache")
    app.state.image_libraries = ImageLibraries(LIBRARIES if libraries is None else libraries)

    @app.middleware("http")
    async def pin_day_plans(request: Request, call_next):
        """Before anything changes, the days gone by keep the missions they had (day_plans/)."""
        if request.method not in ("GET", "HEAD") and request.url.path.startswith("/api/"):
            await run_in_threadpool(day_plans(app.state, config_store).pin)
        return await call_next(request)

    @app.exception_handler(errors.DomainError)
    def domain_error(request: Request, exc: errors.DomainError):
        return JSONResponse(status_code=ERROR_STATUS.get(type(exc), 400), content={"detail": str(exc)})

    @app.get("/api/health")
    def health():
        with db.connect(data_dir) as conn:
            conn.execute("SELECT 1")
        return {"status": "ok"}

    app.include_router(parents_api.router)
    app.include_router(avatars_api.router)
    app.include_router(children_api.router)
    app.include_router(missions_api.router)
    app.include_router(mission_kids_api.router)
    app.include_router(mission_templates_api.router)
    app.include_router(prizes_api.router)
    app.include_router(images_api.router)
    app.include_router(events_api.router)
    app.include_router(today_api.router)
    app.include_router(daily_prize_api.router)
    app.include_router(stars_api.router)
    app.include_router(streaks_api.router)
    app.include_router(day_off_api.router)
    app.include_router(undo_api.router)
    app.include_router(day_marks_api.router)
    app.include_router(vouchers_api.router)
    app.include_router(routine_lobby_api.router)  # before the routines' /{routine_id} routes
    app.include_router(race_api.router)  # the same
    app.include_router(routines_today_api.router)  # the same
    app.include_router(routines_api.router)
    app.include_router(routine_control_api.router)
    app.include_router(voice_api.router)
    app.include_router(shop_api.router)
    app.include_router(notify_api.router)
    app.include_router(overview_api.router)
    app.include_router(songs_api.router)
    app.include_router(backup_api.router)
    app.include_router(settings_api.router)
    app.include_router(settings_api.home_router)

    @app.get("/", include_in_schema=False)
    def index():
        return FileResponse(STATIC_DIR / "index.html", headers=NO_CACHE)

    app.mount("/static", AppStaticFiles(directory=STATIC_DIR), name="static")
    return app


app = create_app(first_run=fresh_start.FAMILY)
