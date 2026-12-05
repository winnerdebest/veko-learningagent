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
    assert "PHASE 3: OBJECTIVE MASTERY QUIZ BEFORE MOVING ON" in prompt
    assert "FINAL REMINDER (applies to every turn)" in prompt
    assert [m.value for m in SessionMode] == ["study"]

    import app.personas as personas_mod

    assert not hasattr(personas_mod, "QUIZ_MODE_RULES")

    from app.personas import control_prompt

    for v in (TutorVibe.CHILL, TutorVibe.SAVAGE, TutorVibe.BRAINROT):
        assert control_prompt("nudge", SessionMode.STUDY, v)
        assert control_prompt("idle_goodbye", SessionMode.STUDY, v)
        card_nudge = control_prompt("nudge", SessionMode.STUDY, v, has_active_quiz=True)
        assert card_nudge and "tap an option" in card_nudge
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


def test_quiz_engine_shuffling_single_grading_and_mastery_gate() -> None:
    import random
    from app.models import StudyDeck, StudySection
    from app.services.quiz_engine import (
        SessionQuizTracker,
        build_shuffled_mcq,
        compute_deck_round_size,
        compute_section_round_size,
        parse_option_letter,
    )

    # 1. Tool schema: show_quiz_question must accept ONLY question_id
    decls = {d.name: d for d in RECORD_ANSWER_TOOL.function_declarations}
    assert "show_quiz_question" in decls
    assert list(decls["show_quiz_question"].parameters.properties.keys()) == ["question_id"]

    # 2. Option letter parsing
    assert parse_option_letter("B") == 1
    assert parse_option_letter("option c") == 2
    assert parse_option_letter(0) == 0
    assert parse_option_letter("Z") is None

    # 3. Round sizing strictly in backend bounds (2-5 section, 5-8 deck)
    deck = StudyDeck(
        deck_id="qdeck",
        filename="notes.pdf",
        source_pages=30,
        title="Neuro",
        summary=["sum"],
        sections=[
            StudySection(title="Tiny", explanation="short", key_points=["a"], page_start=1, page_end=1),
            StudySection(
                title="Deep Chapter",
                explanation="x" * 320,
                key_points=["a", "b", "c", "d", "e"],
                page_start=2,
                page_end=10,
            ),
        ],
    )
    assert 2 <= compute_section_round_size(deck, 1) <= 5
    assert compute_section_round_size(deck, 2) == 5
    assert 5 <= compute_deck_round_size(deck) <= 8

    # 4. Shuffling + single grading lock + 60% mastery gate
    q1 = build_shuffled_mcq(
        question_id="s1_q1",
        section_index=1,
        question="Where does glycolysis occur?",
        correct_answer="Cytoplasm",
        distractors=["Nucleus", "Mitochondria", "Ribosome"],
        explanation="Glycolysis occurs in the cytoplasm.",
        rng=random.Random(7),
    )
    q2 = build_shuffled_mcq(
        question_id="s1_q2",
        section_index=1,
        question="Primary energy currency?",
        correct_answer="ATP",
        distractors=["DNA", "RNA", "H2O"],
        explanation="ATP stores usable cellular energy.",
        rng=random.Random(11),
    )
    assert q1 is not None and q2 is not None
    assert q1.options[q1.correct_index] == "Cytoplasm"
    assert q2.options[q2.correct_index] == "ATP"

    tracker = SessionQuizTracker()
    rnd = tracker.start_round(scope="section", section_index=1, questions=[q1, q2])
    rnd.mark_card_shown("s1_q1")
    assert rnd.is_unanswered_on_screen is True

    # First tap locks & grades; second tap is ignored
    res1 = rnd.grade("s1_q1", q1.correct_index, via="tap")
    assert res1 is not None
    att1, rev1 = res1
    assert att1.correct is True
    assert rev1["question_number"] == 1 and rev1["total_in_round"] == 2
    assert rnd.grade("s1_q1", (q1.correct_index + 1) % 4, via="voice") is None

    # Next card advances only on turn_complete
    action, next_q = rnd.advance_on_turn_complete()
    assert action == "next" and next_q is not None and next_q.question_id == "s1_q2"

    # Wrong spoken answer -> 1/2 = 50% < 60% fails mastery gate and records missed question
    wrong_idx = (q2.correct_index + 1) % 4
    res2 = rnd.grade("s1_q2", wrong_idx, via="voice")
    assert res2 is not None and res2[0].correct is False
    action2, _ = rnd.advance_on_turn_complete()
    assert action2 == "finished"
    passed, correct, total, missed = tracker.finalize_active_round()
    assert passed is False and correct == 1 and total == 2
    assert [m.question_id for m in missed] == ["s1_q2"]
    assert 1 in tracker.failed_sections and 1 not in tracker.passed_sections


