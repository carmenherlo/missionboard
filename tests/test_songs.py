from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from tests.conftest import PARENT
from tests.test_missions import create_child, put_in
from tests.test_routines import make_morning
from tests.test_routines_editor import MADRID, edit
from tests.test_settings import FixedClock

MP3 = b"ID3" + b"\x00" * 64


@pytest.fixture
def clock():
    return FixedClock(datetime(2026, 11, 2, 16, 20, 30, tzinfo=MADRID))


@pytest.fixture
def client(data_dir, clock):
    with TestClient(create_app(data_dir, clock=clock)) as c:
        yield c


@pytest.fixture(autouse=True)
def morning(client):
    return make_morning(client)


def upload(client, name="¡A correr!", data=MP3, seconds=190.4):
    return client.post(
        "/api/songs",
        params={"name": name, "seconds": seconds},
        content=data,
        headers={**PARENT, "Content-Type": "audio/mpeg"},
    )


def part_ids(client):
    return [p["id"] for p in edit(client, "GET").json()["parts"]]


# ---------- the library ----------


def test_a_song_uploaded_renamed_and_heard(client, data_dir):
    song = upload(client).json()
    assert song["name"] == "¡A correr!" and song["seconds"] == 190.4 and song["used_in"] == []
    assert (data_dir / "sounds" / song["file"]).read_bytes() == MP3
    assert client.get(song["url"]).content == MP3
    renamed = client.patch(f"/api/songs/{song['id']}", json={"name": "Correr"}, headers=PARENT).json()
    assert renamed["name"] == "Correr"
    assert [s["name"] for s in client.get("/api/songs").json()] == ["Correr"]


def test_only_songs_and_only_parents(client):
    assert upload(client, data=b"\x89PNG\r\n\x1a\n" + b"\x00" * 20).status_code == 415
    assert upload(client, seconds=0).status_code == 422
    assert upload(client, name="  ").status_code == 422
    assert client.post("/api/songs", params={"name": "x", "seconds": 3}, content=MP3).status_code == 401


def test_a_song_deleted_leaves_the_routines(client, data_dir):
    song = upload(client).json()
    edit(client, "POST", "/music", song=song["id"], start=part_ids(client)[0])
    assert client.get("/api/songs").json()[0]["used_in"] == ["Despegue"]
    assert client.delete(f"/api/songs/{song['id']}", headers=PARENT).status_code == 204
    assert edit(client, "GET").json()["music"] == []
    assert not (data_dir / "sounds" / song["file"]).exists()


# ---------- in a routine ----------


def test_a_song_from_a_card_to_a_card(client):
    song = upload(client).json()["id"]
    parts = part_ids(client)
    routine = edit(client, "POST", "/music", song=song, start=parts[3]).json()
    music = routine["music"][0]
    assert music == {
        "id": music["id"],
        "songs": [song],
        "start": parts[3],
        "until": None,
        "after_voice": False,
        "volume": "mid",
    }
    routine = edit(client, "PATCH", f"/music/{music['id']}", until=parts[5]).json()
    assert routine["music"][0]["until"] == parts[5]
    assert edit(client, "PATCH", f"/music/{music['id']}", until=parts[1]).status_code == 422  # before it starts
    assert edit(client, "PATCH", f"/music/{music['id']}", until="goal").json()["music"][0]["until"] == "goal"
    assert edit(client, "PATCH", f"/music/{music['id']}", until=None).json()["music"][0]["until"] is None
    assert edit(client, "DELETE", f"/music/{music['id']}").json()["music"] == []


def test_two_songs_never_at_once(client):
    song = upload(client).json()["id"]
    parts = part_ids(client)
    music = edit(client, "POST", "/music", song=song, start=parts[1]).json()["music"][0]
    edit(client, "PATCH", f"/music/{music['id']}", until=parts[3])
    assert edit(client, "POST", "/music", song=song, start=parts[2]).status_code == 409
    assert edit(client, "POST", "/music", song=song, start=parts[1]).status_code == 409
    assert edit(client, "POST", "/music", song=song, start=parts[4]).status_code == 200
    assert edit(client, "POST", "/music", song=song, start=parts[0]).status_code == 200
    # Not at the alarm: it rings by itself (to wake up to a song, no alarm and the first part)
    assert edit(client, "POST", "/music", song=song, start="alarm").status_code == 422


