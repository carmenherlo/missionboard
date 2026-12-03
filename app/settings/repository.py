"""Tunable rules (settings) and on/off switches (features) from config.yaml.

The defaults live here. A key missing from the file takes its default, so adding a
new setting needs no migration; at startup the missing ones are written into the file
(complete), so each family sees them there, can change them, and keeps them: a later
version changing a default does not change theirs. Invalid values stop the app
at startup with a clear error instead of misbehaving later.
"""

from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from app.storage.config_store import ConfigStore

TIME = r"^([01]\d|2[0-3]):[0-5]\d$"


def time_from_yaml_number(value):
    # YAML 1.1 reads an unquoted 4:30 as 270 (base 60); turn it back into "04:30".
    if isinstance(value, int) and not isinstance(value, bool):
        return f"{value // 60:02d}:{value % 60:02d}"
    return value


MOMENTS = ("manana", "dia", "tarde", "noche")


class Season(BaseModel):
    """From its date until the next season starts. Each moment of the day starts at its
    time and lasts until the next one starts; the night goes on past midnight until the
    morning. `name` is also the folder of its pictures, in static/backgrounds/."""

    model_config = ConfigDict(frozen=True)

    name: str = Field(pattern=r"^[a-z0-9-]{1,30}$")
    start: str = Field(pattern=r"^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")  # MM-DD
    manana: str = Field(pattern=TIME)
    dia: str = Field(pattern=TIME)
    tarde: str = Field(pattern=TIME)
    noche: str = Field(pattern=TIME)

    _times = field_validator(*MOMENTS, mode="before")(time_from_yaml_number)

    @model_validator(mode="after")
    def moments_in_order(self):
        times = [getattr(self, moment) for moment in MOMENTS]
        if times != sorted(set(times)):
            raise ValueError(f"{self.name}: the morning, day, evening and night must start in this order")
        return self


DEFAULT_SEASONS = (
    Season(name="primavera", start="03-20", manana="05:00", dia="09:00", tarde="18:00", noche="22:00"),
    Season(name="verano", start="06-21", manana="04:00", dia="08:00", tarde="19:30", noche="23:30"),
    Season(name="otono", start="09-23", manana="05:30", dia="09:30", tarde="17:00", noche="21:00"),
    Season(name="invierno", start="12-21", manana="06:30", dia="10:30", tarde="14:30", noche="18:30"),
)


class HomeLook(BaseModel):
    """How the children's home screen looks (inicio-ajustes.html): the background of the
    moment, its white veil, the names on a pill, and each avatar's lights: a glow round its
    ring and a light behind the animal, beating together. The glow's colour comes from each
    child's own colour (their colour, paler, more intense, or white), never a fixed one."""

    model_config = ConfigDict(extra="ignore", frozen=True)

    background: bool = True
    veil: Literal[0, 25, 45] = 0  # % of white over the picture (the route has 45)
    name_pill: bool = True
    ring_glow: Literal["color", "pale", "vivid", "white", "none"] = "color"
    ring_too: bool = True  # the ring itself in the glow's colour, not only the glow
    centre_light: Literal["color", "white", "none"] = "white"
    strength: Literal[1, 2, 3] = 2
    beat_seconds: Literal[2, 3.5, 5] = 3.5
    shine: bool = False  # a reflection goes once round each ring when the screen opens (off: too much, 12/11)


class RouteLook(BaseModel):
    """How a child's route looks (prueba-ruta-rueda.html): a wheel standing up that turns
    on its vertical axis and always stops on a mission, or the line of before. The open
    missions glow; from one to the next, footprints or dots in the colour of the one they
    come from (grey if it was not done)."""

    model_config = ConfigDict(extra="ignore", frozen=True)

    shape: Literal["wheel", "line"] = "wheel"
    width: Literal["narrow", "normal", "wide", "widest"] = "normal"
    spacing: Literal["close", "normal", "apart"] = "normal"
    inertia: Literal["short", "medium", "long"] = "medium"
    depth: Literal["much", "normal", "little"] = "normal"
    tick: Literal["none", "soft", "loud"] = "soft"
    ends: Literal["bounce", "loop"] = "bounce"
    joint: Literal["paws", "dots"] = "paws"
    grey: bool = True  # not open yet, or not done: in black and white
    veil: Literal[0, 25, 45] = 45  # % of white over the picture


class Notify(BaseModel):
    """The parents' phones that hear from the app, through Home Assistant (padres-menu.html):
    chosen once, for everything that sends a message."""

    model_config = ConfigDict(extra="ignore", frozen=True)

    phones: tuple[str, ...] = ()  # Home Assistant's notify services ("mobile_app_pixel_7")


class ShopNotify(BaseModel):
    """The shop's messages to the phones of Notify (tienda-2.html)."""

    model_config = ConfigDict(extra="ignore", frozen=True)

    on: bool = True  # tell of each order
    remind_at: str = Field(default="17:00", pattern=TIME)  # an order due today and not handed over

    _remind_at = field_validator("remind_at", mode="before")(time_from_yaml_number)


