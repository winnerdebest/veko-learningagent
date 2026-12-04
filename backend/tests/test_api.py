import pymupdf
from fastapi.testclient import TestClient
from google.genai import types

from app.main import app
from app.services.gemini_live import RECORD_ANSWER_TOOL
from app.services.pdf_extractor import extract_pdf_text

client = TestClient(app)


def test_health_endpoint() -> None:
    resp = client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert "extraction_model" in data
    assert "live_model" in data


def test_personas_endpoint() -> None:
    resp = client.get("/api/personas")
    assert resp.status_code == 200
    personas = resp.json()
    vibes = {p["vibe"] for p in personas}
    assert vibes == {"chill", "savage", "brainrot"}


def test_voice_tester_html_served() -> None:
    resp = client.get("/test-voice")
    assert resp.status_code == 200
    assert "Veko" in resp.text
    assert "/ws/study-session" in resp.text


def test_study_prompt_includes_notes_and_human_rules() -> None:
    from app.models import SessionMode, StudyDeck, StudySection, TutorVibe
    from app.personas import build_system_instruction

    deck = StudyDeck(
        deck_id="t1", filename="bio.pdf", source_pages=1, title="Cell Bio",
        summary=["cells"], sections=[StudySection(title="Glycolysis", explanation="Splits glucose.")],
        source_text="Glycolysis happens in the cytoplasm.",
    )
    prompt = build_system_instruction(deck, TutorVibe.CHILL, SessionMode.STUDY)
    assert "Glycolysis happens in the cytoplasm." in prompt
    assert "PERSONALIZED, INTERACTIVE STUDY PARTNER" in prompt
    assert "PHASE 1: QUICK OPENING" in prompt
    assert "PHASE 3: MASTERY GATE BEFORE MOVING ON" in prompt
    assert "FINAL REMINDER (applies to every turn)" in prompt

    from app.personas import control_prompt

    for v in (TutorVibe.CHILL, TutorVibe.SAVAGE, TutorVibe.BRAINROT):
        assert control_prompt("nudge", SessionMode.STUDY, v)
        assert control_prompt("idle_goodbye", SessionMode.STUDY, v)
    assert control_prompt("nudge", SessionMode.STUDY, TutorVibe.SAVAGE) != control_prompt(
        "nudge", SessionMode.STUDY, TutorVibe.CHILL
    )
    assert "Great question" in prompt  # listed as a banned phrase


def test_pymupdf_text_extraction() -> None:
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text(
        (72, 72),
        "Mitochondria are the powerhouse of the cell. ATP is produced via oxidative phosphorylation.",
    )
    pdf_bytes = doc.tobytes()
    doc.close()

    text, pages = extract_pdf_text(pdf_bytes)
    assert pages == 1
    assert "Mitochondria" in text
    assert "oxidative phosphorylation" in text


def test_live_connect_config_schema() -> None:
    cfg = types.LiveConnectConfig(
        response_modalities=[types.Modality.AUDIO],
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name="Aoede")
            )
        ),
        system_instruction=types.Content(
            parts=[types.Part.from_text(text="You are Veko.")]
        ),
        input_audio_transcription=types.AudioTranscriptionConfig(),
        output_audio_transcription=types.AudioTranscriptionConfig(),
        tools=[RECORD_ANSWER_TOOL],
    )
    assert cfg.response_modalities == [types.Modality.AUDIO]
    assert cfg.tools is not None and len(cfg.tools) == 1


def test_upload_rejects_non_pdf() -> None:
    resp = client.post(
        "/api/upload-pdf",
        files={"file": ("notes.txt", b"hello world", "text/plain")},
    )
    assert resp.status_code == 400


