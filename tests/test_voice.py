from pathlib import Path

import pytest

from app.voice.service import MODEL_NAME, Voice, closed

DEV_MODEL = Path(__file__).parent.parent / "data" / "voices" / MODEL_NAME


def test_without_a_model_the_tablet_reads(client):
    assert client.get("/api/voice/status").json() == {"available": False}
    assert client.get("/api/voice", params={"text": "Hola"}).status_code == 503


def test_text_too_long_or_empty(client):
    assert client.get("/api/voice", params={"text": ""}).status_code == 422
    assert client.get("/api/voice", params={"text": "a" * 601}).status_code == 422


@pytest.mark.skipif(not DEV_MODEL.is_file(), reason="the voice model is only on a development machine")
def test_the_natural_voice_says_it_and_keeps_it(tmp_path):
    voice = Voice(DEV_MODEL, tmp_path / "cache")
    audio = voice.speak("Comienza el aseo.")
    assert audio[:4] == b"RIFF" and len(audio) > 10_000
    assert len(list((tmp_path / "cache").glob("*.wav"))) == 1
    assert voice.speak("Comienza el aseo.") == audio


def test_a_bare_word_is_closed_like_a_sentence():
    # Piper cuts a bare word short ("gorr" for "gorro").
    assert closed("Gorro") == "Gorro."
    assert closed(" Bufanda ") == "Bufanda."
    assert closed("¡Muy bien!") == "¡Muy bien!"


@pytest.mark.skipif(not DEV_MODEL.is_file(), reason="the voice model is only on a development machine")
def test_the_voice_ends_in_silence(tmp_path):
    import io
    import wave

    with wave.open(io.BytesIO(Voice(DEV_MODEL, tmp_path).speak("Gorro"))) as wav:
        frames = wav.readframes(wav.getnframes())
        tail = int(wav.getframerate() * 0.2) * wav.getsampwidth()
    assert frames[-tail:] == bytes(tail)


@pytest.mark.skipif(not DEV_MODEL.is_file(), reason="the voice model is only on a development machine")
def test_slower_for_the_alien_kept_apart(tmp_path):
    import io
    import wave

    voice = Voice(DEV_MODEL, tmp_path)

    def seconds(audio):
        with wave.open(io.BytesIO(audio)) as wav:
            return wav.getnframes() / wav.getframerate()

    usual, slow = voice.speak("¡Mañana os pillo!"), voice.speak("¡Mañana os pillo!", slow=1.6)
    assert seconds(slow) > seconds(usual) * 1.2
    assert len(list(tmp_path.glob("*.wav"))) == 2


def test_slow_has_its_limits(client):
    assert client.get("/api/voice", params={"text": "Hola", "slow": 0.5}).status_code == 422
    assert client.get("/api/voice", params={"text": "Hola", "slow": 4}).status_code == 422