def test_section_review_deduplicates_background_and_end_call(monkeypatch, tmp_path) -> None:
    import asyncio
    from app.models import StudyDeck, StudySection, TranscriptTurn
    from app.services import session_coach
    from app.store import SectionSessionStore, DeckStore

    call_count = 0

    async def fake_generate(*args, **kwargs):
        nonlocal call_count
        call_count += 1
        await asyncio.sleep(0.05)
        return session_coach._CoachSummaryPayload(
            overview="Solid grasp of Chapter 1.",
            what_went_right=["Explained core rule"],
            what_went_wrong=[],
            patterns_noticed=["Steady pace"],
            focus_next=["Move to Chapter 2"],
        )

    deck_store_tmp = DeckStore(data_dir=tmp_path)
    sec_store_tmp = SectionSessionStore(session_factory=deck_store_tmp._session_factory)
    deck = StudyDeck(
        deck_id="dedup1",
        filename="ch.pdf",
        source_pages=4,
        title="Test Book",
        summary=["s"],
        sections=[StudySection(title="Chapter 1", explanation="e")],
    )
    deck_store_tmp.save(deck, user_id="u_dedup")

    monkeypatch.setattr(session_coach, "generate_section_coach_report", fake_generate)
    monkeypatch.setattr(session_coach, "section_session_store", sec_store_tmp)
    session_coach._INFLIGHT_SUMMARIES.clear()
    session_coach._RECENT_SUMMARIES.clear()

    turns = [TranscriptTurn(role="user", text="Answer 1"), TranscriptTurn(role="veko", text="Nice")]

    async def run():
        r1, r2 = await asyncio.gather(
            session_coach.summarize_and_save_section_once(
                user_id="u_dedup", deck=deck, section_index=1, duration_seconds=90, transcript=turns
            ),
            session_coach.summarize_and_save_section_once(
                user_id="u_dedup", deck=deck, section_index=1, duration_seconds=90, transcript=turns
            ),
        )
        r3 = await session_coach.summarize_and_save_section_once(
            user_id="u_dedup", deck=deck, section_index=1, duration_seconds=90, transcript=turns
        )
        return r1, r2, r3

    r1, r2, r3 = asyncio.run(run())
    assert call_count == 1
    assert r1.id == r2.id == r3.id
    assert r1.overview == "Solid grasp of Chapter 1."