def test_deck_progress_tracks_jumps_and_persistence(tmp_path) -> None:
    from app.models import SectionStatus, StudyDeck, StudySection
    from app.store import DeckStore

    store = DeckStore(data_dir=tmp_path)
    deck = StudyDeck(
        deck_id="prog1",
        filename="book.pdf",
        source_pages=20,
        title="Memory Book",
        summary=["sum"],
        sections=[
            StudySection(title="Intro", explanation="a", page_start=1, page_end=4),
            StudySection(title="Working Memory", explanation="b", page_start=5, page_end=10),
            StudySection(title="Long Term", explanation="c", page_start=11, page_end=15),
            StudySection(title="Forgetting", explanation="d", page_start=16, page_end=20),
        ],
    )
    store.save(deck)

    # Start at section 1, then jump straight to section 4 (marking 1 as mastered)
    p = store.update_progress(deck, current_section_index=1)
    assert p.current_section == 1
    assert p.sections[0].status == SectionStatus.IN_PROGRESS

    p = store.update_progress(deck, current_section_index=4, mark_section_index=1, mark_status="mastered")
    assert p.current_section == 4
    assert p.sections[0].status == SectionStatus.MASTERED
    assert p.sections[1].status == SectionStatus.NOT_STARTED  # untouched middle stays untouched
    assert p.sections[2].status == SectionStatus.NOT_STARTED
    assert p.sections[3].status == SectionStatus.IN_PROGRESS
    assert p.completion_pct == 25

    # Reload from disk and confirm persistence
    reloaded = DeckStore(data_dir=tmp_path).get_progress(deck)
    assert reloaded.current_section == 4
    assert reloaded.completion_pct == 25
    assert reloaded.sections[0].status == SectionStatus.MASTERED



def test_guest_onboarding_and_account_upgrade() -> None:
    import uuid

    # 1. Create guest session
    guest_resp = client.post("/api/auth/guest")
    assert guest_resp.status_code == 200
    guest_data = guest_resp.json()
    token = guest_data["token"]
    user_id = guest_data["user"]["id"]
    assert guest_data["user"]["is_guest"] is True
    assert guest_data["user"]["onboarding_completed"] is False

    headers = {"Authorization": f"Bearer {token}"}

    # 2. Save onboarding answers
    ob_resp = client.patch(
        "/api/me/onboarding",
        headers=headers,
        json={
            "name": "Ada",
            "country": "Nigeria",
            "exam_system": "WAEC / University",
            "education_level": "Undergraduate",
            "department": "Computer Science",
            "default_vibe": "savage",
            "study_struggle": "Cramming night before",
            "theme_preference": "dark",
        },
    )
    assert ob_resp.status_code == 200
    ob_user = ob_resp.json()
    assert ob_user["id"] == user_id
    assert ob_user["name"] == "Ada"
    assert ob_user["department"] == "Computer Science"
    assert ob_user["onboarding_completed"] is True

    # 3. Verify GET /api/me returns the saved profile
    me_resp = client.get("/api/me", headers=headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["country"] == "Nigeria"

    # 4. Upgrade guest account to email + password (preserving same user ID & onboarding)
    email = f"ada-{uuid.uuid4().hex[:8]}@example.com"
    reg_resp = client.post(
        "/api/auth/register",
        headers=headers,
        json={"email": email, "password": "secretpassword123"},
    )
    assert reg_resp.status_code == 200
    reg_data = reg_resp.json()
    assert reg_data["user"]["id"] == user_id
    assert reg_data["user"]["is_guest"] is False
    assert reg_data["user"]["onboarding_completed"] is True

    # 5. Login with email + password
    login_resp = client.post(
        "/api/auth/login",
        json={"email": email, "password": "secretpassword123"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["user"]["id"] == user_id


def test_multi_user_deck_isolation() -> None:
    import uuid
    from app.models import StudyDeck
    from app.store import deck_store

    u1 = client.post("/api/auth/guest").json()
    u2 = client.post("/api/auth/guest").json()
    h1 = {"Authorization": f"Bearer {u1['token']}"}
    h2 = {"Authorization": f"Bearer {u2['token']}"}

    deck_id = f"iso-{uuid.uuid4().hex[:8]}"
    deck_store.save(
        StudyDeck(
            deck_id=deck_id,
            filename="u1.pdf",
            source_pages=1,
            title="User 1 Secret Notes",
            summary=["only for user 1"],
        ),
        user_id=u1["user"]["id"],
    )

    try:
        assert client.get(f"/api/decks/{deck_id}", headers=h1).status_code == 200
        assert client.get(f"/api/decks/{deck_id}", headers=h2).status_code == 404
        assert client.delete(f"/api/decks/{deck_id}", headers=h2).status_code == 404
    finally:
        assert client.delete(f"/api/decks/{deck_id}", headers=h1).status_code == 200
