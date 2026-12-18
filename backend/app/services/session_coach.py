import asyncio
import json
import logging
import time

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.config import settings
from app.models import QuizAttemptLog, SectionSessionReport, StudyDeck, TranscriptTurn
from app.services.billing import billing_service
from app.store import section_session_store

logger = logging.getLogger("veko")


class _CoachSummaryPayload(BaseModel):
    overview: str = Field(
        ...,
        description="ONE crisp, human sentence (<= 22 words) summarizing how the student handled THIS section.",
    )
    what_went_right: list[str] = Field(
        default_factory=list,
        description="1-2 ultra-concise phrases (<= 14 words each) naming specific concepts the student got right.",
    )
    what_went_wrong: list[str] = Field(
        default_factory=list,
        description="1-2 ultra-concise phrases (<= 14 words each) naming specific mistakes or gaps in this section.",
    )
    patterns_noticed: list[str] = Field(
        default_factory=list,
        description=(
            "1 sharp, candid study-habit observation (<= 16 words) noticed from the conversation "
            "(e.g. rushing guesses, hesitating on definitions, clicking fast with analogies)."
        ),
    )
    focus_next: list[str] = Field(
        default_factory=list,
        description="1 concrete, high-yield next action (<= 15 words) to lock in THIS section.",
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
- Keep it SCANNABLE and punchy — NO walls of text and NO repeating the same point across multiple sections!
- Max 14 words per bullet, max 2 items in `what_went_right`, max 2 in `what_went_wrong`, max 1 in `patterns_noticed`, max 1 in `focus_next`.
- `overview` must be ONE crisp sentence (<= 22 words).
- Tutor vibe during this session was: {vibe}.

SECTION REFERENCE NOTES:
{sec_notes}

OBJECTIVE QUIZ LOG FOR SECTION {section_index}:
{quiz_block}

SESSION TRANSCRIPT FOR SECTION {section_index}:
{transcript_block}
"""

    client = genai.Client(api_key=settings.gemini_api_key)
    # Use the active extraction model first, followed by configured fallbacks
    models_to_try = [
        settings.extraction_model,
    ] + [m.strip() for m in settings.extraction_fallback_models.split(",") if m.strip()]
    models_to_try = list(dict.fromkeys(m for m in models_to_try if m))[:6]

    def _call(model_name: str) -> _CoachSummaryPayload:
        low = (model_name or "").lower()
        cfg_kwargs: dict[str, object] = {
            "response_mime_type": "application/json",
            "response_schema": _CoachSummaryPayload,
            "temperature": 0.35,
        }
        if "flash-lite" in low or low.startswith("gemini-3") or low.startswith("gemini-4") or "hydrogen" in low:
            cfg_kwargs["thinking_config"] = types.ThinkingConfig(
                thinking_level=types.ThinkingLevel.MINIMAL
            )
        elif low.startswith("gemini-2.5"):
            cfg_kwargs["thinking_config"] = types.ThinkingConfig(thinking_budget=0)

        resp = client.models.generate_content(
            model=model_name,
            contents=prompt,
            config=types.GenerateContentConfig(**cfg_kwargs),
        )
        usage = getattr(resp, "usage_metadata", None)
        if usage is not None:
            billing_service.log_llm_usage(
                feature="coach",
                model=model_name,
                prompt_tokens=int(getattr(usage, "prompt_token_count", 0) or 0),
                response_tokens=int(
                    getattr(usage, "candidates_token_count", 0)
                    or getattr(usage, "response_token_count", 0)
                    or 0
                ),
                thoughts_tokens=int(getattr(usage, "thoughts_token_count", 0) or 0),
                user_id=deck.user_id or None,
                deck_id=deck.deck_id,
            )
        raw = resp.text or "{}"
        return _CoachSummaryPayload.model_validate_json(raw)

    for model_name in models_to_try:
        try:
            return await asyncio.to_thread(_call, model_name)
        except Exception as exc:
            logger.warning("Section coach summary failed on %s: %s", model_name, exc)

    return _fallback_report(resolved_title, transcript)


_INFLIGHT_SUMMARIES: dict[tuple[str, str, int], asyncio.Task[SectionSessionReport]] = {}
_RECENT_SUMMARIES: dict[tuple[str, str, int], tuple[float, int, SectionSessionReport]] = {}
_DEDUP_WINDOW_SEC = 35.0


async def summarize_and_save_section_once(
    *,
    user_id: str,
    deck: StudyDeck,
    section_index: int,
    section_title: str = "",
    vibe: str = "chill",
    duration_seconds: int = 0,
    transcript: list[TranscriptTurn] | None = None,
    quiz_log: list[QuizAttemptLog] | None = None,
) -> SectionSessionReport:
    """Generate and persist a section Coach Review, deduplicating in-flight/recent calls.

    Allows gemini_live.py to summarize finished chapters quietly in the background
    without risking duplicate Gemini token spend when the client ends the call shortly after.
    """
    sec_idx = max(1, min(section_index, max(1, len(deck.sections))))
    resolved_title = section_title.strip() or (
        deck.sections[sec_idx - 1].title
        if 1 <= sec_idx <= len(deck.sections)
        else f"Section {sec_idx}"
    )
    turns = list(transcript or [])
    attempts = list(quiz_log or [])
    activity_weight = len(turns) + len(attempts) * 2
    key = (user_id, deck.deck_id, sec_idx)

    # 1. Reuse an already-running background task for this exact section
    in_flight = _INFLIGHT_SUMMARIES.get(key)
    if in_flight and not in_flight.done():
        return await in_flight

    # 2. Reuse a fresh summary generated moments ago if no substantial new turns arrived
    recent = _RECENT_SUMMARIES.get(key)
    if recent:
        ts, prev_weight, prev_report = recent
        if (time.monotonic() - ts) < _DEDUP_WINDOW_SEC and activity_weight <= prev_weight + 2:
            return prev_report

    async def _run() -> SectionSessionReport:
        coach = await generate_section_coach_report(
            deck=deck,
            section_index=sec_idx,
            section_title=resolved_title,
            transcript=turns,
            vibe=vibe,
            quiz_log=attempts,
        )
        saved = await asyncio.to_thread(
            section_session_store.save_report,
            user_id=user_id,
            deck_id=deck.deck_id,
            section_index=sec_idx,
            section_title=resolved_title,
            vibe=vibe,
            duration_seconds=max(0, duration_seconds),
            overview=coach.overview,
            what_went_right=coach.what_went_right,
            what_went_wrong=coach.what_went_wrong,
            patterns_noticed=coach.patterns_noticed,
            focus_next=coach.focus_next,
            transcript=turns,
            quiz_log=attempts,
        )
        _RECENT_SUMMARIES[key] = (time.monotonic(), activity_weight, saved)
        return saved

    task = asyncio.create_task(_run())
    _INFLIGHT_SUMMARIES[key] = task
    try:
        return await task
    finally:
        if _INFLIGHT_SUMMARIES.get(key) is task:
            _INFLIGHT_SUMMARIES.pop(key, None)