def test_public_config_entitlements_webhook_and_paywall_analytics(tmp_path) -> None:
    from datetime import datetime, timedelta, timezone
    from app.models import PaywallEventIn
    from app.services.billing import BillingService
    from app.store import DeckStore

    # 1. Public config endpoint serves editable copy & limits
    cfg_resp = client.get("/api/config/public")
    assert cfg_resp.status_code == 200
    cfg = cfg_resp.json()
    assert cfg["paywall_headline"]
    assert isinstance(cfg["paywall_benefits"], list) and len(cfg["paywall_benefits"]) >= 3
    assert cfg["free_daily_voice_seconds"] == 300
    assert cfg["plan_badges"] == {}  # none rendered unless configured

    # 2. Isolated BillingService tests: free trial -> trial_exhausted -> Pro webhook -> grace -> cooldown -> pool
    ds = DeckStore(data_dir=tmp_path)
    svc = BillingService(session_factory=ds._session_factory)
    svc.ensure_default_config()

    u = "u_billing_1"
    ent0 = svc.get_entitlement(u)
    assert ent0.entitled is False
    assert ent0.can_start_voice is True
    assert ent0.remaining_seconds == 300

    # Burn 300s free trial -> trial_exhausted
    usg_id = svc.start_usage_session(u, "deck1")
    svc.update_usage_session(usg_id, seconds_used=300, ended=True, end_reason="trial_exhausted")
    ent1 = svc.get_entitlement(u)
    assert ent1.can_start_voice is False
    assert ent1.block_reason == "trial_exhausted"
    assert ent1.voice_returns_at is not None

    # RevenueCat INITIAL_PURCHASE webhook unlocks Pro immediately
    now_ms = int(datetime.now(timezone.utc).timestamp() * 1000)
    exp_ms = int((datetime.now(timezone.utc) + timedelta(days=7)).timestamp() * 1000)
    ok = svc.handle_revenuecat_webhook(
        {
            "event": {
                "type": "INITIAL_PURCHASE",
                "app_user_id": u,
                "product_id": "veko_pro_weekly",
                "store": "APP_STORE",
                "purchased_at_ms": now_ms,
                "expiration_at_ms": exp_ms,
                "price": 3.99,
                "currency": "USD",
            }
        }
    )
    assert ok is True
    ent2 = svc.get_entitlement(u)
    assert ent2.entitled is True
    assert ent2.can_start_voice is True
    assert ent2.billing_issue is False

    # BILLING_ISSUE sets grace banner flag WITHOUT blocking voice access
    grace_ms = int((datetime.now(timezone.utc) + timedelta(days=5)).timestamp() * 1000)
    svc.handle_revenuecat_webhook(
        {
            "event": {
                "type": "BILLING_ISSUE",
                "app_user_id": u,
                "product_id": "veko_pro_weekly",
                "store": "APP_STORE",
                "grace_period_expiration_at_ms": grace_ms,
            }
        }
    )
    ent3 = svc.get_entitlement(u)
    assert ent3.entitled is True
    assert ent3.billing_issue is True
    assert ent3.can_start_voice is True

    # Hit rolling window cap (5400s) -> window_cooldown (NOT trial_exhausted)
    usg2 = svc.start_usage_session(u, "deck1")
    svc.update_usage_session(usg2, seconds_used=5400, ended=True, end_reason="window_cooldown")
    ent4 = svc.get_entitlement(u)
    assert ent4.entitled is True
    assert ent4.can_start_voice is False
    assert ent4.block_reason == "window_cooldown"
    assert ent4.voice_returns_at is not None

    # Hit weekly pool cap (28800s) -> pool_exhausted
    usg3 = svc.start_usage_session(u, "deck1")
    svc.update_usage_session(usg3, seconds_used=25000, ended=True, end_reason="pool_exhausted")
    ent5 = svc.get_entitlement(u)
    assert ent5.entitled is True
    assert ent5.can_start_voice is False
    assert ent5.block_reason == "pool_exhausted"

    # Paywall funnel analytics event logs cleanly
    ev_id = svc.log_paywall_event(
        u,
        PaywallEventIn(event="paywall_viewed", source="trial_end", product_id="veko_pro_weekly", outcome="shown"),
    )
    assert ev_id


