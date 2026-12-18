import asyncio
import json
import logging
import re
import time
from fastapi import WebSocket, WebSocketDisconnect
from google import genai
from google.genai import types

from app.auth import DEFAULT_DEV_USER_ID
from app.config import settings
from app.models import AnswerRecord, QuizScoreState, SessionMode, StudyDeck, TranscriptTurn, TutorVibe, UserEntitlement
from app.personas import PERSONAS, build_system_instruction, control_prompt, opening_prompt
from app.services.billing import billing_service
from app.services.quiz_engine import (
    OPTION_LETTERS,
    PASS_THRESHOLD,
    _reshuffle_clone,
    get_or_generate_mcqs,
    parse_option_letter,
    prefetch_section_mcqs,
    quiz_registry,
)
from app.services.session_coach import summarize_and_save_section_once
from app.store import deck_store, profile_store, section_session_store

logger = logging.getLogger("veko.live")

_EXPLICIT_QUIZ_REQUEST_RE = re.compile(
    r"\b(quiz|quizzes|test me|pop quiz|exam me|question me|ask me (?:a |some )?questions?|"
    r"ready for (?:a |the )?(?:quiz|check|test)|let'?s (?:do|start|take) (?:a |the )?(?:quiz|test))\b",
    re.IGNORECASE,
)


def _text_requests_quiz(text: str) -> bool:
    return bool(text and _EXPLICIT_QUIZ_REQUEST_RE.search(text))


MAX_CHAT_TEXT_CHARS = 500

_TYPED_QUIZ_OPTION_RE = re.compile(
    r"^(?:(?:option|choice|letter|answer)\s+)?([abcd])[\.\)\!\?]?$",
    re.IGNORECASE,
)


def _sanitize_chat_text(raw: object, max_chars: int = MAX_CHAT_TEXT_CHARS) -> str:
    """Normalize an in-call chat message: strip control chars, collapse whitespace, enforce cap."""
    if not isinstance(raw, str):
        return ""
    cleaned = "".join(ch if (ch >= " " or ch in "\n\t") else " " for ch in raw)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars].rstrip()
    return cleaned


def _parse_typed_quiz_choice(text: str) -> int | None:
    """Match a standalone typed quiz choice ('A', 'option b', 'c.') without false positives on sentences."""
    if not text:
        return None
    m = _TYPED_QUIZ_OPTION_RE.match(text.strip())
    if not m:
        return None
    return OPTION_LETTERS.index(m.group(1).upper())


LAZY_QUIZ_PREFETCH_DELAY_SEC = 35.0


def _split_modality_tokens(details: object) -> tuple[int, int]:
    """Split Gemini ModalityTokenCount list into (text_tokens, audio_tokens)."""
    if not details:
        return 0, 0
    text_toks = 0
    audio_toks = 0
    for item in details:  # type: ignore[union-attr]
        count = int(getattr(item, "token_count", 0) or 0)
        if count <= 0:
            continue
        mod = getattr(item, "modality", None)
        mod_str = str(getattr(mod, "value", mod) or "").upper()
        if "AUDIO" in mod_str:
            audio_toks += count
        else:
            text_toks += count
    return text_toks, audio_toks


def compute_verdict(answered: int, readiness_pct: int) -> str:
    if answered == 0:
        return "Warming Up"
    if readiness_pct >= 85:
        return "Academic Weapon"
    if readiness_pct >= 70:
        return "Locked In"
    if readiness_pct >= 50:
        return "Getting There"
    if readiness_pct >= 30:
        return "Lowkey Cooked"
    return "Certified Cooked"


RECORD_ANSWER_TOOL = types.Tool(
    function_declarations=[
        types.FunctionDeclaration(
            name="start_quiz_round",
            description=(
                "Start a backend-managed multiple-choice quiz round ONLY after you finish explaining a full "
                "section OR when the student explicitly asks to be quizzed ('quiz me', 'test me'). "
                "NEVER call this during the opening greeting, right after the student interrupts you with a "
                "question/comment, or mid-explanation. The backend selects the round size (2-5 for section "
                "mastery checks, 5-8 for full-deck exam drills, or only missed questions for re-quiz), "
                "validates and shuffles options, and returns the first question_id. "
                "Call show_quiz_question(question_id) right after to display the first card."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "scope": types.Schema(
                        type=types.Type.STRING,
                        description=(
                            "One of: 'section' (end-of-section mastery check or 'quiz me'), "
                            "'deck' (longer exam round for 'quiz me on everything'), or "
                            "'missed' (re-quiz only the questions missed in a failed section round)."
                        ),
                    ),
                },
                required=["scope"],
            ),
        ),
        types.FunctionDeclaration(
            name="show_quiz_question",
            description=(
                "Display a server-owned multiple-choice question card on the student's call screen. "
                "Takes ONLY question_id from start_quiz_round. Never invent options or correct_index."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "question_id": types.Schema(
                        type=types.Type.STRING,
                        description="The question_id returned by start_quiz_round.",
                    ),
                },
                required=["question_id"],
            ),
        ),
        types.FunctionDeclaration(
            name="record_answer",
            description=(
                "Record a student's SPOKEN answer on an active quiz question. NEVER call this when "
                "the student tapped a card option (taps are already graded by the system) and NEVER "
                "call it twice for the same question_id."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "question_id": types.Schema(
                        type=types.Type.STRING,
                        description="The active question_id.",
                    ),
                    "selected_option": types.Schema(
                        type=types.Type.STRING,
                        description="Option letter the student chose by voice: A, B, C, or D (preferred whenever a card is on screen).",
                    ),
                    "correct": types.Schema(
                        type=types.Type.BOOLEAN,
                        description="Only used if no option letter applies (open verbal answer).",
                    ),
                    "confidence": types.Schema(
                        type=types.Type.STRING,
                        description="Student confidence: low, medium, or high.",
                    ),
                    "note": types.Schema(
                        type=types.Type.STRING,
                        description="Short 1-sentence feedback or spoken answer summary.",
                    ),
                },
                required=["question_id"],
            ),
        ),
        types.FunctionDeclaration(
            name="update_study_progress",
            description=(
                "Persist where the student is in this PDF. Call whenever you start a section, "
                "jump to another chapter, or finish/skip a section. Only mark covered/mastered "
                "after the student passes the section quiz round (>= 60%)."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "current_section_index": types.Schema(
                        type=types.Type.INTEGER,
                        description="1-based index of the section you are now actively studying.",
                    ),
                    "mark_section_index": types.Schema(
                        type=types.Type.INTEGER,
                        description="Optional 1-based index of a section to mark with a status (e.g. the one just finished or skipped).",
                    ),
                    "mark_status": types.Schema(
                        type=types.Type.STRING,
                        description="Status for mark_section_index: covered, mastered, skipped, or in_progress.",
                    ),
                },
                required=["current_section_index"],
            ),
        ),
        types.FunctionDeclaration(
            name="save_student_profile",
            description=(
                "Save personal details learned during the warm-up chat (name, department/major, "
                "country, next exam date, exam stress level, whether they already read the PDF, exam timing) so Veko "
                "personalizes the session and remembers them next time."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "name": types.Schema(type=types.Type.STRING, description="Student's first name."),
                    "department": types.Schema(type=types.Type.STRING, description="Major or department."),
                    "country": types.Schema(
                        type=types.Type.STRING,
                        description="Country or curriculum the student studies under, e.g. Nigeria, UK, US.",
                    ),
                    "next_exam_date": types.Schema(
                        type=types.Type.STRING,
                        description="Target exam date or timeframe, e.g. May 14, next Friday, in 2 weeks.",
                    ),
                    "exam_anxiety": types.Schema(
                        type=types.Type.STRING,
                        description="How scared/stressed they feel, e.g. chilling, nervous, terrified.",
                    ),
                    "prior_familiarity": types.Schema(
                        type=types.Type.STRING,
                        description="Have they read this PDF? e.g. cold, skimmed, studied.",
                    ),
                    "exam_timing": types.Schema(
                        type=types.Type.STRING,
                        description="When the exam is, e.g. tomorrow, Friday, next week.",
                    ),
                    "notes": types.Schema(
                        type=types.Type.STRING,
                        description="Any brief personal detail worth remembering.",
                    ),
                },
            ),
        ),
        types.FunctionDeclaration(
            name="lookup_pdf_section",
            description=(
                "Search the full uploaded PDF for exact details on a topic, term, or later page "
                "(especially useful for long PDFs where not every page fits in the initial context)."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "query": types.Schema(
                        type=types.Type.STRING,
                        description="Keywords or topic name to search in the PDF.",
                    ),
                },
                required=["query"],
            ),
        ),
        types.FunctionDeclaration(
            name="show_visual",
            description=(
                "Display a helpful visual on the student's screen while you explain: a Mermaid diagram, "
                "a code snippet, a formula/comparison card, or a specific page from their uploaded PDF."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "kind": types.Schema(
                        type=types.Type.STRING,
                        description="One of: diagram, code, card, pdf_page.",
                    ),
                    "title": types.Schema(
                        type=types.Type.STRING,
                        description="Short title shown at the top of the visual card.",
                    ),
                    "content": types.Schema(
                        type=types.Type.STRING,
                        description=(
                            "For diagram: clean Mermaid syntax (e.g. flowchart LR). "
                            "For code: raw code snippet. For card: short formula, steps, or comparison text. "
                            "For pdf_page: brief caption of what to look at on that page."
                        ),
                    ),
                    "language": types.Schema(
                        type=types.Type.STRING,
                        description="Optional programming language for code blocks, e.g. python, js.",
                    ),
                    "page_number": types.Schema(
                        type=types.Type.INTEGER,
                        description="1-based PDF page number when kind is pdf_page.",
                    ),
                },
                required=["kind", "title"],
            ),
        ),
        types.FunctionDeclaration(
            name="end_study_session",
            description=(
                "Cleanly end the ENTIRE live voice study session when the student clearly asks to end the whole call "
                "(e.g. 'can we end the session, I have to go', 'let's stop for today', 'end the call'). "
                "NEVER call this for ending a single topic, section, or quiz (e.g. 'end this topic' or 'skip this section'). "
                "If ambiguous, confirm out loud first instead of calling this tool. "
                "Never ask out loud if they want feedback — use feedback_mode='ask' unless they explicitly skipped or requested feedback."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "feedback_mode": types.Schema(
                        type=types.Type.STRING,
                        description=(
                            "One of: 'ask' (default — show 1-tap Wrap-Up choice on screen), "
                            "'skip' (ONLY when student explicitly says no feedback / skip feedback), "
                            "or 'include' (when student explicitly asks for feedback/recap right away)."
                        ),
                    ),
                    "reason": types.Schema(
                        type=types.Type.STRING,
                        description="Optional short reason, e.g. student_requested or done_for_now.",
                    ),
                },
                required=["feedback_mode"],
            ),
        ),
    ]
)


