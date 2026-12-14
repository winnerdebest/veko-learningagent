from app.models import SessionMode, StudentProfile, TutorVibe
from app.personas import opening_prompt
from app.services.billing import BillingService
from app.services.gemini_live import _text_requests_quiz


def test_voice_slot_preempts_stale_session_and_protects_new_slot():
    svc = BillingService()
    preempted = []

    slot1 = svc.acquire_voice_slot("user-1", on_preempt=lambda: preempted.append("slot1"))
    assert slot1 is not None

    # Acquiring again for the same user must preempt slot1 and grant slot2
    slot2 = svc.acquire_voice_slot("user-1")
    assert slot2 is not None
    assert slot2 != slot1
    assert preempted == ["slot1"]

    # Releasing old slot1 after teardown must NOT clear new slot2
    svc.release_voice_slot("user-1", slot1)
    assert svc.acquire_voice_slot("user-1", preempt=False) is None

    # Releasing slot2 frees the slot cleanly
    svc.release_voice_slot("user-1", slot2)
    slot3 = svc.acquire_voice_slot("user-1", preempt=False)
    assert slot3 is not None
    svc.release_voice_slot("user-1", slot3)


def test_opening_prompt_always_introduces_veko_and_holds_quiz():
    profile = StudentProfile(name="Winner")
    for vibe in (TutorVibe.CHILL, TutorVibe.SAVAGE, TutorVibe.BRAINROT):
        for _ in range(10):
            prompt = opening_prompt(SessionMode.STUDY, profile, None, vibe=vibe)
            assert "Veko" in prompt
            assert "quiz" in prompt.lower()


def test_text_requests_quiz_detection():
    assert _text_requests_quiz("Quiz me on this section")
    assert _text_requests_quiz("Can you test me now?")
    assert _text_requests_quiz("Let's do a pop quiz")
    assert not _text_requests_quiz("Wait, you didn't even introduce yourself")
    assert not _text_requests_quiz("Hold on explain that part again")
