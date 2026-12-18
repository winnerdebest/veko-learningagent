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
    assert cfg["voice_limit_hours"] == 3.0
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

    # Hit rolling window cap (3600s) -> window_cooldown (NOT trial_exhausted)
    usg2 = svc.start_usage_session(u, "deck1")
    svc.update_usage_session(usg2, seconds_used=3600, ended=True, end_reason="window_cooldown")
    ent4 = svc.get_entitlement(u)
    assert ent4.entitled is True
    assert ent4.can_start_voice is False
    assert ent4.block_reason == "window_cooldown"
    assert ent4.voice_returns_at is not None

    # Hit weekly pool cap (10800s) -> pool_exhausted
    usg3 = svc.start_usage_session(u, "deck1")
    svc.update_usage_session(usg3, seconds_used=7500, ended=True, end_reason="pool_exhausted")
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


def test_end_study_session_tool_and_prompt_rules() -> None:
    from app.models import QuizAttemptLog, SectionSessionReport, SessionMode, StudyDeck, StudySection, TutorVibe
    from app.personas import build_system_instruction

    decl_names = {d.name: d for d in (RECORD_ANSWER_TOOL.function_declarations or [])}
    assert "end_study_session" in decl_names
    end_decl = decl_names["end_study_session"]
    assert end_decl.parameters is not None
    assert "feedback_mode" in (end_decl.parameters.properties or {})
    assert "feedback_mode" in (end_decl.parameters.required or [])

    deck = StudyDeck(
        deck_id="end-prompt-1",
        filename="notes.pdf",
        source_pages=2,
        title="Neuro",
        summary=["neurons"],
        sections=[StudySection(title="Synapses", explanation="Signal transmission.")],
    )
    quiz_only_report = SectionSessionReport(
        id="rep1",
        deck_id=deck.deck_id,
        section_index=1,
        section_title="Synapses",
        overview="",
        quiz_log=[
            QuizAttemptLog(
                question_id="q1",
                question="What crosses the synaptic cleft?",
                student_answer="Neurotransmitters",
                correct_answer="Neurotransmitters",
                correct=True,
                via="tap",
            )
        ],
    )
    prompt = build_system_instruction(
        deck,
        TutorVibe.CHILL,
        SessionMode.STUDY,
        past_sessions=[quiz_only_report],
    )
    assert "end_study_session" in prompt
    assert "end this topic" in prompt
    assert "confirm" in prompt.lower() or "clarifying" in prompt.lower()
    assert 'feedback_mode="skip"' in prompt
    assert "Saved quiz score 1/1" in prompt


def test_save_session_activity_preserves_quiz_results_without_overwriting_coach() -> None:
    import uuid
    from app.models import QuizAttemptLog, TranscriptTurn
    from app.store import section_session_store

    uid = client.post("/api/auth/guest").json()["user"]["id"]
    did = f"act-{uuid.uuid4().hex[:8]}"
    q1 = QuizAttemptLog(
        question_id="q1",
        question="What is ATP?",
        student_answer="Energy currency",
        correct_answer="Energy currency",
        correct=True,
        via="tap",
    )
    q2 = QuizAttemptLog(
        question_id="q2",
        question="Where does glycolysis occur?",
        student_answer="Nucleus",
        correct_answer="Cytoplasm",
        correct=False,
        via="voice",
    )

    saved = section_session_store.save_session_activity(
        user_id=uid,
        deck_id=did,
        section_index=1,
        section_title="Bioenergetics",
        vibe="chill",
        duration_seconds=95,
        transcript=[TranscriptTurn(role="user", text="ATP stores energy")],
        quiz_log=[q1],
    )
    assert saved.overview == ""
    assert len(saved.quiz_log) == 1
    assert saved.quiz_log[0].question_id == "q1"

    # Save a Coach Review, then persist additional quiz activity -> Coach Review stays intact
    section_session_store.save_report(
        user_id=uid,
        deck_id=did,
        section_index=1,
        section_title="Bioenergetics",
        vibe="chill",
        duration_seconds=120,
        overview="Solid grasp of ATP basics.",
        what_went_right=["Defined ATP cleanly"],
        what_went_wrong=["Mixed up glycolysis location"],
        patterns_noticed=["Quick on recall"],
        focus_next=["Review cell compartments"],
        transcript=[],
        quiz_log=[q1],
    )
    merged = section_session_store.save_session_activity(
        user_id=uid,
        deck_id=did,
        section_index=1,
        section_title="Bioenergetics",
        vibe="chill",
        duration_seconds=140,
        quiz_log=[q1, q2],
    )
    assert merged.overview == "Solid grasp of ATP basics."
    assert merged.what_went_right == ["Defined ATP cleanly"]
    assert [q.question_id for q in merged.quiz_log] == ["q1", "q2"]