def test_the_songs_follow_the_cards(client):
    song = upload(client).json()["id"]
    parts = part_ids(client)
    edit(client, "POST", "/music", song=song, start=parts[0])
    music = edit(client, "POST", "/music", song=song, start=parts[2]).json()["music"]
    later = next(m for m in music if m["start"] == parts[2])
    edit(client, "PATCH", f"/music/{later['id']}", until=parts[4])
    # The part where it ended goes: it plays once
    mission = f"/api/missions/{edit(client, 'GET').json()['mission_id']}"
    client.delete(f"{mission}/tasks/{parts[4]}", headers=PARENT)
    assert next(m for m in edit(client, "GET").json()["music"] if m["start"] == parts[2])["until"] is None
    # The part where it started goes: so does the song
    client.delete(f"{mission}/tasks/{parts[2]}", headers=PARENT)
    assert [m["start"] for m in edit(client, "GET").json()["music"]] == [parts[0]]


def test_the_screen_gets_where_each_song_plays(client, clock):
    song = upload(client).json()
    parts = part_ids(client)
    music = edit(client, "POST", "/music", song=song["id"], start=parts[0]).json()["music"][0]
    edit(client, "PATCH", f"/music/{music['id']}", until=parts[1])
    clock.moment = datetime(2026, 11, 2, 6, 40, tzinfo=MADRID)
    on = client.get("/api/routines/current").json()
    assert on["music"] == [
        {
            "id": music["id"],
            "songs": [{"name": "¡A correr!", "url": song["url"], "seconds": 190.4}],
            "start": 0,
            "until": 1,
            "after_voice": False,
            "volume": "mid",
        }
    ]


def test_an_opus_song_is_ogg(client):
    song = upload(client, data=b"OggS" + b"\x00" * 24 + b"OpusHead" + b"\x00" * 32).json()
    assert song["file"].endswith(".ogg")


def test_songs_one_after_the_other(client):
    first, second = upload(client).json()["id"], upload(client, name="Otra").json()["id"]
    music = edit(client, "POST", "/music", song=first, start=part_ids(client)[0]).json()["music"][0]
    routine = edit(client, "PATCH", f"/music/{music['id']}", songs=[first, second]).json()
    assert routine["music"][0]["songs"] == [first, second]
    assert edit(client, "PATCH", f"/music/{music['id']}", songs=[]).status_code == 422
    assert edit(client, "PATCH", f"/music/{music['id']}", songs=["nope"]).status_code == 404
    client.delete(f"/api/songs/{first}", headers=PARENT)  # out of the list; the other stays
    assert edit(client, "GET").json()["music"][0]["songs"] == [second]
    client.delete(f"/api/songs/{second}", headers=PARENT)  # left without songs: gone
    assert edit(client, "GET").json()["music"] == []


def test_no_song_where_the_alarm_rings(client):
    song = upload(client).json()["id"]
    first = part_ids(client)[0]
    edit(client, "PATCH", alarm_before=0)  # it rings right as the first part starts
    assert edit(client, "POST", "/music", song=song, start=first).status_code == 422
    edit(client, "PATCH", alarm_before=5)  # a while before: a song in the first part is fine
    assert edit(client, "POST", "/music", song=song, start=first).status_code == 200


def test_after_the_voice_and_its_volume(client):
    song = upload(client).json()["id"]
    music = edit(client, "POST", "/music", song=song, start=part_ids(client)[1]).json()["music"][0]
    assert music["volume"] == "mid"
    music = edit(client, "PATCH", f"/music/{music['id']}", after_voice=True, volume="high").json()["music"][0]
    assert music["after_voice"] is True and music["volume"] == "high"
    url = f"/music/{music['id']}"
    assert edit(client, "PATCH", url, volume=None).json()["music"][0]["volume"] == "high"  # null: unchanged
    assert edit(client, "PATCH", url, volume="loud").status_code == 422


def test_a_loud_song_becomes_high():
    from app.storage.config_migrations import upgrade

    music = [{"id": "a", "loud": True}, {"id": "b", "loud": False}, {"id": "c"}]
    a, b, c = upgrade({"version": 24, "routines": [{"id": "r", "music": music}]})["routines"][0]["music"]
    assert (a["volume"], b["volume"], c["volume"]) == ("high", "mid", "mid") and "loud" not in a


def test_started_by_hand_a_song_at_its_goal(client):
    song = upload(client).json()["id"]
    edit(client, "PATCH", wake=None)  # by hand, keeping its goal
    assert edit(client, "POST", "/music", song=song, start="goal").status_code == 200
    routine = edit(client, "GET").json()
    bea = create_child(client)
    put_in(client, routine["mission_id"], bea)
    client.post(f"/api/routines/{routine['id']}/start", json={"kids": [bea["id"]]}, headers=PARENT)
    assert [m["start"] for m in client.get("/api/routines/current").json()["music"]] == ["goal"]