def test_admin_api_end_to_end(monkeypatch) -> None:
    from app.config import settings
    from app.services.billing import billing_service

    monkeypatch.setattr(settings, "admin_email", "boss@veko.app")
    monkeypatch.setattr(settings, "admin_password", "super-secret-admin-pw")

    # 1. Unauthenticated and normal student tokens are rejected
    assert client.get("/api/admin/overview").status_code == 401
    guest = client.post("/api/auth/guest").json()
    student_headers = {"Authorization": f"Bearer {guest['token']}"}
    assert client.get("/api/admin/overview", headers=student_headers).status_code == 403

    # 2. Wrong password -> 401, valid login -> 200 JWT
    bad = client.post(
        "/api/admin/login",
        json={"email": "boss@veko.app", "password": "wrong"},
    )
    assert bad.status_code == 401

    good = client.post(
        "/api/admin/login",
        json={"email": "boss@veko.app", "password": "super-secret-admin-pw"},
    )
    assert good.status_code == 200
    admin_headers = {"Authorization": f"Bearer {good.json()['token']}"}
    assert client.get("/api/admin/me", headers=admin_headers).json()["email"] == "boss@veko.app"

    # 3. Overview, Users, Revenue, Usage endpoints return structured payloads
    ov = client.get("/api/admin/overview?days=7", headers=admin_headers)
    assert ov.status_code == 200
    assert "kpis" in ov.json() and len(ov.json()["daily_series"]) == 7

    users_resp = client.get("/api/admin/users", headers=admin_headers)
    assert users_resp.status_code == 200
    uid = guest["user"]["id"]
    assert any(u["id"] == uid for u in users_resp.json()["users"])

    # 4. Grant Pro -> verify entitlement -> Revoke Free -> Reset Usage
    grant = client.post(
        f"/api/admin/users/{uid}/subscription",
        headers=admin_headers,
        json={"action": "grant_pro", "days": 14, "note": "beta tester"},
    )
    assert grant.status_code == 200
    assert grant.json()["entitlement"]["entitled"] is True

    revoke = client.post(
        f"/api/admin/users/{uid}/subscription",
        headers=admin_headers,
        json={"action": "revoke_free"},
    )
    assert revoke.status_code == 200
    assert revoke.json()["entitlement"]["entitled"] is False

    reset = client.post(
        f"/api/admin/users/{uid}/reset-usage",
        headers=admin_headers,
        json={"scope": "today"},
    )
    assert reset.status_code == 200 and reset.json()["ok"] is True

    # 5. Revenue & Usage endpoints
    assert client.get("/api/admin/revenue?days=30", headers=admin_headers).status_code == 200
    assert client.get("/api/admin/usage?days=30", headers=admin_headers).status_code == 200

    # 6. Config read + update + restore
    orig_cfg = client.get("/api/admin/config", headers=admin_headers).json()["config"]
    try:
        upd = client.put(
            "/api/admin/config",
            headers=admin_headers,
            json={
                "paywall_headline": "Admin Edited Headline",
                "free_daily_voice_seconds": 420,
                "plan_badges": {"veko_pro_yearly": {"label": "Best value", "style": "accent"}},
            },
        )
        assert upd.status_code == 200
        assert upd.json()["config"]["paywall_headline"] == "Admin Edited Headline"
        assert upd.json()["config"]["free_daily_voice_seconds"] == 420
        pub = client.get("/api/config/public").json()
        assert pub["paywall_headline"] == "Admin Edited Headline"
        assert pub["plan_badges"]["veko_pro_yearly"]["label"] == "Best value"
    finally:
        billing_service.set_config_key("paywall_headline", orig_cfg["paywall_headline"])
        billing_service.set_config_key("free_daily_voice_seconds", orig_cfg["free_daily_voice_seconds"])
        billing_service.set_config_key("plan_badges", orig_cfg["plan_badges"])


def test_admin_google_oauth_allowlist_and_redirect_guard(monkeypatch) -> None:
    from app.config import settings
    from app.main import _is_allowed_admin_redirect

    assert "winnerbrown9@gmail.com" in settings.admin_email_allowlist
    assert _is_allowed_admin_redirect("http://localhost:3001/api/auth/callback") is True
    assert _is_allowed_admin_redirect("https://veko-admin.vercel.app/api/auth/callback") is True
    assert _is_allowed_admin_redirect("https://evil.example.com/api/auth/callback") is False
    assert _is_allowed_admin_redirect("https://veko-admin.vercel.app/not-callback") is False

    # Open redirect attempt is rejected with 400
    monkeypatch.setattr(settings, "google_client_id", "test-cid")
    monkeypatch.setattr(settings, "google_client_secret", "test-csec")
    bad = client.get(
        "/api/admin/auth/google/start?redirect_to=https://evil.example.com/api/auth/callback",
        follow_redirects=False,
    )
    assert bad.status_code == 400

    good = client.get(
        "/api/admin/auth/google/start?redirect_to=https://veko-admin.vercel.app/api/auth/callback",
        follow_redirects=False,
    )
    assert good.status_code == 307
    assert "accounts.google.com/o/oauth2/v2/auth" in good.headers["location"]


def test_push_token_registration_lifecycle() -> None:
    from app.services.push import push_service

    guest = client.post("/api/auth/guest").json()
    headers = {"Authorization": f"Bearer {guest['token']}"}
    uid = guest["user"]["id"]
    fake_tok = f"ExponentPushToken[test_{uid[:10]}]"

    reg = client.post(
        "/api/me/push-token",
        headers=headers,
        json={"token": fake_tok, "platform": "android"},
    )
    assert reg.status_code == 200 and reg.json()["ok"] is True
    assert fake_tok in push_service.list_user_tokens(uid)

    rem = client.delete(f"/api/me/push-token?token={fake_tok}", headers=headers)
    assert rem.status_code == 200 and rem.json()["removed"] == 1
    assert fake_tok not in push_service.list_user_tokens(uid)