def test_voice_session_ai_end_saves_progress_quiz_and_usage(monkeypatch) -> None:
    import asyncio
    import json
    import types as pytypes
    import uuid

    from app.config import settings
    from app.models import QuizAttemptLog, StudyDeck, StudySection, TutorVibe, UserEntitlement
    from app.services import gemini_live as gl
    from app.store import deck_store, section_session_store

    async def _run_case(feedback_mode: str) -> None:
        uid = client.post("/api/auth/guest").json()["user"]["id"]
        did = f"live-{uuid.uuid4().hex[:8]}"
        deck = StudyDeck(
            deck_id=did,
            user_id=uid,
            filename="lecture.pdf",
            source_pages=3,
            title="Operating Systems",
            summary=["Processes and threads"],
            sections=[
                StudySection(
                    title="Processes",
                    explanation="A process is a running program with its own memory space.",
                    key_points=["Isolated address space", "PCB tracks state"],
                )
            ],
            source_text="A process is a running program.",
        )
        deck_store.save(deck, user_id=uid)

        sent_messages: list[dict] = []
        coach_calls: list[dict] = []
        usage_updates: list[dict] = []

        class FakeWebSocket:
            def __init__(self) -> None:
                self._closed = asyncio.Event()

            async def send_text(self, data: str) -> None:
                sent_messages.append(json.loads(data))

            async def send_bytes(self, data: bytes) -> None:
                pass

            async def receive(self) -> dict:
                await self._closed.wait()
                return {"type": "websocket.disconnect"}

            async def close(self, code: int = 1000) -> None:
                self._closed.set()

        class FakeLiveSession:
            def __init__(self) -> None:
                self._queue: asyncio.Queue = asyncio.Queue()
                self._closed = False

            async def send_client_content(self, **kwargs) -> None:
                # Immediately emit opening greeting completion, user utterance, then end_study_session tool call
                if not hasattr(self, "_triggered"):
                    self._triggered = True
                    await self._queue.put(
                        pytypes.SimpleNamespace(
                            server_content=pytypes.SimpleNamespace(
                                output_transcription=pytypes.SimpleNamespace(text="Hey, ready for Processes?"),
                                turn_complete=True,
                            )
                        )
                    )
                    await self._queue.put(
                        pytypes.SimpleNamespace(
                            server_content=pytypes.SimpleNamespace(
                                input_transcription=pytypes.SimpleNamespace(
                                    text="Can we end the session, no feedback please?"
                                    if feedback_mode == "skip"
                                    else "Can we end the session? I need to go."
                                )
                            )
                        )
                    )
                    await self._queue.put(
                        pytypes.SimpleNamespace(
                            tool_call=pytypes.SimpleNamespace(
                                function_calls=[
                                    pytypes.SimpleNamespace(
                                        id="fc_end_1",
                                        name="end_study_session",
                                        args={"feedback_mode": feedback_mode, "reason": "student_requested"},
                                    )
                                ]
                            )
                        )
                    )

            async def send_tool_response(self, **kwargs) -> None:
                await self._queue.put(
                    pytypes.SimpleNamespace(
                        server_content=pytypes.SimpleNamespace(
                            output_transcription=pytypes.SimpleNamespace(text="Got you, catch you next time!"),
                            turn_complete=True,
                        )
                    )
                )

            async def send_realtime_input(self, **kwargs) -> None:
                pass

            async def receive(self):
                while not self._closed:
                    try:
                        item = await asyncio.wait_for(self._queue.get(), timeout=0.05)
                    except asyncio.TimeoutError:
                        continue
                    if item is None:
                        break
                    yield item

            async def close(self) -> None:
                self._closed = True
                await self._queue.put(None)

        class FakeConnectCtx:
            def __init__(self) -> None:
                self.sess = FakeLiveSession()

            async def __aenter__(self):
                return self.sess

            async def __aexit__(self, exc_type, exc, tb):
                await self.sess.close()

        class FakeGenAIClient:
            def __init__(self, **kwargs) -> None:
                self.aio = pytypes.SimpleNamespace(
                    live=pytypes.SimpleNamespace(connect=lambda **kw: FakeConnectCtx())
                )

        real_sleep = asyncio.sleep

        async def fast_sleep(delay: float):
            await real_sleep(min(delay, 0.02))

        async def fake_summarize(**kwargs):
            coach_calls.append(kwargs)
            raise AssertionError("Coach review should not run automatically on ai_ended/skip")

        def fake_update_usage(usage_id: str, **kwargs):
            usage_updates.append({"usage_id": usage_id, **kwargs})

        monkeypatch.setattr(settings, "gemini_api_key", "test-key-12345")
        monkeypatch.setattr(gl.genai, "Client", FakeGenAIClient)
        monkeypatch.setattr(gl, "prefetch_section_mcqs", lambda *a, **kw: None)
        monkeypatch.setattr(gl, "summarize_and_save_section_once", fake_summarize)
        monkeypatch.setattr(gl.billing_service, "start_usage_session", lambda u, d: "usage-test-id")
        monkeypatch.setattr(gl.billing_service, "update_usage_session", fake_update_usage)
        monkeypatch.setattr(gl.asyncio, "sleep", fast_sleep)

        # Seed a quiz attempt in the tracker so we verify quiz results persist even when feedback is skipped
        tracker = gl.quiz_registry.get_or_create(uid, did)
        tracker.record_attempt(
            1,
            QuizAttemptLog(
                question_id="q_os_1",
                question="What does a PCB store?",
                student_answer="Process state",
                correct_answer="Process state",
                correct=True,
                via="tap",
            ),
        )

        ws = FakeWebSocket()
        try:
            await gl.run_voice_quiz_session(
                websocket=ws,  # type: ignore[arg-type]
                deck=deck,
                vibe=TutorVibe.CHILL,
                user_id=uid,
                entitlement=UserEntitlement(entitled=True, can_start_voice=True, remaining_seconds=3600),
            )
            ended_events = [m for m in sent_messages if m.get("type") == "session_ended"]
            assert len(ended_events) == 1
            assert ended_events[0]["reason"] == "ai_ended"
            assert ended_events[0]["feedback_mode"] == feedback_mode
            assert coach_calls == []

            # Progress, quiz results, and final usage seconds must all be persisted
            prog = deck_store.get_progress(deck)
            assert prog.current_section == 1
            assert prog.sections[0].status.value == "in_progress"

            reports = section_session_store.list_for_deck(uid, did)
            assert len(reports) == 1
            assert reports[0].overview == ""
            assert [q.question_id for q in reports[0].quiz_log] == ["q_os_1"]

            final_flushes = [u for u in usage_updates if u.get("ended") is True]
            assert len(final_flushes) == 1
            assert final_flushes[0]["end_reason"] == "user_voice"
            assert final_flushes[0]["seconds_used"] >= 0
        finally:
            deck_store.delete(did, user_id=uid)

    asyncio.run(_run_case("skip"))
    asyncio.run(_run_case("ask"))


