"""La salida de la carrera (carrera-salida.html): a parent launches a race without choosing
anyone, the children join on the tablet and it starts once everyone has (or with «¡A correr!»)."""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from tests.conftest import PARENT
from tests.test_missions import create_child
from tests.test_routines_by_hand import MONDAY
from tests.test_routines_race import race, run  # noqa: F401 (race: a fixture)
from tests.test_settings import FixedClock


@pytest.fixture
def clock():
    return FixedClock(MONDAY)


@pytest.fixture
def client(data_dir, clock):
    with TestClient(create_app(data_dir, clock=clock)) as c:
        yield c


@pytest.fixture
def kids(client):
    return create_child(client), create_child(client, name="Alex", preset="dinosaur")


def launch(client, race, again=False):  # noqa: F811
    return client.post(f"/api/routines/{race['id']}/lobby", params={"again": again}, headers=PARENT)


def join(client, race, kids):  # noqa: F811
    return client.put(f"/api/routines/{race['id']}/lobby/kids", json={"kids": [k["id"] for k in kids]})


def current(client):
    return client.get("/api/routines/current").json()


def test_launched_it_waits_for_its_runners_with_everyone_who_can_run(client, race, kids):  # noqa: F811
    assert launch(client, race).status_code == 204
    waiting = current(client)
    assert waiting["id"] == race["id"] and "parts" not in waiting
    assert [(k["name"], k["chosen"], k["done"]) for k in waiting["lobby"]["kids"]] == [
        ("Bea", False, False),
        ("Alex", False, False),
    ]
    assert waiting["lobby"]["seconds_left"] == 15 * 60


def test_only_a_parent_launches_it_or_calls_it_off(client, race, kids):  # noqa: F811
    assert client.post(f"/api/routines/{race['id']}/lobby").status_code == 401
    assert client.post(f"/api/routines/{race['id']}/start", json={"kids": [kids[0]["id"]]}).status_code == 401
    launch(client, race)
    assert client.delete(f"/api/routines/{race['id']}/lobby").status_code == 401
    assert client.delete(f"/api/routines/{race['id']}/lobby", headers=PARENT).status_code == 204
    assert current(client) is None


def test_joining_one_by_one_it_starts_when_everyone_has(client, race, kids):  # noqa: F811
    launch(client, race)
    assert join(client, race, kids[:1]).status_code == 204
    assert [k["chosen"] for k in current(client)["lobby"]["kids"]] == [True, False]
    join(client, race, kids)
    started = current(client)
    assert "lobby" not in started and started["race"] and started["manual"]
    assert started["started"] > started["now"]  # "3, 2, 1, ¡YA!" first
    assert [p["child"]["name"] for p in started["people"]] == ["Bea", "Alex"]


def test_a_tap_again_takes_a_child_out(client, race, kids):  # noqa: F811
    launch(client, race)
    join(client, race, kids[:1])
    join(client, race, [])
    assert [k["chosen"] for k in current(client)["lobby"]["kids"]] == [False, False]


def test_a_correr_starts_it_with_whoever_joined_and_not_with_nobody(client, race, kids):  # noqa: F811
    launch(client, race)
    assert client.post(f"/api/routines/{race['id']}/lobby/go").status_code == 422
    join(client, race, kids[1:])
    assert client.post(f"/api/routines/{race['id']}/lobby/go").status_code == 204
    assert [p["child"]["name"] for p in current(client)["people"]] == ["Alex"]


def test_who_raced_today_cannot_join_unless_started_again(client, race, kids, clock):  # noqa: F811
    run(client, race, kids[:1], clock, 16)  # Bea raced it
    launch(client, race)
    assert [(k["name"], k["done"]) for k in current(client)["lobby"]["kids"]] == [("Bea", True), ("Alex", False)]
    assert join(client, race, kids).status_code == 422
    join(client, race, kids[1:])  # everyone who can run: it starts
    assert "lobby" not in current(client)
    launch(client, race, again=True)
    assert [k["done"] for k in current(client)["lobby"]["kids"]] == [False, False]


def test_nobody_starts_it_in_15_minutes_it_is_called_off(client, race, kids, clock):  # noqa: F811
    launch(client, race)
    clock.moment = MONDAY + timedelta(minutes=15)
    assert current(client) is None
    assert join(client, race, kids[:1]).status_code == 404


def test_a_routine_with_the_clock_does_not_wait(client, race, kids):  # noqa: F811
    client.put(f"/api/routines/{race['id']}/race", json=None, headers=PARENT)
    assert launch(client, race).status_code == 422
