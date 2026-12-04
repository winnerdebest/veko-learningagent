import asyncio
import json
import logging

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.config import settings
from app.models import QuizAttemptLog, StudyDeck, TranscriptTurn

logger = logging.getLogger("veko")


class _CoachSummaryPayload(BaseModel):
    overview: str = Field(
        ...,
        description="A crisp 2-sentence overview strictly about how the student handled THIS specific section.",
    )
    what_went_right: list[str] = Field(
        default_factory=list,
        description="2-4 specific concepts, answers, or moments the student got right in this section.",
    )
    what_went_wrong: list[str] = Field(
        default_factory=list,
        description="2-4 specific mistakes, wrong guesses, or gaps in this section.",
    )
    patterns_noticed: list[str] = Field(
        default_factory=list,
        description=(
            "1-3 candid, helpful behavioral/study-habit observations noticed from the conversation "
            "(e.g. getting distracted, rushing answers, hesitating on definitions, clicking fast with analogies)."
        ),
    )
    focus_next: list[str] = Field(
        default_factory=list,
        description="2-3 concrete, high-yield things to focus on next for THIS exact section.",
    )


def _fallback_report(section_title: str, transcript: list[TranscriptTurn]) -> _CoachSummaryPayload:
    user_turns = [t.text.strip() for t in transcript if t.role == "user" and t.text.strip()]
    if not user_turns:
        return _CoachSummaryPayload(
            overview=f"You started exploring {section_title}. Jump back in and answer a few quick questions out loud so Veko can gauge your mastery.",
            what_went_right=["Showed up and opened the section to get started."],
            what_went_wrong=["Didn't speak enough answers yet to test recall on this section."],
            patterns_noticed=["Try talking through at least 2–3 questions out loud next time so active recall kicks in."],
            focus_next=[f"Do a quick 3-minute voice drill on the core ideas of {section_title}."],
        )
    return _CoachSummaryPayload(
        overview=f"You worked through {section_title} across {len(user_turns)} spoken exchanges with Veko.",
        what_went_right=[f"Actively talked through {section_title} instead of passively skimming."],
        what_went_wrong=["Some key details still need another quick recall pass to stick under exam pressure."],
        patterns_noticed=["Speaking answers out loud helps expose gaps fast—keep pushing for full explanations."],
        focus_next=[f"Re-test the main takeaways of {section_title} from memory without looking at notes."],
    )


async def generate_section_coach_report(
    deck: StudyDeck,
    section_index: int,
    section_title: str,
    transcript: list[TranscriptTurn],
    vibe: str = "chill",
    quiz_log: list[QuizAttemptLog] | None = None,
) -> _CoachSummaryPayload:
    """Generate a concise, honest, strictly section-scoped AI Coach Overview."""
    sec = (
        deck.sections[section_index - 1]
        if 1 <= section_index <= len(deck.sections)
        else None
    )
    resolved_title = section_title or (sec.title if sec else f"Section {section_index}")
    attempts = quiz_log or []

    if (
        not settings.gemini_api_key
        or settings.gemini_api_key.startswith("your_")
        or (not transcript and not attempts)
    ):
        return _fallback_report(resolved_title, transcript)

    lines = []
    for turn in transcript[-60:]:
        speaker = "Student" if turn.role == "user" else "Veko"
        text = turn.text.strip()
        if text:
            lines.append(f"{speaker}: {text}")
    transcript_block = "\n".join(lines)[:12000]

    quiz_lines = []
    for i, a in enumerate(attempts, start=1):
        verdict = "RIGHT" if a.correct else "WRONG"
        secs = round(a.time_taken_ms / 1000, 1) if a.time_taken_ms else 0
        opts = " | ".join(f"{chr(65 + idx)}) {opt}" for idx, opt in enumerate(a.options[:4]))
        quiz_lines.append(
            f"Q{i} [{verdict}, via {a.via}, {secs}s]: {a.question}\n"
            f"   Options: {opts}\n"
            f"   Student answered: {a.student_answer} | Correct: {a.correct_answer}"
        )
    quiz_block = "\n".join(quiz_lines)[:6000] if quiz_lines else "(no objective quiz cards attempted)"

    sec_notes = ""
    if sec:
        pts = "\n".join(f"- {p}" for p in sec.key_points[:8])
        sec_notes = f"Section explanation: {sec.explanation}\nKey points:\n{pts}"

    prompt = f"""You are Veko's post-session study coach.
Analyze ONLY the student's performance on Section {section_index}: "{resolved_title}" from the deck "{deck.title}".

CRITICAL RULES:
- Your entire report MUST be strictly about Section {section_index} ("{resolved_title}"). Do NOT summarize other sections.
- Do NOT repeat everything Veko said. Give a sharp, honest, human coaching analysis.
- Be specific about what the student actually got RIGHT and what they actually got WRONG or struggled with (use both the quiz card log and spoken transcript).
- In `patterns_noticed`, call out real study habits/behaviors you observed (for example: rushing guesses in <3s, hesitating long on definitions, tapping wrong distractors, sounding distracted, or clicking fast with analogies). Keep it honest, constructive, and human.
- Keep each bullet short (1 sentence max).
- Tutor vibe during this session was: {vibe}.

SECTION REFERENCE NOTES:
{sec_notes}

OBJECTIVE QUIZ LOG FOR SECTION {section_index}:
{quiz_block}

SESSION TRANSCRIPT FOR SECTION {section_index}:
{transcript_block}
"""

    client = genai.Client(api_key=settings.gemini_api_key)
    # Put stable gemini-2.5-flash first so preview-model 503 spikes don't delay/break reviews
    models_to_try = [
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite",
        settings.extraction_model,
    ] + [m.strip() for m in settings.extraction_fallback_models.split(",") if m.strip()]
    models_to_try = list(dict.fromkeys(models_to_try))[:5]

    def _call(model_name: str) -> _CoachSummaryPayload:
        resp = client.models.generate_content(
            model=model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=_CoachSummaryPayload,
                temperature=0.35,
            ),
        )
        raw = resp.text or "{}"
        return _CoachSummaryPayload.model_validate_json(raw)

    for model_name in models_to_try:
        try:
            return await asyncio.to_thread(_call, model_name)
        except Exception as exc:
            logger.warning("Section coach summary failed on %s: %s", model_name, exc)

    return _fallback_report(resolved_title, transcript)
