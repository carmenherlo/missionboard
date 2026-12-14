"""The days gone by keep the missions they had: changing the missions never rewrites the past (14/12)."""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.storage import db
from tests.conftest import PARENT
from tests.test_missions import create_child
from tests.test_settings import FixedClock
from tests.test_today import MONDAY, mission, patch
from tests.test_week import do_day, set_week, week


@pytest.fixture
def clock():
    return FixedClock(MONDAY)


@pytest.fixture
def client(data_dir, clock):
    with TestClient(create_app(data_dir, clock=clock)) as c:
        yield c


@pytest.fixture
def bea(client):
    child = create_child(client)
    client.get(f"/api/children/{child['id']}/week")  # their racha starts today (Monday)
    return child


def tanks(client, child):
    return [t["state"] for t in week(client, child)["tanks"]]


def test_a_mission_added_on_friday_does_not_empty_the_days_before(client, bea, clock):
    set_week(client, second_on=True, second_percent=60, second="Un cuento más")
    item = mission(client, bea, "Despegue", steps=("Uno",))
    week(client, bea)
    for n in range(5):
        do_day(client, bea, item, clock, n)
    mission(client, bea, "Nueva", steps=("Dos",))  # Friday evening, after the child did everything
    assert tanks(client, bea) == ["full", "full", "full", "full", "now"]  # today follows the missions as they are
    clock.moment = MONDAY + timedelta(days=5)
    assert week(client, bea)["result"]["tier"] == "second"  # Friday's new mission was not done


def test_a_mission_moved_to_other_days_keeps_the_days_gone_by(client, bea, clock):
    item = mission(client, bea, "Despegue", steps=("Uno",))
    week(client, bea)
    for n in range(3):
        do_day(client, bea, item, clock, n)
    patch(client, item["id"], days=["thu", "fri"])  # Wednesday: from now on, only Thursday and Friday
    # Monday and Tuesday as they were; today (Wednesday) follows the missions as they are now.
    assert tanks(client, bea) == ["full", "full", "later", "later"]


def test_a_mission_deleted_still_counted_on_the_days_it_was_missed(client, bea, clock):
    item = mission(client, bea, "Despegue", steps=("Uno",))
    other = mission(client, bea, "Otra", steps=("Dos",))
    week(client, bea)
    do_day(client, bea, item, clock, 0)  # Monday: only one of the two
    clock.moment = MONDAY + timedelta(days=1)
    assert client.delete(f"/api/missions/{other['id']}", headers=PARENT).status_code in (200, 204)
    assert tanks(client, bea)[0] == "missed"


def test_the_day_plans_come_with_a_migration(tmp_path):
    db.migrate(tmp_path, db.MIGRATIONS[:23])
    db.migrate(tmp_path)
    with db.connect(tmp_path) as conn:
        assert conn.execute("SELECT count(*) FROM day_plans").fetchone()[0] == 0