def test_rename_deck_endpoint_and_user_isolation() -> None:
    from app.auth import create_access_token
    from app.models import StudyDeck, StudySection
    from app.store import deck_store

    owner_id = "rename_owner_1"
    other_id = "rename_other_2"
    did = "rename_deck_test_1"
    deck_store.save(
        StudyDeck(
            deck_id=did,
            filename="lecture.pdf",
            source_pages=2,
            title="Original Title",
            summary=["s1"],
            sections=[StudySection(title="Intro", explanation="Basics.")],
        ),
        user_id=owner_id,
    )
    owner_headers = {"Authorization": f"Bearer {create_access_token(owner_id)}"}
    other_headers = {"Authorization": f"Bearer {create_access_token(other_id)}"}

    try:
        # Reject blank title
        blank_resp = client.patch(f"/api/decks/{did}", json={"title": "   "}, headers=owner_headers)
        assert blank_resp.status_code == 400

        # Reject other user
        other_resp = client.patch(f"/api/decks/{did}", json={"title": "Hijack"}, headers=other_headers)
        assert other_resp.status_code == 404

        # Owner rename persists
        ok_resp = client.patch(
            f"/api/decks/{did}",
            json={"title": "  BIO 201 Midterm Notes  "},
            headers=owner_headers,
        )
        assert ok_resp.status_code == 200
        assert ok_resp.json()["title"] == "BIO 201 Midterm Notes"

        fetched = client.get(f"/api/decks/{did}", headers=owner_headers)
        assert fetched.status_code == 200
        assert fetched.json()["title"] == "BIO 201 Midterm Notes"
    finally:
        deck_store.delete(did, user_id=owner_id)


def test_delete_account_endpoint_removes_user_and_decks() -> None:
    import uuid
    from app.models import StudyDeck, StudySection
    from app.store import deck_store, user_store

    # Unauthenticated delete must always be rejected
    assert client.delete("/api/me").status_code == 401

    email = f"delete_me_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "password": "DeletePass123!", "name": "Temp User"},
    )
    assert reg.status_code == 200
    tok = reg.json()["token"]
    uid = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {tok}"}

    did = f"del_deck_{uuid.uuid4().hex[:8]}"
    deck_store.save(
        StudyDeck(
            deck_id=did,
            filename="notes.pdf",
            source_pages=1,
            title="Temp Deck",
            summary=["s1"],
            sections=[StudySection(title="Sec 1", explanation="Content.")],
        ),
        user_id=uid,
    )
    assert deck_store.get(did, user_id=uid) is not None

    del_resp = client.delete("/api/me", headers=headers)
    assert del_resp.status_code == 200
    assert del_resp.json() == {"deleted": uid}

    assert user_store.get(uid) is None
    assert deck_store.get(did, user_id=uid) is None
    assert client.post("/api/auth/login", json={"email": email, "password": "DeletePass123!"}).status_code == 401


