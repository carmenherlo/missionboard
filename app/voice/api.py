from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response

from app.voice.service import MAX_TEXT, Voice, VoiceUnavailableError

router = APIRouter(prefix="/api/voice", tags=["voice"])


def get_voice(request: Request) -> Voice:
    return request.app.state.voice


@router.get("/status")
def status(voice: Voice = Depends(get_voice)):
    """Whether the natural voice is here; without it, the tablet reads with its own."""
    return {"available": voice.available}


@router.get("")
def speak(
    text: str = Query(min_length=1, max_length=MAX_TEXT),
    slow: float = Query(default=1.0, ge=1.0, le=3.0),
    voice: Voice = Depends(get_voice),
):
    """The text read aloud by the natural voice (WAV), `slow` times slower; 503 without it."""
    try:
        audio = voice.speak(text.strip(), slow)
    except VoiceUnavailableError as error:
        raise HTTPException(status_code=503, detail="No natural voice") from error
    # The same text always sounds the same: the browser may keep it for a day.
    return Response(audio, media_type="audio/wav", headers={"Cache-Control": "max-age=86400"})