async def _safe_send_json(ws: WebSocket, payload: dict) -> None:
    try:
        await ws.send_text(json.dumps(payload))
    except Exception:
        pass


async def _safe_send_bytes(ws: WebSocket, data: bytes) -> None:
    try:
        await ws.send_bytes(data)
    except Exception:
        pass


def _format_match_map(options: list[str]) -> str:
    return "; ".join(f"{OPTION_LETTERS[i]}={opt}" for i, opt in enumerate(options[:4]))


async def run_voice_quiz_session(
    websocket: WebSocket,
    deck: StudyDeck,
    vibe: TutorVibe,
    mode: SessionMode = SessionMode.STUDY,
    live_model: str | None = None,
    voice_name: str | None = None,
    user_id: str = DEFAULT_DEV_USER_ID,
    entitlement: UserEntitlement | None = None,
    preempt_event: asyncio.Event | None = None,
) -> None:
    """Bridge a client WebSocket (16kHz PCM in / 24kHz PCM out + JSON) to Gemini Live API."""
    if not settings.gemini_api_key or settings.gemini_api_key.startswith("your_"):
        await _safe_send_json(
            websocket,
            {
                "type": "error",
                "message": "GEMINI_API_KEY is not set in backend/.env.",
            },
        )
        await websocket.close(code=1011)
        return

    t_session_init = time.monotonic()
    persona = PERSONAS[vibe]
    model_name = live_model or settings.live_model
    voice = voice_name or persona.voice_name

    # Fetch profile, deck progress, and past section memory in parallel (instead of 3 serial DB queries)
    student_profile, deck_progress, past_sessions = await asyncio.gather(
        asyncio.to_thread(profile_store.get, user_id),
        asyncio.to_thread(deck_store.get_progress, deck),
        asyncio.to_thread(section_session_store.list_for_deck, user_id, deck.deck_id),
    )
    active_section_idx = deck_progress.current_section or 1

    # Restore any unfinished quiz round (e.g. after app backgrounding / WS reconnect)
    tracker = quiz_registry.get_or_create(user_id, deck.deck_id)

    system_instruction = build_system_instruction(
        deck, vibe, SessionMode.STUDY, student_profile, deck_progress, past_sessions=past_sessions
    )
    t_db_done = time.monotonic()
    score_state = QuizScoreState(total_questions=len(deck.questions))
    # Hydrate session score from any attempts already recorded before a reconnect
    for sec_attempts in tracker.attempts_by_section.values():
        for a in sec_attempts:
            score_state.history.append(
                AnswerRecord(
                    question_id=a.question_id,
                    correct=a.correct,
                    confidence="medium",
                    note=a.student_answer,
                )
            )
    if score_state.history:
        score_state.answered = len(score_state.history)
        score_state.correct = sum(1 for r in score_state.history if r.correct)
        score_state.readiness_pct = round((score_state.correct / score_state.answered) * 100)
        score_state.verdict = compute_verdict(score_state.answered, score_state.readiness_pct)

    seen_verbal_ids: set[str] = set()

    # Server-side per-section transcript & duration tracking so completed chapters get
    # their Coach Review generated quietly in the background without disturbing the call.
    session_started_at = time.monotonic()
    section_started_at = session_started_at
    section_durations: dict[int, float] = {}
    section_transcripts: dict[int, list[TranscriptTurn]] = {}
    summarized_weights: dict[int, int] = {}
    bg_review_tasks: set[asyncio.Task] = set()
    pending_veko_tx = ""
    client_explicit_end = False
    ai_ending = False
    ai_end_bye_sent = False
    ai_end_bye_audio_seen = False
    ai_end_feedback_mode = "ask"
    ai_end_close_task: list[asyncio.Task | None] = [None]
    skip_feedback_requested = False

    # Server-side metering & quota enforcement (unbypassable from client)
    active_ent = entitlement or await asyncio.to_thread(billing_service.get_entitlement, user_id)
    # Create usage row concurrently while Gemini Live connects so DB write adds 0ms to startup
    usage_id_holder: list[str | None] = [None]

    async def _init_usage_row() -> str:
        uid = await asyncio.to_thread(billing_service.start_usage_session, user_id, deck.deck_id)
        usage_id_holder[0] = uid
        return uid

    usage_init_task = asyncio.create_task(_init_usage_row())
    total_prompt_tokens = 0
    total_response_tokens = 0
    total_thoughts_tokens = 0
    total_prompt_text_tokens = 0
    total_prompt_audio_tokens = 0
    total_response_text_tokens = 0
    total_response_audio_tokens = 0
    lazy_prefetch_task: list[asyncio.Task | None] = [None]

    def _cancel_lazy_prefetch() -> None:
        t = lazy_prefetch_task[0]
        if t and not t.done():
            t.cancel()
        lazy_prefetch_task[0] = None

    def _schedule_lazy_prefetch(sec_idx: int) -> None:
        """Delay MCQ prefetch so skipped chapters or quick drop-offs waste zero LLM calls."""
        _cancel_lazy_prefetch()

        async def _delayed() -> None:
            try:
                await asyncio.sleep(LAZY_QUIZ_PREFETCH_DELAY_SEC)
                if not client_closed.is_set() and active_section_idx == sec_idx:
                    prefetch_section_mcqs(deck, sec_idx)
            except asyncio.CancelledError:
                pass

        lazy_prefetch_task[0] = asyncio.create_task(_delayed())
    quota_ending = False
    quota_bye_sent = False
    quota_bye_audio_seen = False
    quota_end_reason = ""
    quota_returns_at_iso: str | None = None
    quota_close_task: list[asyncio.Task | None] = [None]
    warning_sent = False
    final_end_reason = "disconnect"

    def _append_section_turn(sec_idx: int, role: str, text: str) -> None:
        clean = (text or "").strip()
        if not clean:
            return
        turns = section_transcripts.setdefault(sec_idx, [])
        if turns and turns[-1].role == role:
            prev = turns[-1].text
            merged = clean if (clean.startswith(prev) or len(clean) > len(prev) + 12) else f"{prev} {clean}".strip()
            turns[-1] = TranscriptTurn(role=role, text=merged)
        else:
            turns.append(TranscriptTurn(role=role, text=clean))

    def _flush_veko_tx(sec_idx: int) -> None:
        nonlocal pending_veko_tx
        if pending_veko_tx.strip():
            _append_section_turn(sec_idx, "veko", pending_veko_tx)
            pending_veko_tx = ""

    def _schedule_bg_section_review(sec_idx: int, *, require_session_min: bool = False) -> None:
        if sec_idx < 1:
            return
        total_elapsed = time.monotonic() - session_started_at
        if require_session_min and total_elapsed < 60.0:
            return
        dur = int(round(section_durations.get(sec_idx, 0.0)))
        turns = list(section_transcripts.get(sec_idx, []))
        attempts = list(tracker.attempts_by_section.get(sec_idx, []))
        weight = len(turns) + len(attempts) * 2
        if weight == 0 or weight <= summarized_weights.get(sec_idx, 0):
            return
        # Require meaningful study on this section (preserves tokens on quick jumps)
        has_real_study = (dur >= 45 and len(turns) >= 2) or len(attempts) >= 1
        if not has_real_study:
            return
        summarized_weights[sec_idx] = weight
        sec_title = (
            deck.sections[sec_idx - 1].title
            if 1 <= sec_idx <= len(deck.sections)
            else f"Section {sec_idx}"
        )

        async def _run() -> None:
            try:
                await summarize_and_save_section_once(
                    user_id=user_id,
                    deck=deck,
                    section_index=sec_idx,
                    section_title=sec_title,
                    vibe=vibe.value,
                    duration_seconds=max(60, dur),
                    transcript=turns,
                    quiz_log=attempts,
                )
                logger.info("Background Coach Review saved for deck=%s sec=%d", deck.deck_id, sec_idx)
            except Exception as exc:
                logger.warning("Background Coach Review failed for deck=%s sec=%d: %s", deck.deck_id, sec_idx, exc)

        task = asyncio.create_task(_run())
        bg_review_tasks.add(task)
        task.add_done_callback(bg_review_tasks.discard)

    def _transition_section(new_sec: int, *, mark_completed_sec: int | None = None) -> None:
        nonlocal active_section_idx, section_started_at, section_veko_teaching_chars, section_veko_teaching_turns
        now = time.monotonic()
        if new_sec != active_section_idx:
            prev_sec = active_section_idx
            _flush_veko_tx(prev_sec)
            section_durations[prev_sec] = section_durations.get(prev_sec, 0.0) + max(0.0, now - section_started_at)
            active_section_idx = new_sec
            section_started_at = now
            section_veko_teaching_chars = 0
            section_veko_teaching_turns = 0
            _schedule_lazy_prefetch(new_sec)
            _schedule_bg_section_review(prev_sec)
        if mark_completed_sec and mark_completed_sec != active_section_idx:
            _schedule_bg_section_review(mark_completed_sec)
        elif mark_completed_sec and mark_completed_sec == active_section_idx:
            _flush_veko_tx(mark_completed_sec)
            section_durations[mark_completed_sec] = section_durations.get(mark_completed_sec, 0.0) + max(
                0.0, now - section_started_at
            )
            section_started_at = now
            _schedule_bg_section_review(mark_completed_sec)

    client = genai.Client(
        api_key=settings.gemini_api_key,
        http_options={"api_version": "v1beta"},
    )

    def _build_live_config(handle: str | None = None) -> types.LiveConnectConfig:
        kwargs: dict = dict(
            response_modalities=[types.Modality.AUDIO],
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(
                        voice_name=voice,
                    )
                )
            ),
            system_instruction=types.Content(
                parts=[types.Part.from_text(text=system_instruction)]
            ),
            input_audio_transcription=types.AudioTranscriptionConfig(),
            output_audio_transcription=types.AudioTranscriptionConfig(),
            tools=[RECORD_ANSWER_TOOL],
            context_window_compression=types.ContextWindowCompressionConfig(
                trigger_tokens=16_000,
                sliding_window=types.SlidingWindow(target_tokens=8_000),
            ),
            session_resumption=types.SessionResumptionConfig(handle=handle),
            realtime_input_config=types.RealtimeInputConfig(
                automatic_activity_detection=types.AutomaticActivityDetection(
                    start_of_speech_sensitivity=types.StartSensitivity.START_SENSITIVITY_LOW,
                    end_of_speech_sensitivity=types.EndSensitivity.END_SENSITIVITY_LOW,
                    prefix_padding_ms=200,
                    silence_duration_ms=1050,
                )
            ),
        )
        # Keep hidden reasoning minimal/off on Live voice to cut latency and $12/1M thought burn
        low_model = (model_name or "").lower()
        if low_model.startswith("gemini-4") or low_model.startswith("gemini-3"):
            kwargs["thinking_config"] = types.ThinkingConfig(
                thinking_level=types.ThinkingLevel.MINIMAL
            )
        elif low_model.startswith("gemini-2.5"):
            kwargs["thinking_config"] = types.ThinkingConfig(thinking_budget=0)
        return types.LiveConnectConfig(**kwargs)

    client_closed = asyncio.Event()
    active_session: list = [None]
    tool_in_flight = False
    is_veko_speaking = False
    resumption_handle: str | None = None
    verdict_sent_at = 0.0
    reaction_seen = False

    # Double-greeting prevention: hold mic closed until opening turn_complete + 1.0s (16s safety cap)
    greeting_done = False
    greeting_started_at = 0.0
    mic_ready_at = 0.0

    # Premature / post-interruption pop-quiz guards + hold-to-talk / interrupt state
    last_interrupted_at = 0.0
    interrupted_since_last_complete = False
    last_user_quiz_request_at = 0.0
    section_veko_teaching_chars = 0
    section_veko_teaching_turns = 0
    veko_spoke_this_turn = False
    ptt_active = False
    suppress_veko_turn = False

    def _check_model_quiz_allowed(scope: str) -> dict | None:
        """Return a block response dict if Gemini tried to fire a premature pop quiz, else None."""
        norm = scope if scope in ("section", "deck", "missed") else "section"
        if norm == "missed":
            return None
        now = time.monotonic()
        user_explicitly_asked = (
            last_user_quiz_request_at > 0 and (now - last_user_quiz_request_at) <= 35.0
        )
        if user_explicitly_asked:
            return None
        if not greeting_done:
            return {
                "status": "blocked_greeting",
                "instruction": (
                    "You are still in the opening greeting. Introduce yourself as Veko and greet the "
                    "student naturally first — do NOT start a quiz yet."
                ),
            }
        if interrupted_since_last_complete or (
            last_interrupted_at > 0 and (now - last_interrupted_at) < 15.0
        ):
            return {
                "status": "blocked_interrupted",
                "instruction": (
                    "The student just interrupted you with a question or comment and did NOT ask for a quiz. "
                    "Do NOT launch a pop quiz right now. Respond directly and naturally to what they just said, "
                    "then continue teaching the section."
                ),
            }
        if norm == "section" and section_veko_teaching_chars < 220 and section_veko_teaching_turns < 1:
            return {
                "status": "blocked_too_early",
                "instruction": (
                    "Too early for a quiz — you haven't finished explaining this section yet and the student "
                    "didn't ask to be quizzed. Respond naturally and finish teaching the section first."
                ),
            }
        return None

    idle_task: list[asyncio.Task | None] = [None]
    idle_stage = 0  # 0 = active, 1 = check-in sent, 2 = end-call warning sent, 3 = goodbye sent
    quiz_advance_task: list[asyncio.Task | None] = [None]
    mic_pause_until = 0.0
    last_user_speech_at = 0.0

    def cancel_idle_timer() -> None:
        t = idle_task[0]
        if t and not t.done():
            t.cancel()
        idle_task[0] = None

    def cancel_quiz_advance_watchdog() -> None:
        t = quiz_advance_task[0]
        if t and not t.done() and t is not asyncio.current_task():
            t.cancel()
        quiz_advance_task[0] = None

    def reset_idle() -> None:
        nonlocal idle_stage
        cancel_idle_timer()
        if idle_stage < 3:
            idle_stage = 0

    def _apply_score(question_id: str, correct: bool, confidence: str = "medium", note: str = "") -> AnswerRecord:
        record = AnswerRecord(
            question_id=question_id,
            correct=correct,
            confidence=confidence,
            note=note,
        )
        score_state.history.append(record)
        score_state.answered = len(score_state.history)
        score_state.correct = sum(1 for r in score_state.history if r.correct)
        score_state.readiness_pct = (
            round((score_state.correct / score_state.answered) * 100)
            if score_state.answered > 0
            else 0
        )
        score_state.verdict = compute_verdict(score_state.answered, score_state.readiness_pct)
        return record

    async def _finish_idle_close(delay_sec: float) -> None:
        try:
            await asyncio.sleep(delay_sec)
            if client_closed.is_set():
                return
            quiz_registry.clear(user_id, deck.deck_id)
            await _safe_send_json(websocket, {"type": "session_ended", "reason": "idle"})
            client_closed.set()
            sess = active_session[0]
            if sess is not None:
                try:
                    await sess.close()
                except Exception:
                    pass
        except asyncio.CancelledError:
            pass

    async def _idle_timeout(delay_sec: float) -> None:
        nonlocal idle_stage
        try:
            await asyncio.sleep(delay_sec)
            if (
                client_closed.is_set()
                or tool_in_flight
                or is_veko_speaking
                or ptt_active
                or quota_ending
                or ai_ending
                or active_session[0] is None
            ):
                return
            has_card = bool(tracker.active_round and tracker.active_round.is_unanswered_on_screen)
            if idle_stage == 0:
                idle_stage = 1
                nudge = control_prompt("nudge", SessionMode.STUDY, vibe, has_active_quiz=has_card)
                if nudge:
                    await send_text_turn(nudge)
            elif idle_stage == 1:
                idle_stage = 2
                warning = control_prompt("idle_warning", SessionMode.STUDY, vibe, has_active_quiz=has_card)
                if warning:
                    await send_text_turn(warning)
            elif idle_stage == 2:
                idle_stage = 3
                goodbye = control_prompt("idle_goodbye", SessionMode.STUDY, vibe)
                if goodbye:
                    await send_text_turn(goodbye)
                idle_task[0] = asyncio.create_task(_finish_idle_close(12.0))
        except asyncio.CancelledError:
            pass
        except Exception:
            pass

    async def send_text_turn(text: str) -> None:
        sess = active_session[0]
        if sess is not None:
            await sess.send_client_content(
                turns=types.Content(role="user", parts=[types.Part.from_text(text=text)]),
                turn_complete=True,
            )

    async def _advance_pending_quiz_round(*, reason: str = "turn_complete") -> bool:
        """Idempotently advance a graded quiz card once Veko finishes (or recovers from an interrupt)."""
        nonlocal reaction_seen
        cancel_quiz_advance_watchdog()
        rnd = tracker.active_round
        if rnd is None or not rnd.pending_advance:
            return False
        reaction_seen = False
        action, next_q = rnd.advance_on_turn_complete()
        if reason != "turn_complete":
            logger.info(
                "Recovered pending quiz advance via %s (round=%s action=%s)",
                reason,
                rnd.round_id,
                action,
            )
        if action == "next" and next_q is not None:
            payload = rnd.card_payload(next_q)
            if payload:
                await _safe_send_json(websocket, payload)
            await send_text_turn(
                f"(Question {rnd.current_index + 1} of {rnd.total} is now on the student's screen: "
                f'"{next_q.question}". '
                f"[Options on card: {_format_match_map(next_q.options)}] "
                "By default, ask ONLY this question naturally in character and point them to the card "
                "(do NOT auto-read A, B, C, or D — only read the options aloud if the student asks), then stop talking and wait.)"
            )
            return True
        if action == "finished":
            scope = rnd.scope
            sec_idx = rnd.section_index or active_section_idx
            passed, correct, total, missed = tracker.finalize_active_round()
            pct = round((correct / total) * 100) if total else 0
            await _safe_send_json(
                websocket,
                {
                    "type": "quiz_round_complete",
                    "scope": scope,
                    "section_index": sec_idx,
                    "correct": correct,
                    "total": total,
                    "pct": pct,
                    "passed": passed,
                },
            )
            if scope in ("section", "missed") and passed:
                mark_status = "mastered" if pct >= 85 else "covered"
                next_sec = (
                    sec_idx + 1
                    if deck.sections and sec_idx < len(deck.sections)
                    else sec_idx
                )
                await send_text_turn(
                    f"(Quiz round COMPLETE — PASSED with {correct}/{total} ({pct}% >= 60%). "
                    f"React briefly in character, call update_study_progress with "
                    f"mark_section_index={sec_idx}, mark_status='{mark_status}', "
                    f"current_section_index={next_sec}, and ask if they're ready to move on.)"
                )
            elif scope in ("section", "missed"):
                missed_notes = "; ".join(
                    f"{m.question} -> {m.correct_text}" for m in missed
                )
                await send_text_turn(
                    f"(Quiz round COMPLETE — NOT PASSED ({correct}/{total}, {pct}% < 60%). "
                    "Do NOT call update_study_progress. React briefly in character, "
                    f"re-explain these missed points from a totally fresh angle ({missed_notes}), "
                    "and once they follow, call start_quiz_round(scope='missed') to re-quiz ONLY the missed questions.)"
                )
            else:
                missed_notes = "; ".join(m.question for m in missed[:3]) or "none"
                await send_text_turn(
                    f"(Full-deck exam quiz COMPLETE: {correct}/{total} ({pct}%). "
                    f"Give a punchy in-character verdict, call out weak spots ({missed_notes}), "
                    "and ask which section they want to tighten up next.)"
                )
            return True
        return False

    def _schedule_quiz_advance_watchdog(
        round_id: str,
        question_id: str,
        *,
        delay_sec: float = 4.5,
        reason: str = "watchdog",
    ) -> None:
        """Safety net: if Gemini drops turn_complete after an interrupt/tap, advance once both sides are quiet."""
        cancel_quiz_advance_watchdog()

        async def _watch() -> None:
            try:
                await asyncio.sleep(delay_sec)
                for _ in range(8):
                    if client_closed.is_set() or quota_ending or ai_ending or active_session[0] is None:
                        return
                    rnd = tracker.active_round
                    cur = rnd.current_question if rnd else None
                    if (
                        rnd is None
                        or rnd.round_id != round_id
                        or not rnd.pending_advance
                        or cur is None
                        or cur.question_id != question_id
                    ):
                        return
                    # Never interrupt Veko while explaining or the student while asking a follow-up
                    if (
                        is_veko_speaking
                        or tool_in_flight
                        or ptt_active
                        or (last_user_speech_at > 0 and (time.monotonic() - last_user_speech_at) < 2.5)
                    ):
                        await asyncio.sleep(2.0)
                        continue
                    await _advance_pending_quiz_round(reason=reason)
                    return
            except asyncio.CancelledError:
                pass
            except Exception as exc:
                logger.warning("Quiz advance watchdog error: %s", exc)

        quiz_advance_task[0] = asyncio.create_task(_watch())

    def _get_section_taught_transcript(sec_idx: int) -> str:
        """Collect everything Veko has actually spoken/taught so far in this section."""
        veko_parts = [
            t.text.strip()
            for t in section_transcripts.get(sec_idx, [])
            if t.role == "veko" and t.text.strip()
        ]
        if sec_idx == active_section_idx and pending_veko_tx.strip():
            veko_parts.append(pending_veko_tx.strip())
        return "\n".join(veko_parts)

    async def _start_round_for_scope(scope: str) -> tuple[dict, bool]:
        """Build a validated backend round for 'section', 'deck', or 'missed'."""
        norm_scope = scope if scope in ("section", "deck", "missed") else "section"
        if norm_scope == "missed":
            failed = tracker.last_failed_round
            if failed and failed.missed_questions:
                items = _reshuffle_clone(failed.missed_questions, active_section_idx, "missed")
                rnd = tracker.start_round(scope="missed", section_index=active_section_idx, questions=items)
                first = rnd.current_question
                return (
                    {
                        "status": "round_ready",
                        "round_id": rnd.round_id,
                        "scope": "missed",
                        "total_in_round": rnd.total,
                        "question_ids": [q.question_id for q in rnd.questions],
                        "first_question_id": first.question_id if first else "",
                        "first_question": first.question if first else "",
                        "next_step": "Immediately call show_quiz_question with first_question_id.",
                    },
                    True,
                )
            norm_scope = "section"

        taught_tx = _get_section_taught_transcript(active_section_idx) if norm_scope == "section" else ""
        items = await get_or_generate_mcqs(
            deck,
            active_section_idx,
            scope=norm_scope,
            taught_transcript=taught_tx,
            avoid_questions=tracker.asked_questions,
        )
        if not items:
            return ({"status": "error", "message": "Could not build quiz questions for this section."}, False)
        rnd = tracker.start_round(
            scope=norm_scope,
            section_index=active_section_idx if norm_scope == "section" else 0,
            questions=items,
        )
        first = rnd.current_question
        return (
            {
                "status": "round_ready",
                "round_id": rnd.round_id,
                "scope": norm_scope,
                "total_in_round": rnd.total,
                "question_ids": [q.question_id for q in rnd.questions],
                "first_question_id": first.question_id if first else "",
                "first_question": first.question if first else "",
                "next_step": "Immediately call show_quiz_question with first_question_id.",
            },
            True,
        )

    async def client_to_gemini() -> None:
        nonlocal active_section_idx, verdict_sent_at, reaction_seen, client_explicit_end, skip_feedback_requested
        nonlocal last_user_quiz_request_at, greeting_done, mic_ready_at, last_interrupted_at
        nonlocal interrupted_since_last_complete, is_veko_speaking, ptt_active, suppress_veko_turn
        nonlocal mic_pause_until, last_user_speech_at
        try:
            while not client_closed.is_set():
                message = await websocket.receive()
                msg_type = message.get("type")

                if msg_type == "websocket.disconnect":
                    client_closed.set()
                    break

                sess = active_session[0]
                audio_bytes = message.get("bytes")
                if audio_bytes:
                    now = time.monotonic()
                    mic_unlocked = (greeting_done and now >= mic_ready_at) or (
                        greeting_started_at > 0 and now >= greeting_started_at + 16.0
                    )
                    tap_shield_clear = ptt_active or now >= mic_pause_until
                    if (
                        sess is not None
                        and not tool_in_flight
                        and mic_unlocked
                        and tap_shield_clear
                        and idle_stage < 3
                        and not quota_ending
                        and not ai_ending
                    ):
                        await sess.send_realtime_input(
                            audio=types.Blob(
                                data=audio_bytes,
                                mime_type="audio/pcm;rate=16000",
                            )
                        )
                    continue

                text_payload = message.get("text")
                if not text_payload or sess is None:
                    continue

                try:
                    event = json.loads(text_payload)
                except json.JSONDecodeError:
                    event = {"type": "text", "text": text_payload}

                event_type = event.get("type", "")

                if event_type == "start":
                    continue

                if event_type == "ptt_start":
                    reset_idle()
                    ptt_active = True
                    greeting_done = True
                    mic_ready_at = 0.0
                    mic_pause_until = 0.0
                    last_user_speech_at = time.monotonic()
                    if is_veko_speaking:
                        suppress_veko_turn = True
                    is_veko_speaking = False
                    last_interrupted_at = time.monotonic()
                    interrupted_since_last_complete = True
                    _flush_veko_tx(active_section_idx)
                    continue

                if event_type == "ptt_end":
                    reset_idle()
                    ptt_active = False
                    suppress_veko_turn = False
                    last_user_speech_at = time.monotonic()
                    # Stream 1.15s of digital silence (16kHz Int16 = 32KB/s) so Gemini's
                    # 1050ms automatic VAD cleanly commits end-of-speech right when the finger lifts.
                    if sess is not None and not tool_in_flight and not quota_ending and not ai_ending:
                        try:
                            silence_chunk = bytes(16000)  # 0.5s of 16kHz mono PCM16 silence
                            await sess.send_realtime_input(
                                audio=types.Blob(data=silence_chunk, mime_type="audio/pcm;rate=16000")
                            )
                            await sess.send_realtime_input(
                                audio=types.Blob(data=silence_chunk, mime_type="audio/pcm;rate=16000")
                            )
                            await sess.send_realtime_input(
                                audio=types.Blob(data=bytes(6400), mime_type="audio/pcm;rate=16000")
                            )
                        except Exception:
                            pass
                    continue

                if event_type == "interrupt":
                    reset_idle()
                    ptt_active = False
                    greeting_done = True
                    mic_ready_at = 0.0
                    mic_pause_until = 0.0
                    last_user_speech_at = time.monotonic()
                    if is_veko_speaking:
                        suppress_veko_turn = True
                    is_veko_speaking = False
                    last_interrupted_at = time.monotonic()
                    interrupted_since_last_complete = True
                    _flush_veko_tx(active_section_idx)
                    continue

                if event_type == "quiz_answer":
                    reset_idle()
                    rnd = tracker.active_round
                    if rnd is None:
                        continue
                    q_id = event.get("question_id")
                    sel_idx = parse_option_letter(event.get("selected_index"))
                    graded = rnd.grade(q_id, sel_idx, via="tap")
                    if graded is None:
                        # Already locked/graded — ignore duplicate tap cleanly
                        continue
                    attempt, reveal = graded
                    tracker.record_attempt(active_section_idx, attempt)
                    _append_section_turn(
                        active_section_idx,
                        "user",
                        f"Quiz answer ({'Right' if attempt.correct else 'Wrong'}): {attempt.student_answer}",
                    )
                    record = _apply_score(
                        attempt.question_id,
                        attempt.correct,
                        confidence="high" if attempt.time_taken_ms < 7000 else "medium",
                        note=attempt.student_answer,
                    )
                    await _safe_send_json(websocket, reveal)
                    await _safe_send_json(
                        websocket,
                        {
                            "type": "score_update",
                            "latest": record.model_dump(),
                            "score": score_state.model_dump(),
                        },
                    )
                    if attempt.correct:
                        verdict_prompt = (
                            f"(The student tapped {attempt.student_answer} on Question "
                            f"{reveal['question_number']} of {reveal['total_in_round']}. "
                            "That is CORRECT. Do NOT call record_answer and do NOT ask the next question yet. "
                            "Give a short 1-sentence in-character reaction, then stop talking.)"
                        )
                    else:
                        verdict_prompt = (
                            f"(The student tapped {attempt.student_answer} on Question "
                            f"{reveal['question_number']} of {reveal['total_in_round']}. "
                            f"That is WRONG — the correct answer is {attempt.correct_answer}. "
                            f"Why: {reveal['explanation']} "
                            "Do NOT call record_answer and do NOT ask the next question yet. "
                            "React in character and briefly explain why the right answer is correct in 1-2 short sentences, then stop talking.)"
                        )
                    verdict_sent_at = time.monotonic()
                    reaction_seen = False
                    # Brief 450ms shield so tap sound / realtime PCM stream doesn't collide with verdict_prompt
                    if not ptt_active:
                        mic_pause_until = time.monotonic() + 0.45
                    await send_text_turn(verdict_prompt)
                    _schedule_quiz_advance_watchdog(
                        rnd.round_id,
                        attempt.question_id,
                        delay_sec=4.5,
                        reason="tap_watchdog",
                    )
                    continue

                if event_type in ("quiz_me", "quiz_now"):
                    reset_idle()
                    rnd = tracker.active_round
                    if rnd and not rnd.completed and rnd.is_unanswered_on_screen:
                        payload = rnd.card_payload()
                        if payload:
                            await _safe_send_json(websocket, payload)
                        continue
                    items = await get_or_generate_mcqs(
                        deck,
                        active_section_idx,
                        scope="section",
                        taught_transcript=_get_section_taught_transcript(active_section_idx),
                        avoid_questions=tracker.asked_questions,
                    )
                    if items:
                        rnd = tracker.start_round(
                            scope="section",
                            section_index=active_section_idx,
                            questions=items,
                        )
                        q = rnd.mark_card_shown(items[0].question_id)
                        payload = rnd.card_payload(q)
                        if payload and q:
                            await _safe_send_json(websocket, payload)
                            await send_text_turn(
                                f"(The student tapped Quiz Me. Question 1 of {rnd.total} is now on their screen: "
                                f'"{q.question}". '
                                f"[Options on card: {_format_match_map(q.options)}] "
                                "By default, ask ONLY this question naturally in character and point them to the card "
                                "(do NOT auto-read A, B, C, or D — only read the options aloud if the student asks), then stop talking and wait.)"
                            )
                    else:
                        await send_text_turn(control_prompt("quiz_me", SessionMode.STUDY, vibe) or "")
                    continue

                if event_type == "skip":
                    reset_idle()
                    rnd = tracker.active_round
                    if rnd and not rnd.completed and rnd.is_unanswered_on_screen and rnd.current_question:
                        graded = rnd.grade(
                            rnd.current_question.question_id,
                            None,
                            via="tap",
                            fallback_correct=False,
                            spoken_text="Skipped",
                        )
                        if graded:
                            attempt, reveal = graded
                            tracker.record_attempt(active_section_idx, attempt)
                            record = _apply_score(attempt.question_id, False, confidence="low", note="Skipped")
                            await _safe_send_json(websocket, reveal)
                            await _safe_send_json(
                                websocket,
                                {
                                    "type": "score_update",
                                    "latest": record.model_dump(),
                                    "score": score_state.model_dump(),
                                },
                            )
                            verdict_sent_at = time.monotonic()
                            reaction_seen = False
                            if not ptt_active:
                                mic_pause_until = time.monotonic() + 0.45
                            await send_text_turn(
                                f"(The student skipped Question {reveal['question_number']} of {reveal['total_in_round']}. "
                                f"The correct answer is {attempt.correct_answer}. Why: {reveal['explanation']} "
                                "Do NOT call record_answer and do NOT ask the next question yet. "
                                "Give the right answer in 1 brief sentence in character, then stop talking.)"
                            )
                            _schedule_quiz_advance_watchdog(
                                rnd.round_id,
                                attempt.question_id,
                                delay_sec=4.5,
                                reason="skip_watchdog",
                            )
                            continue
                    await send_text_turn(control_prompt("skip", SessionMode.STUDY, vibe) or "")
                    continue

                if event_type == "jump_section":
                    reset_idle()
                    idx = int(event.get("section_index", 1))
                    # Clear any active section quiz when student explicitly switches chapters
                    if tracker.active_round and tracker.active_round.scope != "deck":
                        cancel_quiz_advance_watchdog()
                        tracker.active_round = None
                        await _safe_send_json(websocket, {"type": "quiz_clear"})
                    _transition_section(idx)
                    updated = await asyncio.to_thread(
                        deck_store.update_progress, deck, current_section_index=idx
                    )
                    await _safe_send_json(
                        websocket,
                        {"type": "deck_progress", "progress": updated.model_dump(mode="json")},
                    )
                    sec = next((s for s in updated.sections if s.index == idx), None)
                    sec_label = f"Part {sec.index} ({sec.title})" if sec else f"Part {idx}"
                    await send_text_turn(
                        f"(The student clicked {sec_label} on the progress bar to jump straight there. "
                        f"Acknowledge the jump briefly and start walking them through {sec_label}.)"
                    )
                elif event_type == "text":
                    if quota_ending or ai_ending:
                        continue
                    user_text = _sanitize_chat_text(event.get("text"))
                    if not user_text:
                        continue
                    client_msg_id = event.get("client_msg_id")
                    reset_idle()
                    greeting_done = True
                    mic_ready_at = 0.0
                    ptt_active = False
                    suppress_veko_turn = False
                    is_veko_speaking = False
                    last_user_speech_at = time.monotonic()
                    # Brief shield so ambient mic audio doesn't collide with send_client_content
                    mic_pause_until = time.monotonic() + 0.6

                    _flush_veko_tx(active_section_idx)
                    echo_payload: dict = {
                        "type": "user_transcript",
                        "text": user_text,
                        "via": "chat",
                    }
                    if isinstance(client_msg_id, str) and client_msg_id:
                        echo_payload["client_msg_id"] = client_msg_id
                    await _safe_send_json(websocket, echo_payload)

                    # If an unanswered quiz card is active and student typed purely A/B/C/D,
                    # route through the deterministic quiz grader so score & reveal stay in sync.
                    rnd = tracker.active_round
                    typed_choice = (
                        _parse_typed_quiz_choice(user_text)
                        if (
                            rnd is not None
                            and not rnd.completed
                            and rnd.is_unanswered_on_screen
                            and rnd.current_question is not None
                        )
                        else None
                    )
                    if typed_choice is not None and rnd is not None and rnd.current_question is not None:
                        graded = rnd.grade(rnd.current_question.question_id, typed_choice, via="tap")
                        if graded is not None:
                            attempt, reveal = graded
                            tracker.record_attempt(active_section_idx, attempt)
                            _append_section_turn(
                                active_section_idx,
                                "user",
                                f"Quiz answer ({'Right' if attempt.correct else 'Wrong'}): {attempt.student_answer}",
                            )
                            record = _apply_score(
                                attempt.question_id,
                                attempt.correct,
                                confidence="high" if attempt.time_taken_ms < 7000 else "medium",
                                note=attempt.student_answer,
                            )
                            await _safe_send_json(websocket, reveal)
                            await _safe_send_json(
                                websocket,
                                {
                                    "type": "score_update",
                                    "latest": record.model_dump(),
                                    "score": score_state.model_dump(),
                                },
                            )
                            if attempt.correct:
                                verdict_prompt = (
                                    f"(The student typed {attempt.student_answer} on Question "
                                    f"{reveal['question_number']} of {reveal['total_in_round']}. "
                                    "That is CORRECT. Do NOT call record_answer and do NOT ask the next question yet. "
                                    "Give a short 1-sentence in-character reaction, then stop talking.)"
                                )
                            else:
                                verdict_prompt = (
                                    f"(The student typed {attempt.student_answer} on Question "
                                    f"{reveal['question_number']} of {reveal['total_in_round']}. "
                                    f"That is WRONG — the correct answer is {attempt.correct_answer}. "
                                    f"Why: {reveal['explanation']} "
                                    "Do NOT call record_answer and do NOT ask the next question yet. "
                                    "React in character and briefly explain why the right answer is correct in 1-2 short sentences, then stop talking.)"
                                )
                            verdict_sent_at = time.monotonic()
                            reaction_seen = False
                            await send_text_turn(verdict_prompt)
                            _schedule_quiz_advance_watchdog(
                                rnd.round_id,
                                attempt.question_id,
                                delay_sec=4.5,
                                reason="chat_quiz_watchdog",
                            )
                            continue

                    _append_section_turn(active_section_idx, "user", user_text)
                    if _text_requests_quiz(user_text):
                        last_user_quiz_request_at = time.monotonic()
                    await send_text_turn(user_text)
                elif control_prompt(event_type, SessionMode.STUDY, vibe):
                    if event_type not in ("nudge", "idle_goodbye"):
                        reset_idle()
                    await send_text_turn(control_prompt(event_type, SessionMode.STUDY, vibe) or "")
                elif event_type == "end":
                    client_explicit_end = True
                    if event.get("skip_feedback"):
                        skip_feedback_requested = True
                    cancel_idle_timer()
                    quiz_registry.clear(user_id, deck.deck_id)
                    client_closed.set()
                    break
        except WebSocketDisconnect:
            client_closed.set()
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.exception("Error in client_to_gemini loop")
            if not client_closed.is_set():
                await _safe_send_json(
                    websocket,
                    {"type": "error", "message": f"Upstream error: {exc}"},
                )
            client_closed.set()

    async def _finish_quota_close(delay_sec: float) -> None:
        nonlocal final_end_reason
        try:
            await asyncio.sleep(delay_sec)
            if client_closed.is_set():
                return
            final_end_reason = quota_end_reason or "trial_exhausted"
            quiz_registry.clear(user_id, deck.deck_id)
            await _safe_send_json(
                websocket,
                {
                    "type": "session_ended",
                    "reason": final_end_reason,
                    "voice_returns_at": quota_returns_at_iso,
                },
            )
            client_closed.set()
            sess = active_session[0]
            if sess is not None:
                try:
                    await sess.close()
                except Exception:
                    pass
        except asyncio.CancelledError:
            pass

    async def _finish_ai_end_close(delay_sec: float) -> None:
        nonlocal final_end_reason
        try:
            await asyncio.sleep(delay_sec)
            if client_closed.is_set():
                return
            final_end_reason = "user_voice"
            quiz_registry.clear(user_id, deck.deck_id)
            await _safe_send_json(
                websocket,
                {
                    "type": "session_ended",
                    "reason": "ai_ended",
                    "feedback_mode": ai_end_feedback_mode,
                },
            )
            client_closed.set()
            sess = active_session[0]
            if sess is not None:
                try:
                    await sess.close()
                except Exception:
                    pass
        except asyncio.CancelledError:
            pass

    async def _quota_ticker() -> None:
        nonlocal quota_ending, quota_bye_sent, quota_bye_audio_seen, quota_end_reason, quota_returns_at_iso, warning_sent
        last_db_flush = time.monotonic()
        try:
            while not client_closed.is_set():
                elapsed_preview = int(round(time.monotonic() - session_started_at))
                rem_preview = active_ent.remaining_seconds - elapsed_preview
                await asyncio.sleep(5.0 if rem_preview <= 45 else 15.0)
                if client_closed.is_set():
                    break
                now_mono = time.monotonic()
                elapsed = int(round(now_mono - session_started_at))
                rem = active_ent.remaining_seconds - elapsed
                if now_mono - last_db_flush >= 14.5 or rem <= 0:
                    last_db_flush = now_mono
                    uid = usage_id_holder[0] or await usage_init_task
                    await asyncio.to_thread(
                        billing_service.update_usage_session,
                        uid,
                        seconds_used=elapsed,
                        prompt_tokens=total_prompt_tokens,
                        response_tokens=total_response_tokens,
                        thoughts_tokens=total_thoughts_tokens,
                        prompt_text_tokens=total_prompt_text_tokens,
                        prompt_audio_tokens=total_prompt_audio_tokens,
                        response_text_tokens=total_response_text_tokens,
                        response_audio_tokens=total_response_audio_tokens,
                    )
                if quota_ending or ai_ending:
                    continue
                if not active_ent.entitled and not warning_sent and 0 < rem <= 60:
                    warning_sent = True
                    await _safe_send_json(
                        websocket,
                        {"type": "usage_warning", "remaining_seconds": max(1, rem)},
                    )
                if rem <= 0:
                    quota_ending = True
                    cancel_idle_timer()
                    # Let Veko finish any sentence already in progress (up to 6s) so we
                    # don't chop mid-word or have Gemini drop the wrap-up prompt.
                    wait_deadline = time.monotonic() + 6.0
                    while is_veko_speaking and not client_closed.is_set() and time.monotonic() < wait_deadline:
                        await asyncio.sleep(0.2)
                    if client_closed.is_set():
                        break
                    fresh_ent = await asyncio.to_thread(billing_service.get_entitlement, user_id)
                    quota_end_reason = fresh_ent.block_reason or (
                        "trial_exhausted" if not active_ent.entitled else "window_cooldown"
                    )
                    quota_returns_at_iso = (
                        fresh_ent.voice_returns_at.isoformat() if fresh_ent.voice_returns_at else None
                    )
                    # Show the Time's Up + Plans card on the student's screen right as Veko speaks
                    await _safe_send_json(
                        websocket,
                        {
                            "type": "quota_wrapping_up",
                            "reason": quota_end_reason,
                            "voice_returns_at": quota_returns_at_iso,
                        },
                    )
                    if quota_end_reason == "trial_exhausted":
                        bye = (
                            "(IMPORTANT: The student's free voice minutes are now up, and the Veko Pro plans "
                            "are showing on their screen right now. Tell them clearly and naturally in character "
                            "that their free time is up, briefly shout out what you just studied together, and "
                            "walk them through unlocking Veko Pro right there on screen — Weekly, Monthly, or "
                            "Yearly — so you can keep going with unlimited study sessions right where you left off. "
                            "Keep it warm, natural, 2 to 3 short sentences, then stop talking.)"
                        )
                    else:
                        bye = (
                            "(IMPORTANT: The student hit their current voice study window limit and the break "
                            "timer is showing on their screen right now. Tell them clearly and warmly in character "
                            "that time is up for this study block, praise the work they just put in, and let them "
                            "know you'll pick right back up as soon as voice opens back up. 2 short sentences, then stop talking.)"
                        )
                    quota_bye_audio_seen = False
                    quota_bye_sent = True
                    await send_text_turn(bye)
                    # Safety cap in case turn_complete never arrives
                    quota_close_task[0] = asyncio.create_task(_finish_quota_close(24.0))
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.warning("Quota ticker error: %s", exc)

    async def _watch_preempt() -> None:
        nonlocal final_end_reason
        if preempt_event is None:
            return
        try:
            await preempt_event.wait()
            if client_closed.is_set():
                return
            logger.info("Voice session superseded by newer connection for user=%s", user_id)
            final_end_reason = "superseded"
            cancel_idle_timer()
            await _safe_send_json(websocket, {"type": "session_ended", "reason": "superseded"})
            client_closed.set()
            sess = active_session[0]
            if sess is not None:
                try:
                    await sess.close()
                except Exception:
                    pass
            try:
                await websocket.close(code=4010)
            except Exception:
                pass
        except asyncio.CancelledError:
            pass

    upstream = asyncio.create_task(client_to_gemini())
    quota_task = asyncio.create_task(_quota_ticker())
    preempt_task = asyncio.create_task(_watch_preempt()) if preempt_event is not None else None
    sent_ready = False
    logged_first_audio = False
    max_reconnects = 3
    attempt_num = 0

    try:
        while not client_closed.is_set() and attempt_num <= max_reconnects:
            try:
                t_gemini_start = time.monotonic()
                async with client.aio.live.connect(
                    model=model_name,
                    config=_build_live_config(resumption_handle),
                ) as live_session:
                    active_session[0] = live_session
                    if not sent_ready:
                        sent_ready = True
                        greeting_started_at = time.monotonic()
                        t_gemini_connected = greeting_started_at
                        mic_ready_at = greeting_started_at + 16.0

                        restored_card = (
                            tracker.active_round.card_payload()
                            if tracker.active_round and not tracker.active_round.completed
                            else None
                        )
                        restored_attempts = {
                            str(sec_k): [a.model_dump() for a in logs]
                            for sec_k, logs in tracker.attempts_by_section.items()
                        }

                        if restored_card and tracker.active_round and tracker.active_round.current_question:
                            rnd = tracker.active_round
                            q = rnd.current_question
                            first_prompt = (
                                f"(The student just reconnected to the call mid-quiz on Question "
                                f"{rnd.current_index + 1} of {rnd.total}: \"{q.question}\". "
                                f"[Options on card: {_format_match_map(q.options)}] "
                                "Welcome them back in ONE short in-character sentence and tell them their quiz card "
                                "is back up on screen whenever they're ready to pick. Don't auto-read A, B, C, or D unless they ask.)"
                            )
                        else:
                            first_prompt = opening_prompt(
                                SessionMode.STUDY,
                                student_profile,
                                deck_progress,
                                vibe=vibe,
                                past_sessions=past_sessions,
                            )

                        await _safe_send_json(
                            websocket,
                            {
                                "type": "ready",
                                "deck_id": deck.deck_id,
                                "title": deck.title,
                                "vibe": vibe.value,
                                "mode": SessionMode.STUDY.value,
                                "voice": voice,
                                "model": model_name,
                                "profile": student_profile.model_dump(),
                                "progress": deck_progress.model_dump(mode="json"),
                                "score": score_state.model_dump(),
                                "active_quiz": restored_card,
                                "quiz_attempts": restored_attempts,
                            },
                        )
                        if not client_closed.is_set():
                            await send_text_turn(first_prompt)
                        # Delay MCQ prefetch so quick drop-offs / skipped sections waste zero LLM calls
                        _schedule_lazy_prefetch(active_section_idx)
                        logger.info(
                            "Voice ready: db=%.2fs gemini_connect=%.2fs total=%.2fs model=%s prompt_chars=%d",
                            t_db_done - t_session_init,
                            t_gemini_connected - t_gemini_start,
                            t_gemini_connected - t_session_init,
                            model_name,
                            len(system_instruction),
                        )
                    elif tracker.active_round and not tracker.active_round.completed:
                        # Gemini Live auto-resumed mid-round: re-sync current card to mobile
                        payload = tracker.active_round.card_payload()
                        if payload:
                            await _safe_send_json(websocket, payload)

                    while not client_closed.is_set():
                        async for response in live_session.receive():
                            if client_closed.is_set():
                                break

                            sru = getattr(response, "session_resumption_update", None)
                            if sru and getattr(sru, "new_handle", None):
                                resumption_handle = sru.new_handle

                            usage = getattr(response, "usage_metadata", None)
                            if usage is not None:
                                total_prompt_tokens += int(getattr(usage, "prompt_token_count", 0) or 0)
                                total_response_tokens += int(getattr(usage, "response_token_count", 0) or 0)
                                total_thoughts_tokens += int(getattr(usage, "thoughts_token_count", 0) or 0)
                                p_txt, p_aud = _split_modality_tokens(
                                    getattr(usage, "prompt_tokens_details", None)
                                )
                                r_txt, r_aud = _split_modality_tokens(
                                    getattr(usage, "response_tokens_details", None)
                                )
                                total_prompt_text_tokens += p_txt
                                total_prompt_audio_tokens += p_aud
                                total_response_text_tokens += r_txt
                                total_response_audio_tokens += r_aud

                            tool_call = getattr(response, "tool_call", None)
                            if tool_call and getattr(tool_call, "function_calls", None):
                                tool_in_flight = True
                                is_veko_speaking = True
                                if idle_stage < 3:
                                    cancel_idle_timer()
                                try:
                                    fn_responses: list[types.FunctionResponse] = []
                                    for fc in tool_call.function_calls:
                                        if fc.name == "start_quiz_round":
                                            args = fc.args or {}
                                            scope = str(args.get("scope", "section")).strip().lower()
                                            existing_rnd = tracker.active_round
                                            if (
                                                existing_rnd is not None
                                                and not existing_rnd.completed
                                                and scope != "deck"
                                                and existing_rnd.current_question is not None
                                            ):
                                                cur_q = existing_rnd.current_question
                                                logger.info(
                                                    "Prevented duplicate start_quiz_round(scope=%s) mid-round %s (Q%d/%d)",
                                                    scope,
                                                    existing_rnd.round_id,
                                                    existing_rnd.current_index + 1,
                                                    existing_rnd.total,
                                                )
                                                fn_responses.append(
                                                    types.FunctionResponse(
                                                        id=fc.id,
                                                        name=fc.name,
                                                        response={
                                                            "status": "round_already_active",
                                                            "round_id": existing_rnd.round_id,
                                                            "question_id": cur_q.question_id,
                                                            "question_number": existing_rnd.current_index + 1,
                                                            "total_in_round": existing_rnd.total,
                                                            "question": cur_q.question,
                                                            "options": {
                                                                OPTION_LETTERS[i]: opt
                                                                for i, opt in enumerate(cur_q.options[:4])
                                                            },
                                                            "instruction": (
                                                                "A quiz round is ALREADY active — do NOT restart it. "
                                                                "Continue with this current question on screen (and read options A-D aloud if the student asked)."
                                                            ),
                                                        },
                                                    )
                                                )
                                                continue
                                            blocked = _check_model_quiz_allowed(scope)
                                            if blocked is not None:
                                                logger.info(
                                                    "Blocked premature start_quiz_round(scope=%s): %s",
                                                    scope,
                                                    blocked["status"],
                                                )
                                                fn_responses.append(
                                                    types.FunctionResponse(
                                                        id=fc.id,
                                                        name=fc.name,
                                                        response=blocked,
                                                    )
                                                )
                                            else:
                                                result, _ = await _start_round_for_scope(scope)
                                                fn_responses.append(
                                                    types.FunctionResponse(
                                                        id=fc.id,
                                                        name=fc.name,
                                                        response=result,
                                                    )
                                                )
                                        elif fc.name == "show_quiz_question":
                                            args = fc.args or {}
                                            req_qid = str(args.get("question_id", "")).strip()
                                            rnd = tracker.active_round
                                            if rnd is None or rnd.completed:
                                                blocked = _check_model_quiz_allowed("section")
                                                if blocked is not None:
                                                    logger.info(
                                                        "Blocked premature show_quiz_question: %s",
                                                        blocked["status"],
                                                    )
                                                    fn_responses.append(
                                                        types.FunctionResponse(
                                                            id=fc.id,
                                                            name=fc.name,
                                                            response=blocked,
                                                        )
                                                    )
                                                    continue
                                                # Auto-start a section round if allowed and model jumped straight here
                                                await _start_round_for_scope("section")
                                                rnd = tracker.active_round
                                            if rnd is None:
                                                fn_responses.append(
                                                    types.FunctionResponse(
                                                        id=fc.id,
                                                        name=fc.name,
                                                        response={"status": "error", "message": "No quiz questions available."},
                                                    )
                                                )
                                            elif rnd.pending_advance:
                                                # Gate: never push next card until previous reaction hits turn_complete
                                                fn_responses.append(
                                                    types.FunctionResponse(
                                                        id=fc.id,
                                                        name=fc.name,
                                                        response={
                                                            "status": "waiting_for_turn_complete",
                                                            "instruction": (
                                                                "Finish reacting to the previous answer and stop talking. "
                                                                "The next card will be pushed automatically."
                                                            ),
                                                        },
                                                    )
                                                )
                                            else:
                                                q = rnd.mark_card_shown(req_qid or None)
                                                payload = rnd.card_payload(q)
                                                if q and payload:
                                                    await _safe_send_json(websocket, payload)
                                                    fn_responses.append(
                                                        types.FunctionResponse(
                                                            id=fc.id,
                                                            name=fc.name,
                                                            response={
                                                                "status": "displayed",
                                                                "question_id": q.question_id,
                                                                "question_number": rnd.current_index + 1,
                                                                "total_in_round": rnd.total,
                                                                "question": q.question,
                                                                "options": {
                                                                    OPTION_LETTERS[i]: opt
                                                                    for i, opt in enumerate(q.options[:4])
                                                                },
                                                                "speech_rule": (
                                                                    "By default, ask ONLY the question naturally and point the student to the card "
                                                                    "(do NOT auto-read options A, B, C, or D). HOWEVER, if the student asks you to "
                                                                    "read the options or choices aloud, gladly read A, B, C, and D clearly with short pauses."
                                                                ),
                                                            },
                                                        )
                                                    )
                                                else:
                                                    fn_responses.append(
                                                        types.FunctionResponse(
                                                            id=fc.id,
                                                            name=fc.name,
                                                            response={"status": "error", "message": "Question not found in round."},
                                                        )
                                                    )
                                        elif fc.name == "record_answer":
                                            args = fc.args or {}
                                            req_qid = str(args.get("question_id", "")).strip()
                                            rnd = tracker.active_round
                                            if rnd is not None and not rnd.completed:
                                                sel_idx = parse_option_letter(args.get("selected_option"))
                                                graded = rnd.grade(
                                                    req_qid or None,
                                                    sel_idx,
                                                    via="voice",
                                                    fallback_correct=args.get("correct"),
                                                    spoken_text=str(args.get("note", "")),
                                                )
                                                if graded is None:
                                                    # Already graded (tap or duplicate call) — ignore!
                                                    fn_responses.append(
                                                        types.FunctionResponse(
                                                            id=fc.id,
                                                            name=fc.name,
                                                            response={
                                                                "status": "already_recorded",
                                                                "note": "This question was already graded. Do not re-grade.",
                                                            },
                                                        )
                                                    )
                                                else:
                                                    attempt, reveal = graded
                                                    tracker.record_attempt(active_section_idx, attempt)
                                                    record = _apply_score(
                                                        attempt.question_id,
                                                        attempt.correct,
                                                        confidence=str(args.get("confidence", "medium")),
                                                        note=attempt.student_answer,
                                                    )
                                                    await _safe_send_json(websocket, reveal)
                                                    await _safe_send_json(
                                                        websocket,
                                                        {
                                                            "type": "score_update",
                                                            "latest": record.model_dump(),
                                                            "score": score_state.model_dump(),
                                                        },
                                                    )
                                                    verdict_sent_at = time.monotonic()
                                                    reaction_seen = False
                                                    _schedule_quiz_advance_watchdog(
                                                        rnd.round_id,
                                                        attempt.question_id,
                                                        delay_sec=5.0,
                                                        reason="voice_watchdog",
                                                    )
                                                    fn_responses.append(
                                                        types.FunctionResponse(
                                                            id=fc.id,
                                                            name=fc.name,
                                                            response={
                                                                "status": "recorded",
                                                                "correct": attempt.correct,
                                                                "student_answer": attempt.student_answer,
                                                                "correct_answer": attempt.correct_answer,
                                                                "explanation": reveal["explanation"],
                                                                "question_number": reveal["question_number"],
                                                                "total_in_round": reveal["total_in_round"],
                                                                "round_correct": reveal["round_correct"],
                                                                "next_step": (
                                                                    "React briefly in character (explain why if wrong), "
                                                                    "then STOP talking so the next card pushes automatically."
                                                                ),
                                                            },
                                                        )
                                                    )
                                            else:
                                                # Non-card verbal check-in (prevent duplicate calls on same id)
                                                qid = req_qid or f"v_{len(seen_verbal_ids) + 1}"
                                                if qid in seen_verbal_ids:
                                                    fn_responses.append(
                                                        types.FunctionResponse(
                                                            id=fc.id,
                                                            name=fc.name,
                                                            response={"status": "already_recorded"},
                                                        )
                                                    )
                                                else:
                                                    seen_verbal_ids.add(qid)
                                                    record = _apply_score(
                                                        qid,
                                                        bool(args.get("correct", False)),
                                                        confidence=str(args.get("confidence", "medium")),
                                                        note=str(args.get("note", "")),
                                                    )
                                                    await _safe_send_json(
                                                        websocket,
                                                        {
                                                            "type": "score_update",
                                                            "latest": record.model_dump(),
                                                            "score": score_state.model_dump(),
                                                        },
                                                    )
                                                    fn_responses.append(
                                                        types.FunctionResponse(
                                                            id=fc.id,
                                                            name=fc.name,
                                                            response={
                                                                "status": "recorded",
                                                                "answered": score_state.answered,
                                                                "correct": score_state.correct,
                                                                "readiness_pct": score_state.readiness_pct,
                                                            },
                                                        )
                                                    )
                                        elif fc.name == "update_study_progress":
                                            args = fc.args or {}
                                            cur_idx = args.get("current_section_index") or args.get("section_index")
                                            mark_idx = args.get("mark_section_index")
                                            mark_status = str(args.get("mark_status") or "").strip().lower() or None

                                            # Mastery gate enforcement (60% threshold)
                                            gate_blocked = False
                                            if mark_status in ("covered", "mastered"):
                                                target_sec = int(mark_idx) if mark_idx else active_section_idx
                                                rnd = tracker.active_round
                                                active_sec_unfinished = bool(
                                                    rnd
                                                    and not rnd.completed
                                                    and rnd.scope in ("section", "missed")
                                                    and rnd.section_index == target_sec
                                                )
                                                failed_not_retried = (
                                                    target_sec in tracker.failed_sections
                                                    and target_sec not in tracker.passed_sections
                                                )
                                                if active_sec_unfinished or failed_not_retried:
                                                    gate_blocked = True

                                            if gate_blocked:
                                                fn_responses.append(
                                                    types.FunctionResponse(
                                                        id=fc.id,
                                                        name=fc.name,
                                                        response={
                                                            "status": "blocked_by_mastery_gate",
                                                            "reason": (
                                                                f"Section has not passed the {int(PASS_THRESHOLD * 100)}% mastery quiz yet. "
                                                                "Do NOT advance yet — re-explain the missed concepts from a fresh angle, "
                                                                "then call start_quiz_round(scope='missed') to re-quiz the missed questions."
                                                            ),
                                                        },
                                                    )
                                                )
                                            else:
                                                updated = await asyncio.to_thread(
                                                    deck_store.update_progress,
                                                    deck,
                                                    current_section_index=int(cur_idx) if cur_idx else None,
                                                    mark_section_index=int(mark_idx) if mark_idx else None,
                                                    mark_status=mark_status,
                                                )
                                                completed_sec = (
                                                    int(mark_idx)
                                                    if mark_idx and mark_status in ("covered", "mastered")
                                                    else None
                                                )
                                                if updated.current_section:
                                                    _transition_section(
                                                        updated.current_section,
                                                        mark_completed_sec=completed_sec,
                                                    )
                                                elif completed_sec:
                                                    _schedule_bg_section_review(completed_sec)
                                                await _safe_send_json(
                                                    websocket,
                                                    {
                                                        "type": "deck_progress",
                                                        "progress": updated.model_dump(mode="json"),
                                                    },
                                                )
                                                fn_responses.append(
                                                    types.FunctionResponse(
                                                        id=fc.id,
                                                        name=fc.name,
                                                        response={
                                                            "status": "updated",
                                                            "current_section": updated.current_section,
                                                            "completion_pct": updated.completion_pct,
                                                        },
                                                    )
                                                )
                                        elif fc.name == "save_student_profile":
                                            args = fc.args or {}
                                            update_kwargs = {
                                                k: v
                                                for k, v in {
                                                    "name": args.get("name"),
                                                    "department": args.get("department"),
                                                    "country": args.get("country"),
                                                    "next_exam_date": args.get("next_exam_date") or args.get("exam_timing"),
                                                    "exam_anxiety": args.get("exam_anxiety"),
                                                    "prior_familiarity": args.get("prior_familiarity"),
                                                    "exam_timing": args.get("exam_timing"),
                                                    "notes": args.get("notes"),
                                                }.items()
                                                if v and str(v).strip()
                                            }
                                            updated = await asyncio.to_thread(
                                                profile_store.update,
                                                user_id=user_id,
                                                **update_kwargs,
                                            )
                                            await _safe_send_json(
                                                websocket,
                                                {
                                                    "type": "profile_update",
                                                    "profile": updated.model_dump(),
                                                },
                                            )
                                            fn_responses.append(
                                                types.FunctionResponse(
                                                    id=fc.id,
                                                    name=fc.name,
                                                    response={
                                                        "status": "saved",
                                                        "profile": updated.model_dump(),
                                                    },
                                                )
                                            )
                                        elif fc.name == "lookup_pdf_section":
                                            args = fc.args or {}
                                            query = str(args.get("query", ""))
                                            excerpt = await asyncio.to_thread(
                                                deck_store.search_deck_text, deck.deck_id, query
                                            )
                                            fn_responses.append(
                                                types.FunctionResponse(
                                                    id=fc.id,
                                                    name=fc.name,
                                                    response={
                                                        "query": query,
                                                        "excerpt": excerpt,
                                                    },
                                                )
                                            )
                                        elif fc.name == "show_visual":
                                            args = fc.args or {}
                                            kind = str(args.get("kind", "card"))
                                            title = str(args.get("title", "Visual"))
                                            content = str(args.get("content", ""))
                                            language = str(args.get("language", ""))
                                            page_num = args.get("page_number")
                                            page_url = None
                                            if kind == "pdf_page" and page_num:
                                                page_url = f"/api/decks/{deck.deck_id}/pages/{int(page_num)}.png"
                                            await _safe_send_json(
                                                websocket,
                                                {
                                                    "type": "visual",
                                                    "kind": kind,
                                                    "title": title,
                                                    "content": content,
                                                    "language": language,
                                                    "page_number": int(page_num) if page_num else None,
                                                    "page_url": page_url,
                                                },
                                            )
                                            fn_responses.append(
                                                types.FunctionResponse(
                                                    id=fc.id,
                                                    name=fc.name,
                                                    response={"status": "displayed", "kind": kind, "title": title},
                                                )
                                            )
                                        elif fc.name == "end_study_session":
                                            args = fc.args or {}
                                            raw_mode = str(args.get("feedback_mode", "ask")).strip().lower()
                                            norm_mode = raw_mode if raw_mode in ("ask", "skip", "include") else "ask"
                                            ai_ending = True
                                            ai_end_feedback_mode = norm_mode
                                            if norm_mode == "skip":
                                                skip_feedback_requested = True
                                            ai_end_bye_sent = True
                                            ai_end_bye_audio_seen = False
                                            cancel_idle_timer()
                                            cancel_quiz_advance_watchdog()
                                            if tracker.active_round:
                                                tracker.active_round = None
                                                await _safe_send_json(websocket, {"type": "quiz_clear"})
                                            prev_ai_task = ai_end_close_task[0]
                                            if prev_ai_task and not prev_ai_task.done():
                                                prev_ai_task.cancel()
                                            ai_end_close_task[0] = asyncio.create_task(_finish_ai_end_close(12.0))
                                            fn_responses.append(
                                                types.FunctionResponse(
                                                    id=fc.id,
                                                    name=fc.name,
                                                    response={
                                                        "status": "ending_session",
                                                        "feedback_mode": norm_mode,
                                                        "instruction": (
                                                            "Say ONE short, warm in-character goodbye (1 sentence max). "
                                                            "Do NOT ask whether they want feedback. Then stop talking."
                                                        ),
                                                    },
                                                )
                                            )
                                    if fn_responses:
                                        await live_session.send_tool_response(
                                            function_responses=fn_responses
                                        )
                                finally:
                                    tool_in_flight = False

                            server_content = getattr(response, "server_content", None)
                            if not server_content:
                                continue

                            if getattr(server_content, "interrupted", False):
                                is_veko_speaking = False
                                veko_spoke_this_turn = False
                                suppress_veko_turn = False
                                last_interrupted_at = time.monotonic()
                                interrupted_since_last_complete = True
                                _flush_veko_tx(active_section_idx)
                                reset_idle()
                                await _safe_send_json(websocket, {"type": "interrupted"})
                                # Gemini Live often skips turn_complete after an interrupted turn.
                                # Restart the idle check-in timer so a false interrupt never leaves Veko dead silent,
                                # and arm a gentle 2.5s recovery for any graded quiz card waiting to advance.
                                if not quota_ending and not ai_ending and idle_stage < 3:
                                    idle_task[0] = asyncio.create_task(_idle_timeout(18.0))
                                rnd_int = tracker.active_round
                                if (
                                    rnd_int
                                    and rnd_int.pending_advance
                                    and rnd_int.current_question is not None
                                ):
                                    _schedule_quiz_advance_watchdog(
                                        rnd_int.round_id,
                                        rnd_int.current_question.question_id,
                                        delay_sec=2.5,
                                        reason="interrupted_recovery",
                                    )

                            input_tx = getattr(server_content, "input_transcription", None)
                            if input_tx and getattr(input_tx, "text", None):
                                last_user_speech_at = time.monotonic()
                                _flush_veko_tx(active_section_idx)
                                _append_section_turn(active_section_idx, "user", input_tx.text)
                                if _text_requests_quiz(input_tx.text):
                                    last_user_quiz_request_at = time.monotonic()
                                reset_idle()
                                await _safe_send_json(
                                    websocket,
                                    {
                                        "type": "user_transcript",
                                        "text": input_tx.text,
                                    },
                                )

                            output_tx = getattr(server_content, "output_transcription", None)
                            if output_tx and getattr(output_tx, "text", None):
                                if ptt_active or suppress_veko_turn:
                                    pass
                                else:
                                    is_veko_speaking = True
                                    veko_spoke_this_turn = True
                                    if quota_bye_sent:
                                        quota_bye_audio_seen = True
                                    if ai_end_bye_sent:
                                        ai_end_bye_audio_seen = True
                                    pending_veko_tx = f"{pending_veko_tx}{output_tx.text}"
                                    if greeting_done and not (tracker.active_round and not tracker.active_round.completed):
                                        section_veko_teaching_chars += len(output_tx.text)
                                    if (
                                        tracker.active_round
                                        and tracker.active_round.pending_advance
                                        and (time.monotonic() - verdict_sent_at) >= 0.15
                                    ):
                                        reaction_seen = True
                                    if idle_stage < 3:
                                        cancel_idle_timer()
                                    await _safe_send_json(
                                        websocket,
                                        {
                                            "type": "ai_transcript",
                                            "text": output_tx.text,
                                        },
                                    )

                            model_turn = getattr(server_content, "model_turn", None)
                            if model_turn and getattr(model_turn, "parts", None):
                                for part in model_turn.parts:
                                    inline_data = getattr(part, "inline_data", None)
                                    if inline_data and inline_data.data:
                                        if ptt_active or suppress_veko_turn:
                                            continue
                                        is_veko_speaking = True
                                        if quota_bye_sent:
                                            quota_bye_audio_seen = True
                                        if ai_end_bye_sent:
                                            ai_end_bye_audio_seen = True
                                        if (
                                            tracker.active_round
                                            and tracker.active_round.pending_advance
                                            and (time.monotonic() - verdict_sent_at) >= 0.15
                                        ):
                                            reaction_seen = True
                                        if idle_stage < 3:
                                            cancel_idle_timer()
                                        if not logged_first_audio:
                                            logged_first_audio = True
                                            logger.info(
                                                "Voice first audio chunk: ttfa=%.2fs from_ws_start=%.2fs",
                                                time.monotonic() - greeting_started_at,
                                                time.monotonic() - t_session_init,
                                            )
                                        await _safe_send_bytes(websocket, inline_data.data)

                            if getattr(server_content, "turn_complete", False):
                                is_veko_speaking = False
                                suppress_veko_turn = False
                                _flush_veko_tx(active_section_idx)
                                await _safe_send_json(websocket, {"type": "turn_complete"})
                                cancel_idle_timer()

                                # Unlock mic only after the opening greeting finishes + 1.0s AEC buffer drain
                                if not greeting_done:
                                    greeting_done = True
                                    veko_spoke_this_turn = False
                                    if not ptt_active:
                                        interrupted_since_last_complete = False
                                        last_interrupted_at = 0.0
                                    mic_ready_at = time.monotonic() + 1.0
                                    logger.info(
                                        "Opening greeting done in %.2fs; mic opens in 1.0s",
                                        time.monotonic() - greeting_started_at,
                                    )
                                else:
                                    if veko_spoke_this_turn and not (
                                        tracker.active_round and not tracker.active_round.completed
                                    ):
                                        section_veko_teaching_turns += 1
                                    veko_spoke_this_turn = False
                                    if not ptt_active:
                                        interrupted_since_last_complete = False
                                        last_interrupted_at = 0.0

                                if quota_bye_sent and quota_bye_audio_seen:
                                    t = quota_close_task[0]
                                    if t and not t.done():
                                        t.cancel()
                                    quota_close_task[0] = asyncio.create_task(_finish_quota_close(3.0))
                                    continue

                                if ai_end_bye_sent:
                                    t = ai_end_close_task[0]
                                    if t and not t.done():
                                        t.cancel()
                                    ai_end_close_task[0] = asyncio.create_task(
                                        _finish_ai_end_close(2.5 if ai_end_bye_audio_seen else 0.5)
                                    )
                                    continue

                                if idle_stage == 3:
                                    final_end_reason = "idle"
                                    idle_task[0] = asyncio.create_task(_finish_idle_close(3.5))
                                    continue

                                # Advance quiz round strictly after Veko finishes reacting to previous answer
                                rnd = tracker.active_round
                                if (
                                    rnd
                                    and rnd.pending_advance
                                    and (reaction_seen or (time.monotonic() - verdict_sent_at) >= 1.5)
                                ):
                                    if await _advance_pending_quiz_round(reason="turn_complete"):
                                        continue

                                wait_sec = 14.0 if idle_stage == 0 else (14.0 if idle_stage == 1 else 12.0)
                                idle_task[0] = asyncio.create_task(_idle_timeout(wait_sec))
            except asyncio.CancelledError:
                break
            except Exception as exc:
                active_session[0] = None
                tool_in_flight = False
                is_veko_speaking = False
                if client_closed.is_set():
                    break
                attempt_num += 1
                if resumption_handle and attempt_num <= max_reconnects:
                    logger.warning(
                        "Gemini Live dropped (%s); resuming session (%d/%d)...",
                        exc,
                        attempt_num,
                        max_reconnects,
                    )
                    await asyncio.sleep(0.35)
                    continue
                logger.exception("Gemini Live session error")
                await _safe_send_json(
                    websocket,
                    {"type": "error", "message": f"Gemini Live error: {exc}"},
                )
                break
    finally:
        # Flush final section timing & always persist deck progress + quiz attempts
        # (even when Coach Feedback is skipped) without blocking teardown unnecessarily.
        _flush_veko_tx(active_section_idx)
        section_durations[active_section_idx] = section_durations.get(active_section_idx, 0.0) + max(
            0.0, time.monotonic() - section_started_at
        )
        studied_secs = set(section_transcripts.keys()) | set(tracker.attempts_by_section.keys())

        # Always persist current section progress whenever the student actually engaged
        if studied_secs and deck.sections and 1 <= active_section_idx <= len(deck.sections):
            try:
                await asyncio.to_thread(
                    deck_store.update_progress,
                    deck,
                    current_section_index=active_section_idx,
                )
            except Exception as exc:
                logger.warning("Final deck progress save failed for deck=%s: %s", deck.deck_id, exc)

        # Always persist quiz results & raw activity for any studied section that won't get a Coach Review
        for sec_k in sorted(studied_secs):
            sec_attempts = list(tracker.attempts_by_section.get(sec_k, []))
            sec_turns = list(section_transcripts.get(sec_k, []))
            sec_dur = int(round(section_durations.get(sec_k, 0.0)))
            sec_title = (
                deck.sections[sec_k - 1].title
                if 1 <= sec_k <= len(deck.sections)
                else f"Section {sec_k}"
            )
            client_owns_active = sec_k == active_section_idx and (client_explicit_end or ai_ending)
            if skip_feedback_requested or client_owns_active:
                if sec_attempts:
                    try:
                        await asyncio.to_thread(
                            section_session_store.save_session_activity,
                            user_id=user_id,
                            deck_id=deck.deck_id,
                            section_index=sec_k,
                            section_title=sec_title,
                            vibe=vibe.value,
                            duration_seconds=sec_dur,
                            transcript=sec_turns,
                            quiz_log=sec_attempts,
                        )
                    except Exception as exc:
                        logger.warning(
                            "Final quiz/activity save failed for deck=%s sec=%d: %s",
                            deck.deck_id,
                            sec_k,
                            exc,
                        )
                continue
            _schedule_bg_section_review(sec_k, require_session_min=True)

        cancel_idle_timer()
        cancel_quiz_advance_watchdog()
        _cancel_lazy_prefetch()
        qt = quota_close_task[0]
        if qt and not qt.done():
            qt.cancel()
        at = ai_end_close_task[0]
        if at and not at.done():
            at.cancel()
        quota_task.cancel()
        if preempt_task is not None and not preempt_task.done():
            preempt_task.cancel()
        await asyncio.gather(
            quota_task,
            *([preempt_task] if preempt_task is not None else []),
            return_exceptions=True,
        )

        total_elapsed_sec = int(round(time.monotonic() - session_started_at))
        if final_end_reason == "disconnect":
            if ai_ending:
                final_end_reason = "user_voice"
            elif client_explicit_end:
                final_end_reason = "user"
        try:
            uid = usage_id_holder[0] or await usage_init_task
            await asyncio.to_thread(
                billing_service.update_usage_session,
                uid,
                seconds_used=total_elapsed_sec,
                prompt_tokens=total_prompt_tokens,
                response_tokens=total_response_tokens,
                thoughts_tokens=total_thoughts_tokens,
                prompt_text_tokens=total_prompt_text_tokens,
                prompt_audio_tokens=total_prompt_audio_tokens,
                response_text_tokens=total_response_text_tokens,
                response_audio_tokens=total_response_audio_tokens,
                ended=True,
                end_reason=final_end_reason,
            )
        except Exception:
            pass

        client_closed.set()
        active_session[0] = None
        upstream.cancel()
        await asyncio.gather(upstream, return_exceptions=True)
        try:
            await websocket.close()
        except Exception:
            pass