def test_production_mode_security_lockdown_and_rate_limit(monkeypatch) -> None:
    import pytest
    from app.config import settings
    from app.rate_limit import rate_limiter

    # Legal URLs default to live landing domain
    pub = client.get("/api/config/public")
    assert pub.status_code == 200
    assert pub.json()["terms_url"] == "https://veko.buildwithwinner.name.ng/terms"
    assert pub.json()["privacy_url"] == "https://veko.buildwithwinner.name.ng/privacy"

    # Enable PRODUCTION_MODE dynamically
    monkeypatch.setattr(settings, "production_mode", True)

    # Weak default JWT_SECRET must fail validation in production
    monkeypatch.setattr(settings, "jwt_secret", "veko-dev-secret-change-in-production")
    with pytest.raises(RuntimeError):
        settings.validate_production_security()

    monkeypatch.setattr(settings, "jwt_secret", "a-very-strong-production-secret-key-0123456789")
    settings.validate_production_security()

    # Unauthenticated endpoints must be rejected & /test-voice disabled
    assert client.get("/api/decks").status_code == 401
    assert client.get("/test-voice").status_code == 404
    root_resp = client.get("/", follow_redirects=False)
    assert root_resp.status_code == 200
    assert root_resp.json()["status"] == "ok"

    # Health hides internal saved_decks count in production
    health_resp = client.get("/health")
    assert health_resp.status_code == 200
    assert "saved_decks" not in health_resp.json()

    # Rate limit blocks brute-force bursts with 429 + Retry-After
    rate_limiter.reset()
    try:
        headers = {"X-Forwarded-For": "203.0.113.77"}
        for _ in range(15):
            r = client.post(
                "/api/auth/login",
                json={"email": "nobody@example.com", "password": "wrong"},
                headers=headers,
            )
            assert r.status_code == 401
        blocked = client.post(
            "/api/auth/login",
            json={"email": "nobody@example.com", "password": "wrong"},
            headers=headers,
        )
        assert blocked.status_code == 429
        assert "retry-after" in {k.lower() for k in blocked.headers.keys()}
    finally:
        rate_limiter.reset()


def test_crash_telemetry_and_admin_crashes(monkeypatch) -> None:
    from app.config import settings
    from app.rate_limit import rate_limiter

    rate_limiter.reset()
    monkeypatch.setattr(settings, "admin_email", "boss@veko.app")
    monkeypatch.setattr(settings, "admin_password", "super-secret-admin-pw")

    guest = client.post("/api/auth/guest").json()
    user_headers = {"Authorization": f"Bearer {guest['token']}"}

    rep = client.post(
        "/api/telemetry/crash",
        json={
            "platform": "ios",
            "os_version": "18.2",
            "app_version": "1.0.0",
            "screen": "/session/[id]",
            "error_name": "TypeError",
            "message": "Cannot read property 'play' of undefined",
            "stack": "TypeError: Cannot read property 'play'\n  at SessionScreen.tsx:412",
            "is_fatal": True,
        },
        headers=user_headers,
    )
    assert rep.status_code == 200
    crash_id = rep.json()["id"]
    assert crash_id

    admin_tok = client.post(
        "/api/admin/login",
        json={"email": "boss@veko.app", "password": "super-secret-admin-pw"},
    ).json()["token"]
    admin_headers = {"Authorization": f"Bearer {admin_tok}"}

    lst = client.get("/api/admin/crashes?status=open", headers=admin_headers)
    assert lst.status_code == 200
    body = lst.json()
    assert body["open_count"] >= 1
    found = [c for c in body["items"] if c["id"] == crash_id]
    assert len(found) == 1
    assert found[0]["platform"] == "ios"
    assert found[0]["is_fatal"] is True

    res = client.patch(
        f"/api/admin/crashes/{crash_id}",
        json={"resolved": True},
        headers=admin_headers,
    )
    assert res.status_code == 200
    assert res.json()["resolved"] is True

    # Resolved crash no longer shows under status=open
    lst_after = client.get("/api/admin/crashes?status=open", headers=admin_headers).json()
    assert all(c["id"] != crash_id for c in lst_after["items"])


def test_security_hardening_oauth_webhook_and_svg_upload(monkeypatch) -> None:
    from app.config import settings
    from app.main import _create_oauth_state, _is_allowed_admin_redirect, _verify_oauth_state
    from app.rate_limit import rate_limiter

    # 1. Admin redirect rejects wildcard *.vercel.app and localhost in production
    monkeypatch.setattr(settings, "production_mode", True)
    assert _is_allowed_admin_redirect("https://veko-admin.vercel.app/api/auth/callback") is True
    assert _is_allowed_admin_redirect("https://evil-attacker.vercel.app/api/auth/callback") is False
    assert _is_allowed_admin_redirect("http://localhost:3000/api/auth/callback") is False

    # Outside production, localhost admin callback is allowed for local dev
    monkeypatch.setattr(settings, "production_mode", False)
    assert _is_allowed_admin_redirect("http://localhost:3000/api/auth/callback") is True
    assert _is_allowed_admin_redirect("https://evil-attacker.vercel.app/api/auth/callback") is False

    # 2. Mobile OAuth state disallows exp:// in production mode
    monkeypatch.setattr(settings, "production_mode", True)
    state = _create_oauth_state("exp://192.168.1.5:8081/--/auth", direct_redirect=True)
    resolved_uri, _, _ = _verify_oauth_state(state)
    assert resolved_uri == settings.mobile_auth_redirect_uri

    # 3. RevenueCat webhook fails closed when secret is empty in production
    monkeypatch.setattr(settings, "revenuecat_webhook_secret", "")
    r_unconfigured = client.post(
        "/api/billing/revenuecat/webhook",
        json={"event": {"type": "INITIAL_PURCHASE", "app_user_id": "u1"}},
    )
    assert r_unconfigured.status_code == 503

    monkeypatch.setattr(settings, "revenuecat_webhook_secret", "super-secret-rc-hook")
    r_bad = client.post(
        "/api/billing/revenuecat/webhook",
        json={"event": {"type": "INITIAL_PURCHASE", "app_user_id": "u1"}},
        headers={"Authorization": "Bearer wrong-secret"},
    )
    assert r_bad.status_code == 401

    # 4. Upload endpoints block SVG files (stored XSS prevention)
    rate_limiter.reset()
    guest = client.post("/api/auth/guest").json()
    headers = {"Authorization": f"Bearer {guest['token']}"}
    svg_bytes = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'

    r_svg_single = client.post(
        "/api/upload-pdf",
        files={"file": ("notes.svg", svg_bytes, "image/svg+xml")},
        headers=headers,
    )
    assert r_svg_single.status_code == 400

    r_svg_multi = client.post(
        "/api/upload-images",
        files=[("files", ("notes.svg", svg_bytes, "image/svg+xml"))],
        headers=headers,
    )
    assert r_svg_multi.status_code == 400