Weekday = Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


class StreakWeek(BaseModel):
    """Rachas (rachas.html, 13/11): the week of fuel tanks. The days that count, the day
    the parents give the prize (it closes the week: a Friday prize, a Saturday-to-Friday
    week) and the prizes: the big one for every day that counts; optionally a smaller one
    for at least `second_percent` % of them (20/11: a share, so days let off do not change
    it). An empty text: a surprise, chosen when it is given."""

    model_config = ConfigDict(extra="ignore", frozen=True)

    days: tuple[Weekday, ...] = ("mon", "tue", "wed", "thu", "fri")
    prize_day: Weekday = "fri"
    prize: str = Field(default="", max_length=40)
    second_on: bool = False
    second_percent: int = Field(default=60, ge=10, le=90)
    second: str = Field(default="", max_length=40)
    # Their pictures (13/11): a library image or an uploaded photo, as a prize's. Changed only
    # through their own routes (settings/week_prizes.py), which check them.
    prize_image: str | None = None
    second_image: str | None = None

    @field_validator("days")
    @classmethod
    def some_days(cls, days):
        if not days or len(set(days)) != len(days):
            raise ValueError("the week needs at least one day, each once")
        return days


ALIEN_SAYS = "¡Mañana os pillo!"
ALIEN_WINS = "¡Ji, ji, ji! ¡Hoy gano yo!"
Saying = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class AlienLook(BaseModel):
    """The race's alien (frases-marcianito.html, 01/12): what it says when the team beats it,
    and when it wins (carrera-videojuego.html, 03/12), one sentence a day of each, in turns; and
    its voice: how high, and how much of a robot's buzz."""

    model_config = ConfigDict(extra="ignore", frozen=True)

    says: tuple[Saying, ...] = (ALIEN_SAYS,)
    wins: tuple[Saying, ...] = (ALIEN_WINS,)
    pitch: Literal["normal", "high", "higher"] = "high"
    robot: Literal["none", "little", "much"] = "little"

    def today(self, day: date, lines: tuple[str, ...] | None = None) -> int | None:
        """Which sentence of `lines` (the team won: `says`) it says on `day` (none left: the app's own)."""
        lines = self.says if lines is None else lines
        return day.toordinal() % len(lines) if lines else None


class Settings(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True)

    stars_per_mission: int = Field(default=1, ge=0)
    daily_prize_spins: int = Field(default=1, ge=0)
    starting_stars: int = Field(default=0, ge=0)  # what a new child starts with
    seasons: tuple[Season, ...] = DEFAULT_SEASONS
    home: HomeLook = HomeLook()
    route: RouteLook = RouteLook()
    notify: Notify = Notify()
    shop_notify: ShopNotify = ShopNotify()
    # Rachas: a day counts with all their missions done (fixed, 20/11).
    streak_week: StreakWeek = StreakWeek()
    alien: AlienLook = AlienLook()

    @field_validator("seasons")
    @classmethod
    def seasons_in_order(cls, seasons):
        starts = [season.start for season in seasons]
        if not seasons or starts != sorted(set(starts)):
            raise ValueError("seasons must be a non-empty list in order of start date, each a different date")
        if len({season.name for season in seasons}) != len(seasons):
            raise ValueError("each season needs its own name")
        return seasons


class Features(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True, strict=True)

    daily_prize: bool = True
    shop: bool = True
    streaks: bool = True
    dashboard: bool = True
    games: bool = False


class SettingsRepository:
    def __init__(self, store: ConfigStore):
        self._store = store

    def settings(self) -> Settings:
        return Settings.model_validate(self._store.load().get("settings") or {})

    def features(self) -> Features:
        return Features.model_validate(self._store.load().get("features") or {})

    def complete(self) -> None:
        """Write into config.yaml the settings and switches it does not have yet, with
        today's defaults (in the models' order; what the family wrote stays as it is)."""
        if not self._store.path.exists():
            return  # nothing saved yet: it is written with the first change
        doc = self._store.load()
        sections = {"settings": Settings(), "features": Features()}
        if all(set(type(model).model_fields) <= set(doc.get(name) or {}) for name, model in sections.items()):
            return
        with self._store.edit() as doc:
            for name, model in sections.items():
                own = doc.get(name) or {}
                defaults = model.model_dump(mode="json")
                doc[name] = {
                    **{key: own.get(key, value) for key, value in defaults.items()},
                    **{key: value for key, value in own.items() if key not in defaults},
                }

    def save(self, section: str, model: BaseModel) -> None:
        """Write one section ("settings" or "features"); keys the app does not know stay."""
        with self._store.edit() as doc:
            doc[section] = {**(doc.get(section) or {}), **model.model_dump(mode="json")}
