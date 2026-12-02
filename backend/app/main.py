from pathlib import Path
import pymupdf
from fastapi import Depends, FastAPI, File, HTTPException, Query, UploadFile, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse, Response

from app.auth import (
    DEFAULT_DEV_USER_ID,
    create_access_token,
    decode_access_token,
    get_current_user_id,
    get_optional_user_id,
    hash_password,
    verify_password,
)
from app.config import settings
from app.models import (
    AuthResponse,
    DeckProgress,
    DeckSummary,
    LoginRequest,
    OnboardingUpdateRequest,
    RegisterRequest,
    SessionMode,
    StudentProfile,
    StudyDeck,
    TutorVibe,
    UserOut,
)
from app.personas import PERSONAS, VOICE_OPTIONS
from app.services.gemini_live import run_voice_quiz_session
from app.services.pdf_extractor import (
    build_study_deck_from_image,
    build_study_deck_from_images,
    build_study_deck_from_pdf,
    combine_images_to_pdf,
)
from app.store import deck_store, profile_store, user_store

STATIC_DIR = Path(__file__).resolve().parent / "static"

app = FastAPI(
    title="Veko AI Voice Study & Quiz API",
    version="0.2.0",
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
    db_backend = "postgres" if settings.effective_database_url.startswith("postgresql") else "sqlite"
    return {
        "status": "ok",
        "api_key_configured": has_key,
        "database": db_backend,
        "r2_configured": settings.r2_configured,
        "extraction_model": settings.extraction_model,
        "live_model": settings.live_model,
        "saved_decks": deck_store.count_all(),
    }


# ---------------------------------------------------------------------------
# Auth & Onboarding
# ---------------------------------------------------------------------------


@app.post("/api/auth/guest", response_model=AuthResponse)
async def create_guest_session() -> AuthResponse:
    user = user_store.create_guest()
    token = create_access_token(user.id)
    return AuthResponse(token=token, user=user)


@app.post("/api/auth/register", response_model=AuthResponse)
async def register_account(
    payload: RegisterRequest,
    current_user_id: str | None = Depends(get_optional_user_id),
) -> AuthResponse:
    try:
        user = user_store.register(
            email=payload.email,
            password_hash=hash_password(payload.password),
            name=payload.name,
            upgrade_user_id=current_user_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    token = create_access_token(user.id)
    return AuthResponse(token=token, user=user)


@app.post("/api/auth/login", response_model=AuthResponse)
async def login_account(payload: LoginRequest) -> AuthResponse:
    row = user_store.get_by_email(payload.email)
    if not row or not row.password_hash or not verify_password(payload.password, row.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    user = user_store.get(row.id)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    token = create_access_token(user.id)
    return AuthResponse(token=token, user=user)


@app.get("/api/me", response_model=UserOut)
async def get_me(user_id: str = Depends(get_current_user_id)) -> UserOut:
    return user_store.ensure_user(user_id)


@app.patch("/api/me/onboarding", response_model=UserOut)
async def update_onboarding(
    payload: OnboardingUpdateRequest,
    user_id: str = Depends(get_current_user_id),
) -> UserOut:
    updates = payload.model_dump(exclude_unset=True)
    if "onboarding_completed" not in updates:
        updates["onboarding_completed"] = True
    return user_store.update_fields(user_id, **updates)


# ---------------------------------------------------------------------------
# Personas, Options & Profile
# ---------------------------------------------------------------------------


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
async def get_profile(user_id: str = Depends(get_current_user_id)) -> StudentProfile:
    return profile_store.get(user_id)


@app.delete("/api/profile", response_model=StudentProfile)
async def reset_profile(user_id: str = Depends(get_current_user_id)) -> StudentProfile:
    return profile_store.reset(user_id)


# ---------------------------------------------------------------------------
# Uploads & Study Decks (Multi-User Scoped + R2 Storage)
# ---------------------------------------------------------------------------

IMAGE_EXT_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}


@app.post("/api/upload-pdf", response_model=StudyDeck)
@app.post("/api/upload-material", response_model=StudyDeck)
async def upload_pdf(
    file: UploadFile = File(...),
    user_id: str = Depends(get_current_user_id),
) -> StudyDeck:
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
            return deck_store.save(
                deck,
                user_id=user_id,
                file_bytes=raw_bytes,
                file_mime="application/pdf",
            )
        mime = img_mime or "image/jpeg"
        deck = await build_study_deck_from_image(raw_bytes, filename, mime)
        return deck_store.save(
            deck,
            user_id=user_id,
            file_bytes=raw_bytes,
            file_mime=mime,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"Failed to generate study deck: {exc}"
        ) from exc


@app.post("/api/upload-images", response_model=StudyDeck)
async def upload_images(
    files: list[UploadFile] = File(...),
    user_id: str = Depends(get_current_user_id),
) -> StudyDeck:
    if not files:
        raise HTTPException(status_code=400, detail="Please upload at least one photo.")
    if len(files) > 15:
        raise HTTPException(status_code=400, detail="Maximum 15 photos per study deck.")

    images: list[tuple[bytes, str]] = []
    total_bytes = 0
    max_bytes = settings.max_pdf_mb * 1024 * 1024

    for f in files:
        fname = (f.filename or "note.jpg").lower()
        mime = next(
            (m for ext, m in IMAGE_EXT_MIME.items() if fname.endswith(ext)),
            f.content_type if (f.content_type or "").startswith("image/") else "image/jpeg",
        )
        data = await f.read()
        if not data:
            continue
        total_bytes += len(data)
        if total_bytes > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"Combined photos exceed the {settings.max_pdf_mb} MB limit.",
            )
        images.append((data, mime))

    if not images:
        raise HTTPException(status_code=400, detail="Uploaded photos were empty.")

    try:
        label = f"{len(images)}_note_pages.pdf" if len(images) > 1 else (files[0].filename or "note.jpg")
        deck = await build_study_deck_from_images(images, label=label)
        if len(images) > 1:
            combined_pdf = combine_images_to_pdf(images)
            return deck_store.save(
                deck,
                user_id=user_id,
                file_bytes=combined_pdf,
                file_mime="application/pdf",
            )
        return deck_store.save(
            deck,
            user_id=user_id,
            file_bytes=images[0][0],
            file_mime=images[0][1],
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"Failed to generate study deck from photos: {exc}"
        ) from exc


@app.get("/api/decks/{deck_id}/pages/{page_num}.png")
async def render_deck_page(
    deck_id: str,
    page_num: int,
    user_id: str = Depends(get_current_user_id),
) -> Response:
    stored = deck_store.get_file_bytes(deck_id, user_id=user_id)
    if not stored:
        raise HTTPException(
            status_code=404,
            detail="Original file not stored for this deck (re-upload to enable slide view).",
        )
    raw_bytes, mime = stored
    if mime.startswith("image/"):
        return Response(content=raw_bytes, media_type=mime)

    doc = pymupdf.open(stream=raw_bytes, filetype="pdf")
    try:
        if page_num < 1 or page_num > len(doc):
            raise HTTPException(status_code=404, detail=f"Page {page_num} out of range (1-{len(doc)}).")
        pix = doc[page_num - 1].get_pixmap(dpi=150)
        return Response(content=pix.tobytes("png"), media_type="image/png")
    finally:
        doc.close()


@app.get("/api/decks", response_model=list[DeckSummary])
async def list_decks(user_id: str = Depends(get_current_user_id)) -> list[DeckSummary]:
    return deck_store.list_summaries(user_id=user_id)


@app.get("/api/decks/{deck_id}", response_model=StudyDeck)
async def get_deck(deck_id: str, user_id: str = Depends(get_current_user_id)) -> StudyDeck:
    deck = deck_store.get(deck_id, user_id=user_id)
    if not deck:
        raise HTTPException(status_code=404, detail="Study deck not found.")
    return deck


@app.get("/api/decks/{deck_id}/progress", response_model=DeckProgress)
async def get_deck_progress(deck_id: str, user_id: str = Depends(get_current_user_id)) -> DeckProgress:
    deck = deck_store.get(deck_id, user_id=user_id)
    if not deck:
        raise HTTPException(status_code=404, detail="Study deck not found.")
    return deck_store.get_progress(deck)


@app.delete("/api/decks/{deck_id}/progress", response_model=DeckProgress)
async def reset_deck_progress(deck_id: str, user_id: str = Depends(get_current_user_id)) -> DeckProgress:
    deck = deck_store.get(deck_id, user_id=user_id)
    if not deck:
        raise HTTPException(status_code=404, detail="Study deck not found.")
    return deck_store.reset_progress(deck)


@app.delete("/api/decks/{deck_id}")
async def delete_deck(deck_id: str, user_id: str = Depends(get_current_user_id)) -> dict:
    if not deck_store.delete(deck_id, user_id=user_id):
        raise HTTPException(status_code=404, detail="Study deck not found.")
    return {"deleted": deck_id}


# ---------------------------------------------------------------------------
# Voice Study Session WebSocket
# ---------------------------------------------------------------------------


@app.websocket("/ws/voice-quiz")
@app.websocket("/ws/study-session")
async def voice_quiz_ws(
    websocket: WebSocket,
    deck_id: str = Query(...),
    vibe: TutorVibe = Query(TutorVibe.CHILL),
    mode: SessionMode = Query(SessionMode.STUDY),
    model: str | None = Query(None),
    voice: str | None = Query(None),
    token: str | None = Query(None),
) -> None:
    await websocket.accept()
    if token:
        user_id = decode_access_token(token)
        if not user_id:
            await websocket.send_json({"type": "error", "message": "Invalid or expired auth token."})
            await websocket.close(code=1008)
            return
    else:
        user_id = DEFAULT_DEV_USER_ID

    deck = deck_store.get(deck_id, user_id=user_id)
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

    await run_voice_quiz_session(websocket, deck, vibe, mode, model, voice, user_id=user_id)


@app.get("/test-voice", include_in_schema=False)
async def test_voice_page() -> FileResponse:
    return FileResponse(STATIC_DIR / "test_voice.html")