def test_admin_delete_user_wipes_all_data(monkeypatch) -> None:
    import uuid
    from app.config import settings
    from app.models import StudyDeck, StudySection
    from app.rate_limit import rate_limiter
    from app.store import deck_store

    rate_limiter.reset()
    monkeypatch.setattr(settings, "admin_email", "boss@veko.app")
    monkeypatch.setattr(settings, "admin_password", "super-secret-admin-pw")

    email = f"adm_del_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "password": "TestUserPass123!", "name": "Test Delete"},
    )
    assert reg.status_code == 200
    uid = reg.json()["user"]["id"]

    did = f"admdel-{uuid.uuid4().hex[:8]}"
    deck = StudyDeck(
        deck_id=did,
        user_id=uid,
        filename="notes.pdf",
        source_pages=1,
        title="Temp Test Deck",
        summary=["test"],
        sections=[StudySection(title="S1", explanation="Test")],
    )
    deck_store.save(deck, user_id=uid)

    # Unauthenticated delete must be rejected
    assert client.delete(f"/api/admin/users/{uid}").status_code == 401

    admin_tok = client.post(
        "/api/admin/login",
        json={"email": "boss@veko.app", "password": "super-secret-admin-pw"},
    ).json()["token"]
    admin_headers = {"Authorization": f"Bearer {admin_tok}"}

    res = client.delete(f"/api/admin/users/{uid}", headers=admin_headers)
    assert res.status_code == 200
    assert res.json() == {"ok": True, "deleted": uid}

    # Deck, user, and login are permanently gone
    assert deck_store.get(did, user_id=uid) is None
    assert client.get(f"/api/admin/users/{uid}", headers=admin_headers).status_code == 404
    assert client.delete(f"/api/admin/users/{uid}", headers=admin_headers).status_code == 404
    assert client.post("/api/auth/login", json={"email": email, "password": "TestUserPass123!"}).status_code == 401


def test_in_call_chat_helpers() -> None:
    from app.services.gemini_live import (
        MAX_CHAT_TEXT_CHARS,
        _parse_typed_quiz_choice,
        _sanitize_chat_text,
    )

    assert _sanitize_chat_text("  hello\x00   world\n\tthere  ") == "hello world there"
    assert _sanitize_chat_text("   ") == ""
    assert _sanitize_chat_text(None) == ""
    assert len(_sanitize_chat_text("x" * 900)) == MAX_CHAT_TEXT_CHARS

    # Standalone quiz option answers match cleanly
    assert _parse_typed_quiz_choice("A") == 0
    assert _parse_typed_quiz_choice("option b") == 1
    assert _parse_typed_quiz_choice("c.") == 2
    assert _parse_typed_quiz_choice("Answer D!") == 3

    # Full sentences starting with A/B/C/D must NOT be misclassified as quiz choices
    assert _parse_typed_quiz_choice("A quick question about ATP") is None
    assert _parse_typed_quiz_choice("B is confusing, why?") is None
    assert _parse_typed_quiz_choice("Can you explain simpler?") is None


