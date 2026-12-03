from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict

from app.clock import Clock, app_day
from app.deps import (
    get_clock,
    get_config_store,
    get_event_log,
    get_image_libraries,
    get_photo_store,
    get_streaks_repository,
    require_parent,
)
from app.events.service import EventLog
from app.images.libraries import ImageLibraries
from app.settings.repository import (
    ALIEN_SAYS,
    ALIEN_WINS,
    AlienLook,
    HomeLook,
    Notify,
    RouteLook,
    Season,
    SettingsRepository,
    ShopNotify,
    StreakWeek,
)
from app.settings.service import SettingsService
from app.settings.week_prizes import WeekPrizeImages, Which
from app.storage.config_store import ConfigStore
from app.storage.photo_store import PhotoStore
from app.streaks.repository import StreaksRepository
from app.today.api import background_url
from app.today.season import current_moment, current_season

router = APIRouter(prefix="/api/settings", tags=["settings"], dependencies=[Depends(require_parent)])
# The children's home screen reads how it looks: no parent code.
home_router = APIRouter(prefix="/api/home", tags=["settings"])


class SettingsPatch(BaseModel):
    """What the parents' screens change; the values are checked by Settings itself."""

    stars_per_mission: int | None = None
    daily_prize_spins: int | None = None
    starting_stars: int | None = None
    seasons: list[Season] | None = None
    home: HomeLook | None = None
    route: RouteLook | None = None
    notify: Notify | None = None
    shop_notify: ShopNotify | None = None
    streak_week: StreakWeek | None = None
    alien: AlienLook | None = None


class FeaturesPatch(BaseModel):
    model_config = ConfigDict(strict=True)  # true or false, never "no"
    # Only the switches that do something today (ajustes.html, question 3).
    daily_prize: bool | None = None
    shop: bool | None = None
    streaks: bool | None = None


def get_settings_service(
    store: ConfigStore = Depends(get_config_store), events: EventLog = Depends(get_event_log)
) -> SettingsService:
    return SettingsService(SettingsRepository(store), events)


def _now(settings, clock: Clock) -> dict:
    """The season and the moment of the day now, and its picture."""
    now = clock.now()
    season = current_season(settings.seasons, app_day(now))
    moment = current_moment(season, now.strftime("%H:%M"))
    return {"season": season.name, "moment": moment, "background_url": background_url(season.name, moment)}


def _present(service: SettingsService, clock: Clock) -> dict:
    settings = service.settings()
    return {
        "settings": settings.model_dump(mode="json"),
        "features": service.features().model_dump(mode="json"),
        "now": _now(settings, clock),
    }


def _given(body: BaseModel) -> dict:
    return {name: getattr(body, name) for name in body.model_fields_set if getattr(body, name) is not None}


@router.get("")
def get_settings(service: SettingsService = Depends(get_settings_service), clock: Clock = Depends(get_clock)):
    return _present(service, clock)


@router.patch("")
def update_settings(
    body: SettingsPatch, service: SettingsService = Depends(get_settings_service), clock: Clock = Depends(get_clock)
):
    changes = _given(body)
    if "streak_week" in changes:  # its pictures change only through their own routes, below
        current = service.settings().streak_week
        changes["streak_week"] = changes["streak_week"].model_copy(
            update={"prize_image": current.prize_image, "second_image": current.second_image}
        )
    service.update_settings(changes)
    return _present(service, clock)


# ---------- the pictures of the week's prizes (rachas.html) ----------


class ImageIn(BaseModel):
    image: str | None = None


def get_week_prize_images(
    service: SettingsService = Depends(get_settings_service),
    libraries: ImageLibraries = Depends(get_image_libraries),
    photos: PhotoStore = Depends(get_photo_store),
) -> WeekPrizeImages:
    return WeekPrizeImages(service, libraries, photos)


@router.get("/week-prizes")
def week_prize_images(images: WeekPrizeImages = Depends(get_week_prize_images)):
    return images.view()


@router.patch("/week-prizes/{which}")
def set_week_prize_image(which: Which, body: ImageIn, images: WeekPrizeImages = Depends(get_week_prize_images)):
    return images.set_image(which, body.image)


@router.put("/week-prizes/{which}/photo")
async def upload_week_prize_photo(
    which: Which, request: Request, images: WeekPrizeImages = Depends(get_week_prize_images)
):
    """Upload the raw image as the request body (no multipart needed)."""
    media_type = request.headers.get("content-type", "").split(";")[0].strip()
    return images.set_photo(which, await request.body(), media_type)


@router.patch("/features")
def update_features(
    body: FeaturesPatch,
    service: SettingsService = Depends(get_settings_service),
    clock: Clock = Depends(get_clock),
    streaks: StreaksRepository = Depends(get_streaks_repository),
):
    if body.streaks and not service.features().streaks:
        streaks.restart()  # rachas switched on: each child's starts today, nothing before is judged
    service.update_features(_given(body))
    return _present(service, clock)


@router.post("/seasons/reset")
def reset_seasons(service: SettingsService = Depends(get_settings_service), clock: Clock = Depends(get_clock)):
    service.reset_seasons()
    return _present(service, clock)


@router.post("/home/reset")
def reset_home(service: SettingsService = Depends(get_settings_service), clock: Clock = Depends(get_clock)):
    service.reset_home()
    return _present(service, clock)


@router.post("/route/reset")
def reset_route(service: SettingsService = Depends(get_settings_service), clock: Clock = Depends(get_clock)):
    service.reset_route()
    return _present(service, clock)


@home_router.get("")
def home_look(store: ConfigStore = Depends(get_config_store), clock: Clock = Depends(get_clock)):
    """How the home screen looks, and the picture of the moment for its background."""
    settings = SettingsRepository(store).settings()
    return {"look": settings.home.model_dump(mode="json"), "background_url": _now(settings, clock)["background_url"]}


@home_router.get("/alien")
def alien_today(store: ConfigStore = Depends(get_config_store), clock: Clock = Depends(get_clock)):
    """The race's alien today (frases-marcianito.html): its sentence and its voice."""
    alien = SettingsRepository(store).settings().alien
    day = app_day(clock.now())
    today, wins_today = alien.today(day), alien.today(day, alien.wins)
    return {
        "says": ALIEN_SAYS if today is None else alien.says[today],
        "today": today,
        "wins": ALIEN_WINS if wins_today is None else alien.wins[wins_today],
        "wins_today": wins_today,
        "pitch": alien.pitch,
        "robot": alien.robot,
    }
