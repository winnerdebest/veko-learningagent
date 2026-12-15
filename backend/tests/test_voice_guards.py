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


def test_section_quiz_fallback_stays_scoped_to_active_section():
    from app.models import QuizQuestion, StudyDeck, StudySection
    from app.services.quiz_engine import _build_local_fallback_mcqs, _extract_section_notes

    deck = StudyDeck(
        deck_id="scoped-1",
        filename="bio.pdf",
        source_pages=4,
        title="Biology",
        summary=["Cell biology basics"],
        sections=[
            StudySection(
                title="Glycolysis",
                explanation="Glycolysis breaks glucose into pyruvate in the cytoplasm.",
                key_points=[
                    "Glycolysis happens in the cytoplasm without oxygen.",
                    "Net yield of glycolysis is 2 ATP and 2 NADH.",
                ],
                page_start=0,
                page_end=0,
            ),
            StudySection(
                title="Krebs Cycle",
                explanation="The Krebs cycle occurs inside the mitochondrial matrix.",
                key_points=["Krebs cycle produces CO2 and FADH2 in mitochondria."],
                page_start=0,
                page_end=0,
            ),
        ],
        questions=[
            QuizQuestion(
                id="q_later",
                topic="Krebs Cycle",
                question="Where does the Krebs cycle occur?",
                expected_answer="In the mitochondrial matrix.",
                hint="Inside the powerhouse.",
                options=["Mitochondrial matrix", "Cytoplasm", "Nucleus", "Ribosome"],
                correct_index=0,
            ),
        ],
        source_text="Chapter 1 Glycolysis ... Chapter 2 Krebs Cycle mitochondrial matrix FADH2",
    )

    notes = _extract_section_notes(deck, section_index=1)
    assert "Glycolysis" in notes
    assert "Krebs Cycle" not in notes

    mcqs = _build_local_fallback_mcqs(deck, section_index=1, count=2, scope="section")
    assert len(mcqs) == 2
    for m in mcqs:
        assert "Krebs" not in m.question
        assert "Glycolysis" in m.question