def test_in_call_chat_text_turn_and_quiz_grading(monkeypatch) -> None:
    import asyncio
    import json
    import types as pytypes
    import uuid

    from app.config import settings
    from app.models import StudyDeck, StudySection, TutorVibe, UserEntitlement
    from app.services import gemini_live as gl
    from app.services.quiz_engine import MCQItem
    from app.store import deck_store, section_session_store

    async def _run() -> None:
        uid = client.post("/api/auth/guest").json()["user"]["id"]
        did = f"chat-{uuid.uuid4().hex[:8]}"
        deck = StudyDeck(
            deck_id=did,
            user_id=uid,
            filename="bio.pdf",
            source_pages=2,
            title="Cell Biology",
            summary=["ATP synthesis"],
            sections=[
                StudySection(
                    title="ATP Synthase",
                    explanation="Proton gradient drives ATP synthesis across the inner membrane.",
                    key_points=["Proton gradient", "Oxidative phosphorylation"],
                )
            ],
            source_text="Proton gradient drives ATP synthesis.",
        )
        deck_store.save(deck, user_id=uid)

        sent_messages: list[dict] = []
        client_contents: list[str] = []
        incoming: asyncio.Queue = asyncio.Queue()

        class FakeWebSocket:
            async def send_text(self, data: str) -> None:
                sent_messages.append(json.loads(data))

            async def send_bytes(self, data: bytes) -> None:
                pass

            async def receive(self) -> dict:
                return await incoming.get()

            async def close(self, code: int = 1000) -> None:
                pass

        class FakeLiveSession:
            def __init__(self) -> None:
                self._queue: asyncio.Queue = asyncio.Queue()
                self._closed = False

            async def send_client_content(self, **kwargs) -> None:
                turns = kwargs.get("turns")
                text_val = ""
                if turns and getattr(turns, "parts", None):
                    text_val = getattr(turns.parts[0], "text", "") or ""
                client_contents.append(text_val)
                await self._queue.put(
                    pytypes.SimpleNamespace(
                        server_content=pytypes.SimpleNamespace(
                            output_transcription=pytypes.SimpleNamespace(text="Sure, here is the simple version."),
                            turn_complete=True,
                        )
                    )
                )

            async def send_tool_response(self, **kwargs) -> None:
                pass

            async def send_realtime_input(self, **kwargs) -> None:
                pass

            async def receive(self):
                while not self._closed:
                    try:
                        item = await asyncio.wait_for(self._queue.get(), timeout=0.05)
                    except asyncio.TimeoutError:
                        continue
                    if item is None:
                        break
                    yield item

            async def close(self) -> None:
                self._closed = True
                await self._queue.put(None)

        class FakeConnectCtx:
            def __init__(self) -> None:
                self.sess = FakeLiveSession()

            async def __aenter__(self):
                return self.sess

            async def __aexit__(self, exc_type, exc, tb):
                await self.sess.close()

        class FakeGenAIClient:
            def __init__(self, **kwargs) -> None:
                self.aio = pytypes.SimpleNamespace(
                    live=pytypes.SimpleNamespace(connect=lambda **kw: FakeConnectCtx())
                )

        real_sleep = asyncio.sleep

        async def fast_sleep(delay: float):
            await real_sleep(min(delay, 0.02))

        monkeypatch.setattr(settings, "gemini_api_key", "test-key-12345")
        monkeypatch.setattr(gl.genai, "Client", FakeGenAIClient)
        monkeypatch.setattr(gl, "prefetch_section_mcqs", lambda *a, **kw: None)
        monkeypatch.setattr(gl.billing_service, "start_usage_session", lambda u, d: "usage-chat-test")
        monkeypatch.setattr(gl.billing_service, "update_usage_session", lambda *a, **kw: None)
        monkeypatch.setattr(gl.asyncio, "sleep", fast_sleep)

        async def _drive_client() -> None:
            # Wait until server emits ready
            for _ in range(50):
                if any(m.get("type") == "ready" for m in sent_messages):
                    break
                await real_sleep(0.02)

            # 1. Send normal typed question with messy spacing + client_msg_id
            await incoming.put(
                {
                    "type": "websocket.receive",
                    "text": json.dumps(
                        {
                            "type": "text",
                            "text": "  Can you explain   ATP simply?  ",
                            "client_msg_id": "chat-msg-1",
                        }
                    ),
                }
            )
            await real_sleep(0.05)

            # 2. Seed an active quiz card and answer it by typing "option b"
            tracker = gl.quiz_registry.get_or_create(uid, did)
            rnd = tracker.start_round(
                scope="section",
                section_index=1,
                questions=[
                    MCQItem(
                        question_id="q_atp_1",
                        question="What drives ATP synthase?",
                        options=["Glucose diffusion", "Proton gradient", "RNA splicing", "Mitosis"],
                        correct_index=1,
                        explanation="Protons flowing down their electrochemical gradient spin ATP synthase.",
                        section_index=1,
                    )
                ],
            )
            rnd.mark_card_shown("q_atp_1")

            await incoming.put(
                {
                    "type": "websocket.receive",
                    "text": json.dumps(
                        {
                            "type": "text",
                            "text": "option b",
                            "client_msg_id": "chat-msg-2",
                        }
                    ),
                }
            )
            await real_sleep(0.08)

            # 3. End cleanly
            await incoming.put(
                {
                    "type": "websocket.receive",
                    "text": json.dumps({"type": "end", "skip_feedback": True}),
                }
            )

        ws = FakeWebSocket()
        driver = asyncio.create_task(_drive_client())
        try:
            await gl.run_voice_quiz_session(
                websocket=ws,  # type: ignore[arg-type]
                deck=deck,
                vibe=TutorVibe.CHILL,
                user_id=uid,
                entitlement=UserEntitlement(entitled=True, can_start_voice=True, remaining_seconds=3600),
            )
            await driver

            user_tx = [m for m in sent_messages if m.get("type") == "user_transcript"]
            assert any(
                m.get("text") == "Can you explain ATP simply?"
                and m.get("via") == "chat"
                and m.get("client_msg_id") == "chat-msg-1"
                for m in user_tx
            )
            assert any(
                m.get("text") == "option b"
                and m.get("via") == "chat"
                and m.get("client_msg_id") == "chat-msg-2"
                for m in user_tx
            )
            assert "Can you explain ATP simply?" in client_contents

            reveals = [m for m in sent_messages if m.get("type") == "quiz_reveal"]
            assert len(reveals) == 1
            assert reveals[0]["question_id"] == "q_atp_1"
            assert reveals[0]["correct"] is True
            assert reveals[0]["selected_index"] == 1

            reports = section_session_store.list_for_deck(uid, did)
            assert len(reports) == 1
            assert any(
                t.role == "user" and "Can you explain ATP simply?" in t.text
                for t in reports[0].transcript
            )
            assert any(q.question_id == "q_atp_1" and q.correct for q in reports[0].quiz_log)
        finally:
            if not driver.done():
                driver.cancel()
            deck_store.delete(did, user_id=uid)

    asyncio.run(_run())


