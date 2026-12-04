import asyncio
import json
import logging
import time
from fastapi import WebSocket, WebSocketDisconnect
from google import genai
from google.genai import types

from app.auth import DEFAULT_DEV_USER_ID
from app.config import settings
from app.models import AnswerRecord, QuizScoreState, SessionMode, StudyDeck, TutorVibe
from app.personas import PERSONAS, build_system_instruction, control_prompt, opening_prompt
from app.store import deck_store, profile_store, section_session_store

logger = logging.getLogger("veko.live")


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
            name="record_answer",
            description=(
                "Record the student's result on a quiz or check-in question so Veko can track their live "
                "exam readiness score. Call this right after evaluating an answer or when skipping."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "question_id": types.Schema(
                        type=types.Type.STRING,
                        description="The question ID from the Study Deck, e.g. q1, q2.",
                    ),
                    "correct": types.Schema(
                        type=types.Type.BOOLEAN,
                        description="True if the student got the core concept right, False otherwise.",
                    ),
                    "confidence": types.Schema(
                        type=types.Type.STRING,
                        description="Student confidence: low, medium, or high.",
                    ),
                    "note": types.Schema(
                        type=types.Type.STRING,
                        description="Short 1-sentence feedback or roast note for the score card.",
                    ),
                },
                required=["question_id", "correct"],
            ),
        ),
        types.FunctionDeclaration(
            name="update_study_progress",
            description=(
                "Persist where the student is in this PDF. Call whenever you start a section, "
                "jump to another chapter, or finish/skip a section."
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
                "exam stress level, whether they already read the PDF, exam timing) so Veko "
                "personalizes the session and remembers them next time."
            ),
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "name": types.Schema(type=types.Type.STRING, description="Student's first name."),
                    "department": types.Schema(type=types.Type.STRING, description="Major or department."),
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


async def run_voice_quiz_session(
    websocket: WebSocket,
    deck: StudyDeck,
    vibe: TutorVibe,
    mode: SessionMode = SessionMode.STUDY,
    live_model: str | None = None,
    voice_name: str | None = None,
    user_id: str = DEFAULT_DEV_USER_ID,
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

    persona = PERSONAS[vibe]
    model_name = live_model or settings.live_model
    voice = voice_name or persona.voice_name
    student_profile = profile_store.get(user_id)
    deck_progress = deck_store.get_progress(deck)
    past_sessions = section_session_store.list_for_deck(user_id, deck.deck_id)
    system_instruction = build_system_instruction(
        deck, vibe, mode, student_profile, deck_progress, past_sessions=past_sessions
    )
    score_state = QuizScoreState(total_questions=len(deck.questions))

    client = genai.Client(
        api_key=settings.gemini_api_key,
        http_options={"api_version": "v1beta"},
    )

    def _build_live_config(handle: str | None = None) -> types.LiveConnectConfig:
        return types.LiveConnectConfig(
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
                sliding_window=types.SlidingWindow(),
            ),
            session_resumption=types.SessionResumptionConfig(handle=handle),
            # Balanced start sensitivity (hears speech & barge-in cleanly) + patient ~1.05s end wait
            realtime_input_config=types.RealtimeInputConfig(
                automatic_activity_detection=types.AutomaticActivityDetection(
                    end_of_speech_sensitivity=types.EndSensitivity.END_SENSITIVITY_LOW,
                    silence_duration_ms=1050,
                )
            ),
        )

    client_closed = asyncio.Event()
    active_session: list = [None]
    tool_in_flight = False
    resumption_handle: str | None = None
    mic_ready_at = 0.0
    idle_task: list[asyncio.Task | None] = [None]
    idle_stage = 0  # 0 = active, 1 = nudged, 2 = goodbye sent

    def cancel_idle_timer() -> None:
        t = idle_task[0]
        if t and not t.done():
            t.cancel()
        idle_task[0] = None

    def reset_idle() -> None:
        nonlocal idle_stage
        cancel_idle_timer()
        if idle_stage < 2:
            idle_stage = 0

    async def _finish_idle_close(delay_sec: float) -> None:
        try:
            await asyncio.sleep(delay_sec)
            if client_closed.is_set():
                return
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
            if client_closed.is_set() or tool_in_flight or active_session[0] is None:
                return
            if idle_stage == 0:
                idle_stage = 1
                nudge = control_prompt("nudge", mode, vibe)
                if nudge:
                    await send_text_turn(nudge)
            elif idle_stage == 1:
                idle_stage = 2
                goodbye = control_prompt("idle_goodbye", mode, vibe)
                if goodbye:
                    await send_text_turn(goodbye)
                # Safety cap in case turn_complete never arrives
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

    async def client_to_gemini() -> None:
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
                    if (
                        sess is not None
                        and not tool_in_flight
                        and time.monotonic() >= mic_ready_at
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
                if event_type == "jump_section":
                    reset_idle()
                    idx = int(event.get("section_index", 1))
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
                    user_text = (event.get("text") or "").strip()
                    if user_text:
                        reset_idle()
                        await send_text_turn(user_text)
                elif control_prompt(event_type, mode, vibe):
                    if event_type not in ("nudge", "idle_goodbye"):
                        reset_idle()
                    await send_text_turn(control_prompt(event_type, mode, vibe))
                elif event_type == "end":
                    cancel_idle_timer()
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

    upstream = asyncio.create_task(client_to_gemini())
    sent_ready = False
    max_reconnects = 3
    attempt = 0

    try:
        while not client_closed.is_set() and attempt <= max_reconnects:
            try:
                async with client.aio.live.connect(
                    model=model_name,
                    config=_build_live_config(resumption_handle),
                ) as live_session:
                    active_session[0] = live_session
                    if not sent_ready:
                        sent_ready = True
                        # Ignore initial 1.5s of mic hardware pop so greeting never restarts twice
                        mic_ready_at = time.monotonic() + 1.5
                        await asyncio.gather(
                            _safe_send_json(
                                websocket,
                                {
                                    "type": "ready",
                                    "deck_id": deck.deck_id,
                                    "title": deck.title,
                                    "vibe": vibe.value,
                                    "mode": mode.value,
                                    "voice": voice,
                                    "model": model_name,
                                    "profile": student_profile.model_dump(),
                                    "progress": deck_progress.model_dump(mode="json"),
                                    "score": score_state.model_dump(),
                                },
                            ),
                            send_text_turn(
                                opening_prompt(
                                    mode,
                                    student_profile,
                                    deck_progress,
                                    vibe=vibe,
                                    past_sessions=past_sessions,
                                )
                            ),
                        )

                    while not client_closed.is_set():
                        async for response in live_session.receive():
                            if client_closed.is_set():
                                break

                            sru = getattr(response, "session_resumption_update", None)
                            if sru and getattr(sru, "new_handle", None):
                                resumption_handle = sru.new_handle

                            tool_call = getattr(response, "tool_call", None)
                            if tool_call and getattr(tool_call, "function_calls", None):
                                tool_in_flight = True
                                try:
                                    fn_responses: list[types.FunctionResponse] = []
                                    for fc in tool_call.function_calls:
                                        if fc.name == "record_answer":
                                            args = fc.args or {}
                                            record = AnswerRecord(
                                                question_id=str(args.get("question_id", "unknown")),
                                                correct=bool(args.get("correct", False)),
                                                confidence=str(args.get("confidence", "medium")),
                                                note=str(args.get("note", "")),
                                            )
                                            score_state.history.append(record)
                                            score_state.answered = len(score_state.history)
                                            score_state.correct = sum(
                                                1 for r in score_state.history if r.correct
                                            )
                                            score_state.readiness_pct = (
                                                round((score_state.correct / score_state.answered) * 100)
                                                if score_state.answered > 0
                                                else 0
                                            )
                                            score_state.verdict = compute_verdict(
                                                score_state.answered,
                                                score_state.readiness_pct,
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
                                            mark_status = args.get("mark_status")
                                            updated = await asyncio.to_thread(
                                                deck_store.update_progress,
                                                deck,
                                                current_section_index=int(cur_idx) if cur_idx else None,
                                                mark_section_index=int(mark_idx) if mark_idx else None,
                                                mark_status=str(mark_status) if mark_status else None,
                                            )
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
                                            updated = await asyncio.to_thread(
                                                profile_store.update,
                                                user_id=user_id,
                                                name=args.get("name", ""),
                                                department=args.get("department", ""),
                                                exam_anxiety=args.get("exam_anxiety", ""),
                                                prior_familiarity=args.get("prior_familiarity", ""),
                                                exam_timing=args.get("exam_timing", ""),
                                                notes=args.get("notes", ""),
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
                                reset_idle()
                                await _safe_send_json(websocket, {"type": "interrupted"})

                            input_tx = getattr(server_content, "input_transcription", None)
                            if input_tx and getattr(input_tx, "text", None):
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
                                if idle_stage < 2:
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
                                        await _safe_send_bytes(websocket, inline_data.data)

                            if getattr(server_content, "turn_complete", False):
                                await _safe_send_json(websocket, {"type": "turn_complete"})
                                cancel_idle_timer()
                                if idle_stage == 2:
                                    # Let the client finish playing the goodbye PCM before closing
                                    idle_task[0] = asyncio.create_task(_finish_idle_close(3.5))
                                else:
                                    wait_sec = 22.0 if idle_stage == 0 else 18.0
                                    idle_task[0] = asyncio.create_task(_idle_timeout(wait_sec))
            except asyncio.CancelledError:
                break
            except Exception as exc:
                active_session[0] = None
                tool_in_flight = False
                if client_closed.is_set():
                    break
                attempt += 1
                if resumption_handle and attempt <= max_reconnects:
                    logger.warning("Gemini Live dropped (%s); resuming session (%d/%d)...", exc, attempt, max_reconnects)
                    await asyncio.sleep(0.35)
                    continue
                logger.exception("Gemini Live session error")
                await _safe_send_json(
                    websocket,
                    {"type": "error", "message": f"Gemini Live error: {exc}"},
                )
                break
    finally:
        cancel_idle_timer()
        client_closed.set()
        active_session[0] = None
        upstream.cancel()
        await asyncio.gather(upstream, return_exceptions=True)
        try:
            await websocket.close()
        except Exception:
            pass
