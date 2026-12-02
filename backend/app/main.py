from pathlib import Path
import pymupdf
from fastapi import FastAPI, File, HTTPException, Query, UploadFile, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse, Response

from app.config import settings
from app.models import DeckProgress, DeckSummary, SessionMode, StudentProfile, StudyDeck, TutorVibe
from app.personas import PERSONAS, VOICE_OPTIONS
from app.services.gemini_live import run_voice_quiz_session
from app.services.pdf_extractor import (
    build_study_deck_from_image,
    build_study_deck_from_pdf,
)
from app.store import deck_store, profile_store

STATIC_DIR = Path(__file__).resolve().parent / "static"

app = FastAPI(
    title="Veko AI Voice Study & Quiz API",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/", include_in_schema=False)
async def root() -> RedirectResponse:
    return RedirectResponse(url="/test-voice")


@app.get("/health")
async def health() -> dict:
    has_key = bool(
        settings.gemini_api_key and not settings.gemini_api_key.startswith("your_")
    )
    return {
        "status": "ok",
        "api_key_configured": has_key,
        "extraction_model": settings.extraction_model,
        "live_model": settings.live_model,
        "saved_decks": len(deck_store.list_summaries()),
    }


@app.get("/api/personas")
async def list_personas() -> list[dict]:
    return [
        {
            "vibe": p.vibe.value,
            "label": p.label,
            "tagline": p.tagline,
            "voice": p.voice_name,
        }
        for p in PERSONAS.values()
    ]


@app.get("/api/options")
async def session_options() -> dict:
    return {
        "live_models": settings.live_models,
        "default_live_model": settings.live_model,
        "voices": VOICE_OPTIONS,
        "modes": [m.value for m in SessionMode],
    }


@app.get("/api/profile", response_model=StudentProfile)
async def get_profile() -> StudentProfile:
    return profile_store.get()


@app.delete("/api/profile", response_model=StudentProfile)
async def reset_profile() -> StudentProfile:
    return profile_store.reset()


IMAGE_EXT_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}


@app.post("/api/upload-pdf", response_model=StudyDeck)
@app.post("/api/upload-material", response_model=StudyDeck)
async def upload_pdf(file: UploadFile = File(...)) -> StudyDeck:
    filename = file.filename or "lecture.pdf"
    lower = filename.lower()
    is_pdf = lower.endswith(".pdf") or file.content_type == "application/pdf"
    img_mime = next(
        (mime for ext, mime in IMAGE_EXT_MIME.items() if lower.endswith(ext)),
        file.content_type if (file.content_type or "").startswith("image/") else None,
    )

    if not is_pdf and not img_mime:
        raise HTTPException(
            status_code=400,
            detail="Please upload a PDF or a slide photo (JPG, PNG, WEBP).",
        )

    raw_bytes = await file.read()
    max_bytes = settings.max_pdf_mb * 1024 * 1024
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds the {settings.max_pdf_mb} MB limit.",
        )

    try:
        if is_pdf:
            deck = await build_study_deck_from_pdf(raw_bytes, filename)
            return deck_store.save(deck, pdf_bytes=raw_bytes)
        deck = await build_study_deck_from_image(raw_bytes, filename, img_mime or "image/jpeg")
        return deck_store.save(deck)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"Failed to generate study deck: {exc}"
        ) from exc


@app.get("/api/decks/{deck_id}/pages/{page_num}.png")
async def render_deck_page(deck_id: str, page_num: int) -> Response:
    pdf_path = deck_store.get_pdf_path(deck_id)
    if not pdf_path:
        raise HTTPException(status_code=404, detail="Original PDF not stored for this deck (re-upload to enable slide view).")
    doc = pymupdf.open(pdf_path)
    try:
        if page_num < 1 or page_num > len(doc):
            raise HTTPException(status_code=404, detail=f"Page {page_num} out of range (1-{len(doc)}).")
        pix = doc[page_num - 1].get_pixmap(dpi=150)
        return Response(content=pix.tobytes("png"), media_type="image/png")
    finally:
        doc.close()


@app.get("/api/decks", response_model=list[DeckSummary])
async def list_decks() -> list[DeckSummary]:
    return deck_store.list_summaries()


@app.get("/api/decks/{deck_id}", response_model=StudyDeck)
async def get_deck(deck_id: str) -> StudyDeck:
    deck = deck_store.get(deck_id)
    if not deck:
        raise HTTPException(status_code=404, detail="Study deck not found.")
    return deck


@app.get("/api/decks/{deck_id}/progress", response_model=DeckProgress)
async def get_deck_progress(deck_id: str) -> DeckProgress:
    deck = deck_store.get(deck_id)
    if not deck:
        raise HTTPException(status_code=404, detail="Study deck not found.")
    return deck_store.get_progress(deck)


@app.delete("/api/decks/{deck_id}/progress", response_model=DeckProgress)
async def reset_deck_progress(deck_id: str) -> DeckProgress:
    deck = deck_store.get(deck_id)
    if not deck:
        raise HTTPException(status_code=404, detail="Study deck not found.")
    return deck_store.reset_progress(deck)


@app.delete("/api/decks/{deck_id}")
async def delete_deck(deck_id: str) -> dict:
    if not deck_store.delete(deck_id):
        raise HTTPException(status_code=404, detail="Study deck not found.")
    return {"deleted": deck_id}


@app.websocket("/ws/voice-quiz")
@app.websocket("/ws/study-session")
async def voice_quiz_ws(
    websocket: WebSocket,
    deck_id: str = Query(...),
    vibe: TutorVibe = Query(TutorVibe.CHILL),
    mode: SessionMode = Query(SessionMode.STUDY),
    model: str | None = Query(None),
    voice: str | None = Query(None),
) -> None:
    await websocket.accept()
    deck = deck_store.get(deck_id)
    if not deck:
        await websocket.send_json({"type": "error", "message": f"Deck '{deck_id}' not found."})
        await websocket.close(code=1008)
        return
    if model and model not in settings.live_models:
        await websocket.send_json({"type": "error", "message": f"Model '{model}' is not in LIVE_MODEL_OPTIONS."})
        await websocket.close(code=1008)
        return
    if voice and voice not in VOICE_OPTIONS:
        voice = None

    await run_voice_quiz_session(websocket, deck, vibe, mode, model, voice)


@app.get("/test-voice", include_in_schema=False)
async def test_voice_page() -> FileResponse:
    return FileResponse(STATIC_DIR / "test_voice.html")