def test_cost_optimization_per_user_dedupe_and_security(monkeypatch) -> None:
    import uuid
    import pymupdf
    from app import main as app_main
    from app.models import StudyDeck, StudySection
    from app.rate_limit import rate_limiter
    from app.store import deck_store

    rate_limiter.reset()

    # Build a tiny real 1-page PDF in memory
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Mitochondria generate ATP via oxidative phosphorylation.")
    pdf_bytes = doc.tobytes()
    doc.close()

    extract_calls: list[str] = []

    async def fake_build_pdf(raw: bytes, filename: str, *, user_id: str | None = None) -> StudyDeck:
        extract_calls.append(user_id or "")
        return StudyDeck(
            deck_id=f"dedup-{uuid.uuid4().hex[:8]}",
            filename=filename,
            source_pages=1,
            title="Mitochondria Notes",
            summary=["ATP synthesis"],
            sections=[StudySection(title="ATP", explanation="ATP generation.", page_start=1, page_end=1)],
            source_text="Mitochondria generate ATP.",
        )

    monkeypatch.setattr(app_main, "build_study_deck_from_pdf", fake_build_pdf)
    mem_files: dict[str, bytes] = {}
    monkeypatch.setattr(deck_store._storage, "upload_bytes", lambda k, b, content_type="": mem_files.__setitem__(k, b))
    monkeypatch.setattr(deck_store._storage, "download_bytes", lambda k: mem_files.get(k))
    monkeypatch.setattr(deck_store._storage, "delete_object", lambda k: mem_files.pop(k, None))

    user_a = client.post("/api/auth/guest").json()
    user_b = client.post("/api/auth/guest").json()
    headers_a = {"Authorization": f"Bearer {user_a['token']}"}
    headers_b = {"Authorization": f"Bearer {user_b['token']}"}

    # 1. User A uploads -> runs extraction once
    r1 = client.post(
        "/api/upload-pdf",
        files={"file": ("bio.pdf", pdf_bytes, "application/pdf")},
        headers=headers_a,
    )
    assert r1.status_code == 200
    deck_a1 = r1.json()["deck_id"]
    assert len(extract_calls) == 1

    # 2. User A re-uploads exact same PDF -> deduped at 0 LLM cost!
    r2 = client.post(
        "/api/upload-pdf",
        files={"file": ("bio_copy.pdf", pdf_bytes, "application/pdf")},
        headers=headers_a,
    )
    assert r2.status_code == 200
    assert r2.json()["deck_id"] == deck_a1
    assert len(extract_calls) == 1

    # 3. SECURITY: User B uploading exact same PDF must NEVER receive User A's deck!
    r3 = client.post(
        "/api/upload-pdf",
        files={"file": ("bio.pdf", pdf_bytes, "application/pdf")},
        headers=headers_b,
    )
    assert r3.status_code == 200
    deck_b1 = r3.json()["deck_id"]
    assert deck_b1 != deck_a1
    assert len(extract_calls) == 2

    # 4. SECURITY: Slide PNG endpoint sets private Cache-Control (never public) + nosniff
    # Persist file synchronously so render_deck_page can serve it in test
    deck_obj = deck_store.get(deck_a1, user_id=user_a["user"]["id"])
    assert deck_obj is not None
    deck_store.save(deck_obj, user_id=user_a["user"]["id"], file_bytes=pdf_bytes, file_mime="application/pdf")
    r_png = client.get(f"/api/decks/{deck_a1}/pages/1.png", headers=headers_a)
    assert r_png.status_code == 200
    assert r_png.headers.get("cache-control") == "private, max-age=86400"
    assert r_png.headers.get("x-content-type-options") == "nosniff"
    # Cross-user slide access remains strictly blocked
    assert client.get(f"/api/decks/{deck_a1}/pages/1.png", headers=headers_b).status_code == 404

    # 5. Embedded completion_pct in GET /api/decks eliminates N+1 progress calls
    deck_store.update_progress(deck_obj, current_section_index=1, mark_section_index=1, mark_status="mastered")
    r_list = client.get("/api/decks", headers=headers_a)
    assert r_list.status_code == 200
    item = next(d for d in r_list.json() if d["deck_id"] == deck_a1)
    assert item["completion_pct"] == 100
    assert item["current_section"] == 1

    deck_store.delete(deck_a1, user_id=user_a["user"]["id"])
    deck_store.delete(deck_b1, user_id=user_b["user"]["id"])


def test_cost_optimization_modality_telemetry_sampling_and_mcq_cache(monkeypatch) -> None:
    import types as pytypes
    import uuid
    from app.config import settings
    from app.db import LlmUsageRow, McqCacheRow, SessionLocal
    from app.models import StudyDeck, StudySection
    from app.rate_limit import rate_limiter
    from app.services.billing import billing_service, estimate_voice_cost_usd
    from app.services.gemini_live import _split_modality_tokens
    from app.services.pdf_extractor import _sample_text_for_prompt
    from app.services.quiz_engine import MCQItem, _load_db_mcq_pool, _save_db_mcq_pool
    from app.store import deck_store, user_store

    rate_limiter.reset()

    # 1. Balanced long-PDF sampling keeps opening, middle, and closing pages under budget
    long_pdf = "\n\n".join(f"--- Page {i} ---\n" + ("Content " * 120) for i in range(1, 80))
    sampled = _sample_text_for_prompt(long_pdf, max_chars=12_000)
    assert len(sampled) <= 12_000
    assert "--- Page 1 ---" in sampled
    assert "--- Page 79 ---" in sampled

    # 2. Modality token split & accurate cost math
    p_txt, p_aud = _split_modality_tokens(
        [
            pytypes.SimpleNamespace(modality="TEXT", token_count=100_000),
            pytypes.SimpleNamespace(modality="AUDIO", token_count=50_000),
        ]
    )
    assert (p_txt, p_aud) == (100_000, 50_000)
    split_cost = estimate_voice_cost_usd(
        prompt_tokens=150_000,
        response_tokens=40_000,
        prompt_text_tokens=100_000,
        prompt_audio_tokens=50_000,
        response_text_tokens=10_000,
        response_audio_tokens=30_000,
    )
    flat_cost = estimate_voice_cost_usd(prompt_tokens=150_000, response_tokens=40_000)
    assert round(split_cost, 4) == round(0.05 + 0.15 + 0.02 + 0.36, 4)
    assert split_cost < flat_cost

    # 3. Non-voice LLM usage telemetry + Postgres MCQ cache + full wipe on user delete
    guest = client.post("/api/auth/guest").json()
    uid = guest["user"]["id"]
    did = f"opt-{uuid.uuid4().hex[:8]}"
    deck = StudyDeck(
        deck_id=did,
        user_id=uid,
        filename="notes.pdf",
        source_pages=1,
        title="Opt Deck",
        summary=["s"],
        sections=[StudySection(title="S1", explanation="Exp")],
    )
    deck_store.save(deck, user_id=uid)

    billing_service.log_llm_usage(
        feature="extract_pdf",
        model="gemini-3.1-flash-lite",
        prompt_tokens=50_000,
        response_tokens=2_000,
        user_id=uid,
        deck_id=did,
    )
    _save_db_mcq_pool(
        did,
        1,
        "section",
        [
            MCQItem(
                question_id="q1",
                section_index=1,
                question="What is X?",
                options=["A1", "B1", "C1", "D1"],
                correct_index=2,
                explanation="Because C1.",
            )
        ],
    )
    loaded = _load_db_mcq_pool(did, 1, "section")
    assert loaded is not None and len(loaded) == 1 and loaded[0].correct_index == 2

    # Admin /usage reports non-voice breakdown & modality cost fields cleanly
    monkeypatch.setattr(settings, "admin_email", "boss@veko.app")
    monkeypatch.setattr(settings, "admin_password", "super-secret-admin-pw")
    admin_tok = client.post(
        "/api/admin/login",
        json={"email": "boss@veko.app", "password": "super-secret-admin-pw"},
    ).json()["token"]
    u_res = client.get("/api/admin/usage?days=30", headers={"Authorization": f"Bearer {admin_tok}"})
    assert u_res.status_code == 200
    summary = u_res.json()["summary"]
    assert "voice_cost_usd" in summary
    assert "non_voice_cost_usd" in summary
    assert "extract_pdf" in summary["non_voice_by_feature"]

    # Deleting user wipes both LlmUsageRow and McqCacheRow cleanly (zero orphan data)
    assert user_store.delete_user(uid) is True
    with SessionLocal() as db:
        assert db.query(LlmUsageRow).filter(LlmUsageRow.user_id == uid).count() == 0
        assert db.query(McqCacheRow).filter(McqCacheRow.deck_id == did).count() == 0











