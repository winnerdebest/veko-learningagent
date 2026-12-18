import asyncio
from dataclasses import dataclass, field
from datetime import datetime, timezone
import json
import logging
import random
import re
import time
import uuid

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.config import settings
from app.db import DeckRow, McqCacheRow, SessionLocal
from app.models import QuizAttemptLog, StudyDeck
from app.services.billing import billing_service

logger = logging.getLogger("veko.quiz")

PASS_THRESHOLD = 0.60
OPTION_LETTERS = ("A", "B", "C", "D")
ROUND_TTL_SECONDS = 1800.0  # 30 minutes for reconnect / app-background restore
CACHE_TTL_SECONDS = 7200.0  # 2 hours for generated section MCQ pool


@dataclass
class MCQItem:
    question_id: str
    section_index: int
    question: str
    options: list[str]
    correct_index: int
    explanation: str

    @property
    def correct_letter(self) -> str:
        return OPTION_LETTERS[self.correct_index] if 0 <= self.correct_index < 4 else "A"

    @property
    def correct_text(self) -> str:
        return self.options[self.correct_index] if 0 <= self.correct_index < len(self.options) else ""

    def option_label(self, idx: int | None) -> str:
        if idx is None or idx < 0 or idx >= len(self.options):
            return ""
        letter = OPTION_LETTERS[idx] if idx < 4 else str(idx + 1)
        return f"{letter}: {self.options[idx]}"


class _RawMCQ(BaseModel):
    question: str = Field(..., description="Clear exam-style question stem (no option letters in stem).")
    correct_answer: str = Field(..., description="Exact concise correct option text grounded in the notes.")
    distractors: list[str] = Field(
        ...,
        description="Exactly 3 plausible but unambiguously wrong option texts of similar length.",
    )
    explanation: str = Field(
        ...,
        description="One concise sentence explaining why the correct answer is right based on the notes.",
    )


class _RawMCQBatch(BaseModel):
    items: list[_RawMCQ] = Field(default_factory=list)


def parse_option_letter(raw: str | int | None) -> int | None:
    """Parse 'A'/'B'/'C'/'D', 'option B', or 0..3 into a 0-based index."""
    if raw is None:
        return None
    if isinstance(raw, int):
        return raw if 0 <= raw <= 3 else None
    text = str(raw).strip().upper()
    if not text:
        return None
    if text in ("0", "1", "2", "3"):
        return int(text)
    m = re.match(r"^(?:OPTION\s+|CHOICE\s+|LETTER\s+)?([ABCD])(?:[\)\.\:\s]|$)", text)
    if m:
        return OPTION_LETTERS.index(m.group(1))
    return None


def compute_section_round_size(deck: StudyDeck, section_index: int) -> int:
    """Pick 2 to 5 questions strictly in backend code based on section density."""
    if not deck.sections or section_index < 1 or section_index > len(deck.sections):
        return 3
    sec = deck.sections[section_index - 1]
    page_span = (
        max(1, (sec.page_end - sec.page_start) + 1)
        if sec.page_start > 0 and sec.page_end >= sec.page_start
        else 2
    )
    kp_count = len(sec.key_points or [])
    score = 0
    if page_span >= 6:
        score += 3
    elif page_span >= 3:
        score += 2
    elif page_span >= 2:
        score += 1
    if kp_count >= 4:
        score += 2
    elif kp_count >= 2:
        score += 1
    if len(sec.explanation or "") >= 280:
        score += 1

    if score <= 1:
        return 2
    if score <= 2:
        return 3
    if score <= 4:
        return 4
    return 5


def compute_deck_round_size(deck: StudyDeck) -> int:
    """Pick 5 to 8 questions strictly in backend code for a full-deck exam round."""
    sec_count = len(deck.sections)
    if sec_count <= 3 and deck.source_pages <= 10:
        return 5
    if sec_count <= 6 and deck.source_pages <= 25:
        return 6
    if sec_count <= 10 and deck.source_pages <= 55:
        return 7
    return 8


def build_shuffled_mcq(
    *,
    question_id: str,
    section_index: int,
    question: str,
    correct_answer: str,
    distractors: list[str],
    explanation: str,
    rng: random.Random | None = None,
) -> MCQItem | None:
    """Validate and shuffle 4 distinct options in Python so correct_index is never model-chosen."""
    q_text = (question or "").strip()
    ans = (correct_answer or "").strip()
    if not q_text or not ans:
        return None

    seen_lower = {ans.lower()}
    clean_distractors: list[str] = []
    for d in distractors:
        item = (d or "").strip()
        if not item:
            continue
        low = item.lower()
        if low in seen_lower:
            continue
        seen_lower.add(low)
        clean_distractors.append(item)
        if len(clean_distractors) == 3:
            break

    if len(clean_distractors) < 3:
        return None

    options = [ans, *clean_distractors]
    shuffler = rng if rng is not None else random.SystemRandom()
    shuffler.shuffle(options)
    correct_index = options.index(ans)

    return MCQItem(
        question_id=question_id,
        section_index=section_index,
        question=q_text,
        options=options,
        correct_index=correct_index,
        explanation=(explanation or f"The notes identify '{ans}' as the accurate answer.").strip(),
    )


def _extract_section_notes(deck: StudyDeck, section_index: int) -> str:
    """Pull focused source text for a section using its page range or explanation."""
    sec = (
        deck.sections[section_index - 1]
        if 1 <= section_index <= len(deck.sections)
        else None
    )
    parts: list[str] = []
    if sec:
        parts.append(f"Section {section_index}: {sec.title}")
        if sec.explanation:
            parts.append(f"Overview: {sec.explanation}")
        if sec.key_points:
            parts.append("Key points:\n" + "\n".join(f"- {kp}" for kp in sec.key_points))

    raw = (deck.source_text or "").strip()
    if raw and sec and sec.page_start > 0:
        p_start = sec.page_start
        p_end = max(p_start, sec.page_end or p_start)
        pages = raw.split("--- Page ")
        matched: list[str] = []
        for chunk in pages:
            m = re.match(r"^(\d+)\s*---", chunk.strip())
            if m:
                pno = int(m.group(1))
                if p_start <= pno <= p_end:
                    matched.append(f"--- Page {chunk.strip()}")
        if matched:
            parts.append("Notes excerpt:\n" + "\n\n".join(matched)[:7000])
    elif raw and len(deck.sections) <= 1:
        parts.append("Notes excerpt:\n" + raw[:6000])

    return "\n\n".join(parts)


def _section_keyword_set(deck: StudyDeck, section_index: int) -> set[str]:
    if not deck.sections or section_index < 1 or section_index > len(deck.sections):
        return set()
    sec = deck.sections[section_index - 1]
    blob = " ".join([sec.title or "", sec.explanation or "", *(sec.key_points or [])]).lower()
    return {w for w in re.findall(r"[a-z]{4,}", blob)}


def _normalize_dedup_key(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()


def _mcq_thinking_config(model: str) -> types.ThinkingConfig | None:
    low = (model or "").lower()
    if "flash-lite" in low or low.startswith("gemini-3") or low.startswith("gemini-4") or "hydrogen" in low:
        return types.ThinkingConfig(thinking_level=types.ThinkingLevel.MINIMAL)
    if low.startswith("gemini-2.5"):
        return types.ThinkingConfig(thinking_budget=0)
    return None


def _mcq_db_key(deck_id: str, section_index: int, scope: str) -> str:
    return f"{deck_id}:{section_index}:{scope}"[:128]


def _load_db_mcq_pool(deck_id: str, section_index: int, scope: str) -> list[MCQItem] | None:
    try:
        cache_key = _mcq_db_key(deck_id, section_index, scope)
        with SessionLocal() as db:
            row = db.get(McqCacheRow, cache_key)
            if row is None:
                return None
            raw = json.loads(row.items_json or "[]")
            items = [
                MCQItem(
                    question_id=str(it["question_id"]),
                    section_index=int(it["section_index"]),
                    question=str(it["question"]),
                    options=list(it["options"]),
                    correct_index=int(it["correct_index"]),
                    explanation=str(it["explanation"]),
                )
                for it in raw
                if isinstance(it, dict) and it.get("question") and it.get("options")
            ]
            return items or None
    except Exception:
        return None


def _save_db_mcq_pool(deck_id: str, section_index: int, scope: str, items: list[MCQItem]) -> None:
    if not deck_id or not items:
        return
    try:
        cache_key = _mcq_db_key(deck_id, section_index, scope)
        payload = json.dumps(
            [
                {
                    "question_id": it.question_id,
                    "section_index": it.section_index,
                    "question": it.question,
                    "options": it.options,
                    "correct_index": it.correct_index,
                    "explanation": it.explanation,
                }
                for it in items
            ]
        )
        with SessionLocal() as db:
            if db.get(DeckRow, deck_id) is None:
                return
            row = db.get(McqCacheRow, cache_key)
            if row is None:
                db.add(
                    McqCacheRow(
                        cache_key=cache_key,
                        deck_id=deck_id,
                        section_index=section_index,
                        scope=scope[:32],
                        items_json=payload,
                        updated_at=datetime.now(timezone.utc),
                    )
                )
            else:
                row.items_json = payload
                row.updated_at = datetime.now(timezone.utc)
            db.commit()
    except Exception as exc:
        logger.debug("MCQ DB cache save skipped: %s", exc)


def _mcq_model_chain() -> list[str]:
    """Live Gemini models for MCQ generation, starting with the configured working model."""
    raw = [
        settings.extraction_model,
        *(m.strip() for m in settings.extraction_fallback_models.split(",") if m.strip()),
    ]
    return list(dict.fromkeys(m for m in raw if m))


_FALLBACK_SECTION_STEMS = (
    "Which statement accurately describes a key point from '{title}'?",
    "Based on '{title}', which of the following is true?",
    "Which core takeaway is supported by '{title}'?",
    "What does '{title}' highlight as an essential concept?",
    "Which point correctly matches what '{title}' covers?",
    "According to '{title}', which detail is accurate?",
)


def _build_local_fallback_mcqs(
    deck: StudyDeck,
    section_index: int,
    count: int,
    scope: str,
    rng: random.Random | None = None,
    avoid_questions: list[str] | None = None,
) -> list[MCQItem]:
    """Deterministic local MCQ builder when offline or if Gemini fails. Never emits duplicate stems."""
    items: list[MCQItem] = []
    prefix = f"s{section_index}" if scope == "section" else "exam"
    shuffler = rng if rng is not None else random.Random()
    seen_q_keys: set[str] = {_normalize_dedup_key(q) for q in (avoid_questions or []) if q and q.strip()}
    seen_ans_keys: set[str] = set()

    def _try_append(mcq: MCQItem | None) -> None:
        if mcq is None:
            return
        qk = _normalize_dedup_key(mcq.question)
        ak = _normalize_dedup_key(mcq.correct_text)
        if not qk or qk in seen_q_keys or (ak and ak in seen_ans_keys):
            return
        seen_q_keys.add(qk)
        if ak:
            seen_ans_keys.add(ak)
        items.append(mcq)

    # 0. For section-scoped quizzes, prioritize the active section's own key points FIRST
    #    so we never leak later chapters' questions into Section 1.
    sec_keywords = _section_keyword_set(deck, section_index) if scope == "section" else set()
    if scope == "section" and deck.sections and 1 <= section_index <= len(deck.sections):
        sec = deck.sections[section_index - 1]
        points = [p.strip() for p in (sec.key_points or []) if p.strip()]
        if not points and sec.explanation.strip():
            points = [sec.explanation.strip()]
        all_other_points = [
            p.strip()
            for s in deck.sections
            if s.title != sec.title
            for p in (s.key_points or ([s.explanation] if s.explanation else []))
            if p.strip()
        ]
        generic = [
            "This concept is completely unrelated to this section's core argument.",
            "The material explicitly rules this out as a common misconception.",
            "This only occurs under the opposite condition from the notes.",
        ]
        for idx, pt in enumerate(points, start=1):
            if len(items) >= count:
                break
            shuffler.shuffle(all_other_points)
            stem_tpl = _FALLBACK_SECTION_STEMS[(idx - 1) % len(_FALLBACK_SECTION_STEMS)]
            stem = stem_tpl.format(title=sec.title)
            if _normalize_dedup_key(stem) in seen_q_keys:
                stem = f"In '{sec.title}' (concept {idx}), which statement is accurate?"
            mcq = build_shuffled_mcq(
                question_id=f"{prefix}_kp{idx}",
                section_index=section_index,
                question=stem,
                correct_answer=pt,
                distractors=(all_other_points + generic)[:3],
                explanation=pt,
                rng=shuffler,
            )
            _try_append(mcq)

    # 1. Reuse any deck.questions that already carry 4 options (re-shuffling in code!)
    #    When scope=='section', only pick questions whose topic/stem overlaps this section's vocabulary.
    for idx, q in enumerate(deck.questions, start=1):
        if len(items) >= count:
            break
        if sec_keywords:
            q_words = set(re.findall(r"[a-z]{4,}", f"{q.topic} {q.question}".lower()))
            if not (q_words & sec_keywords):
                continue
        if len(q.options) >= 4 and q.correct_index is not None and 0 <= q.correct_index < len(q.options):
            correct = q.options[q.correct_index]
            others = [o for i, o in enumerate(q.options) if i != q.correct_index][:3]
            mcq = build_shuffled_mcq(
                question_id=q.id or f"{prefix}_q{idx}",
                section_index=section_index,
                question=q.question,
                correct_answer=correct,
                distractors=others,
                explanation=q.expected_answer or q.hint,
                rng=shuffler,
            )
            _try_append(mcq)

    # 2. Build term-definition MCQs from deck.key_concepts
    concepts = [c for c in deck.key_concepts if c.term.strip() and c.definition.strip()]
    if len(concepts) >= 4:
        for idx, c in enumerate(concepts, start=1):
            if len(items) >= count:
                break
            if sec_keywords:
                c_words = set(re.findall(r"[a-z]{4,}", f"{c.term} {c.definition}".lower()))
                if not (c_words & sec_keywords):
                    continue
            wrong_pool = [o.definition.strip() for o in concepts if o.term != c.term]
            shuffler.shuffle(wrong_pool)
            mcq = build_shuffled_mcq(
                question_id=f"{prefix}_c{idx}",
                section_index=section_index,
                question=f"Which description best matches '{c.term}'?",
                correct_answer=c.definition.strip(),
                distractors=wrong_pool[:3],
                explanation=f"{c.term}: {c.definition.strip()}",
                rng=shuffler,
            )
            _try_append(mcq)

    # 3. Build concept-check MCQs from deck.questions using other answers as distractors
    qs = [q for q in deck.questions if q.question.strip() and q.expected_answer.strip()]
    if len(items) < count and len(qs) >= 2:
        generic_distractors = [
            "It only applies after the final stage is already complete.",
            "It is an unrelated assumption not supported by the material.",
            "It reverses the main cause-and-effect relationship described in the notes.",
        ]
        for idx, q in enumerate(qs, start=1):
            if len(items) >= count:
                break
            if sec_keywords:
                q_words = set(re.findall(r"[a-z]{4,}", f"{q.topic} {q.question}".lower()))
                if not (q_words & sec_keywords):
                    continue
            other_answers = [o.expected_answer.strip() for o in qs if o.id != q.id]
            shuffler.shuffle(other_answers)
            distractors = (other_answers + generic_distractors)[:3]
            mcq = build_shuffled_mcq(
                question_id=q.id or f"{prefix}_dq{idx}",
                section_index=section_index,
                question=q.question.strip(),
                correct_answer=q.expected_answer.strip(),
                distractors=distractors,
                explanation=q.expected_answer.strip(),
                rng=shuffler,
            )
            _try_append(mcq)

    # 4. Last-resort section key-point MCQs if the deck has minimal structure
    if len(items) < count and deck.sections:
        sec = (
            deck.sections[section_index - 1]
            if 1 <= section_index <= len(deck.sections)
            else deck.sections[0]
        )
        points = [p.strip() for p in (sec.key_points or []) if p.strip()]
        if not points and sec.explanation.strip():
            points = [sec.explanation.strip()]
        all_other_points = [
            p.strip()
            for s in deck.sections
            if s.title != sec.title
            for p in (s.key_points or ([s.explanation] if s.explanation else []))
            if p.strip()
        ]
        generic = [
            "This concept is completely unrelated to this section's core argument.",
            "The material explicitly rules this out as a common misconception.",
            "This only occurs under the opposite condition from the notes.",
        ]
        for idx, pt in enumerate(points, start=1):
            if len(items) >= count:
                break
            shuffler.shuffle(all_other_points)
            stem_tpl = _FALLBACK_SECTION_STEMS[(idx - 1) % len(_FALLBACK_SECTION_STEMS)]
            stem = stem_tpl.format(title=sec.title)
            if _normalize_dedup_key(stem) in seen_q_keys:
                stem = f"In '{sec.title}' (detail {idx}), which point is correct?"
            mcq = build_shuffled_mcq(
                question_id=f"{prefix}_kp{idx}",
                section_index=section_index,
                question=stem,
                correct_answer=pt,
                distractors=(all_other_points + generic)[:3],
                explanation=pt,
                rng=shuffler,
            )
            _try_append(mcq)

    return items[:count]


def _generate_mcqs_sync(
    deck: StudyDeck,
    section_index: int,
    count: int,
    scope: str,
    taught_transcript: str = "",
    avoid_questions: list[str] | None = None,
) -> list[MCQItem]:
    """Generate validated, Python-shuffled, deduplicated MCQs grounded strictly in what was taught & the notes."""
    if not settings.gemini_api_key or settings.gemini_api_key.startswith("your_"):
        return _build_local_fallback_mcqs(
            deck, section_index, count, scope, avoid_questions=avoid_questions
        )

    clean_taught = (taught_transcript or "").strip()
    use_taught_grounding = scope == "section" and len(clean_taught) >= 120
    if use_taught_grounding and len(clean_taught) < 480:
        # Don't force 4-5 questions out of a brief explanation (prevents pulling untaught topics)
        count = min(count, 2)
    elif use_taught_grounding and len(clean_taught) < 900:
        count = min(count, 3)

    if scope == "section":
        sec = (
            deck.sections[section_index - 1]
            if 1 <= section_index <= len(deck.sections)
            else None
        )
        sec_title = sec.title if sec else f"Section {section_index}"
        material_block = _extract_section_notes(deck, section_index)
        if use_taught_grounding:
            scope_directive = (
                f"Create EXACTLY {count} multiple-choice check questions strictly testing ONLY the concepts "
                f"that Veko ACTUALLY taught out loud in the transcript below for Section {section_index}: "
                f'"{sec_title}" from "{deck.title}".'
            )
            taught_block = (
                "\nWHAT VEKO ACTUALLY TAUGHT OUT LOUD IN THIS SESSION (STRICT BOUNDARY — ONLY QUIZ THIS):\n"
                f"{clean_taught[-5000:]}\n"
            )
            taught_rule = (
                "- UNBREAKABLE RULE: ONLY ask about concepts, definitions, mechanisms, or examples that Veko "
                "ACTUALLY explained in 'WHAT VEKO ACTUALLY TAUGHT OUT LOUD IN THIS SESSION' below. "
                "NEVER ask about any subtopic, term, formula, or later page from STUDENT MATERIAL that Veko "
                "has NOT yet explained to the student! Use STUDENT MATERIAL solely to verify factual accuracy.\n"
            )
        else:
            scope_directive = (
                f"Create EXACTLY {count} multiple-choice exam questions strictly about Section {section_index}: "
                f'"{sec_title}" from "{deck.title}".'
            )
            taught_block = ""
            taught_rule = ""
    else:
        outline = "\n".join(
            f"{i}. {s.title}: {s.explanation}" for i, s in enumerate(deck.sections, start=1)
        )
        existing_qs = "\n".join(
            f"- {q.question} (Core answer: {q.expected_answer})" for q in deck.questions[:12]
        )
        material_block = (
            f"Outline:\n{outline}\n\n"
            f"Existing deck check-in prompts:\n{existing_qs or '(none)'}\n\n"
            f"Notes excerpt:\n{(deck.source_text or '')[:8000]}"
        )
        scope_directive = (
            f'Create EXACTLY {count} multiple-choice exam questions spanning the full deck "{deck.title}", '
            "ordered from easier recall to deeper applied exam scenarios."
        )
        taught_block = ""
        taught_rule = ""

    clean_avoid = [q.strip() for q in (avoid_questions or []) if q and q.strip()][-12:]
    avoid_block = ""
    if clean_avoid:
        avoid_lines = "\n".join(f"- {q}" for q in clean_avoid)
        avoid_block = (
            "\nALREADY-ASKED QUESTIONS (DO NOT REPEAT OR REPHRASE THESE):\n"
            f"{avoid_lines}\n"
        )

    prompt = f"""{scope_directive}

STRICT RULES:
{taught_rule}- UNIQUENESS (CRITICAL): Every question in this batch MUST test a DIFFERENT fact, concept, or scenario. NEVER repeat or rephrase the same question stem or test the exact same answer twice.
- Every question and correct_answer MUST be 100% faithful to the student's notes below. Never invent facts not in the notes.
- Each question needs 1 unambiguous correct_answer and 3 plausible distractors (wrong answers a student might confuse it with).
- Keep each option short and punchy (ideally under ~12 words) so it fits cleanly on a mobile tap card AND is effortless to read aloud if the student asks.
- Do NOT put option letters (A, B, C, D) inside the question stem or option texts.
- Never write "All of the above" or "None of the above".
- Mix direct recall and short applied exam scenarios.
{avoid_block}{taught_block}
STUDENT MATERIAL (FACT-CHECK REFERENCE):
{material_block}
"""

    client = genai.Client(api_key=settings.gemini_api_key)
    models_to_try = _mcq_model_chain()
    prefix = f"s{section_index}" if scope == "section" else "exam"
    batch_tag = uuid.uuid4().hex[:4]
    avoid_keys = {_normalize_dedup_key(q) for q in clean_avoid}

    for model_name in models_to_try:
        try:
            cfg_kwargs: dict[str, object] = {
                "response_mime_type": "application/json",
                "response_schema": _RawMCQBatch,
                "temperature": 0.35,
            }
            t_cfg = _mcq_thinking_config(model_name)
            if t_cfg is not None:
                cfg_kwargs["thinking_config"] = t_cfg
            resp = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(**cfg_kwargs),
            )
            usage = getattr(resp, "usage_metadata", None)
            if usage is not None:
                billing_service.log_llm_usage(
                    feature="mcq",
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
            parsed = _RawMCQBatch.model_validate_json(resp.text or "{}")
            validated: list[MCQItem] = []
            seen_q: set[str] = set(avoid_keys)
            seen_ans: set[str] = set()
            for idx, raw in enumerate(parsed.items, start=1):
                mcq = build_shuffled_mcq(
                    question_id=f"{prefix}_{batch_tag}_q{idx}",
                    section_index=section_index,
                    question=raw.question,
                    correct_answer=raw.correct_answer,
                    distractors=raw.distractors,
                    explanation=raw.explanation,
                )
                if not mcq:
                    continue
                qk = _normalize_dedup_key(mcq.question)
                ak = _normalize_dedup_key(mcq.correct_text)
                if qk in seen_q or (ak and ak in seen_ans):
                    continue
                seen_q.add(qk)
                if ak:
                    seen_ans.add(ak)
                validated.append(mcq)
                if len(validated) >= count:
                    break
            if validated:
                return validated
        except Exception as exc:
            logger.warning("MCQ generation failed on %s: %s", model_name, exc)

    logger.warning(
        "All Gemini MCQ models failed (%s); falling back to local MCQ builder for deck=%s section=%s",
        ", ".join(models_to_try),
        deck.deck_id,
        section_index,
    )
    return _build_local_fallback_mcqs(
        deck, section_index, count, scope, avoid_questions=clean_avoid
    )


# In-memory pool cache keyed by (deck_id, section_index, scope)
_MCQ_POOL_CACHE: dict[tuple[str, int, str], tuple[float, list[MCQItem]]] = {}
_PREFETCH_TASKS: dict[tuple[str, int, str], asyncio.Task] = {}


def _reshuffle_clone(items: list[MCQItem], section_index: int, scope: str) -> list[MCQItem]:
    """Return fresh shuffled copies with unique round question IDs so no prior lock collides."""
    tag = uuid.uuid4().hex[:4]
    prefix = f"s{section_index}" if scope == "section" else ("re" if scope == "missed" else "exam")
    out: list[MCQItem] = []
    for idx, item in enumerate(items, start=1):
        correct = item.correct_text
        others = [o for i, o in enumerate(item.options) if i != item.correct_index]
        rebuilt = build_shuffled_mcq(
            question_id=f"{prefix}_{tag}_q{idx}",
            section_index=item.section_index,
            question=item.question,
            correct_answer=correct,
            distractors=others,
            explanation=item.explanation,
        )
        if rebuilt:
            out.append(rebuilt)
    return out


async def get_or_generate_mcqs(
    deck: StudyDeck,
    section_index: int,
    scope: str = "section",
    taught_transcript: str = "",
    avoid_questions: list[str] | None = None,
) -> list[MCQItem]:
    """Return validated, freshly-shuffled MCQs grounded in what Veko taught (or section notes)."""
    count = (
        compute_section_round_size(deck, section_index)
        if scope == "section"
        else compute_deck_round_size(deck)
    )
    clean_taught = (taught_transcript or "").strip()
    avoid_list = [q.strip() for q in (avoid_questions or []) if q and q.strip()]
    avoid_keys = {_normalize_dedup_key(q) for q in avoid_list}

    # When Veko has actively taught this section in the live session, bypass the blind pre-session
    # cache and generate fresh MCQs strictly scoped to what Veko actually explained out loud.
    if scope == "section" and len(clean_taught) >= 120:
        items = await asyncio.to_thread(
            _generate_mcqs_sync,
            deck,
            section_index,
            count,
            scope,
            clean_taught,
            avoid_list,
        )
        if items:
            return _reshuffle_clone(items[:count], section_index, scope)

    key = (deck.deck_id, section_index if scope == "section" else 0, scope)
    now = time.monotonic()

    cached = _MCQ_POOL_CACHE.get(key)
    if cached and (now - cached[0]) < CACHE_TTL_SECONDS:
        fresh_cached = [
            it for it in cached[1] if _normalize_dedup_key(it.question) not in avoid_keys
        ]
        if len(fresh_cached) >= min(2, count):
            return _reshuffle_clone(fresh_cached[:count], section_index, scope)

    # Check persistent Postgres MCQ cache across restarts / return visits
    db_cached = await asyncio.to_thread(_load_db_mcq_pool, key[0], key[1], key[2])
    if db_cached:
        _MCQ_POOL_CACHE[key] = (now, db_cached)
        fresh_db = [
            it for it in db_cached if _normalize_dedup_key(it.question) not in avoid_keys
        ]
        if len(fresh_db) >= min(2, count):
            return _reshuffle_clone(fresh_db[:count], section_index, scope)

    in_flight = _PREFETCH_TASKS.get(key)
    if in_flight and not in_flight.done() and not avoid_keys:
        try:
            items = await in_flight
            if items:
                return _reshuffle_clone(items[:count], section_index, scope)
        except Exception:
            pass

    items = await asyncio.to_thread(
        _generate_mcqs_sync, deck, section_index, count, scope, "", avoid_list
    )
    if items and not avoid_list:
        _MCQ_POOL_CACHE[key] = (time.monotonic(), items)
        await asyncio.to_thread(_save_db_mcq_pool, key[0], key[1], key[2], items)
    return _reshuffle_clone(items[:count], section_index, scope)


def prefetch_section_mcqs(deck: StudyDeck, section_index: int) -> None:
    """Warm the section MCQ pool in the background while Veko teaches."""
    key = (deck.deck_id, section_index, "section")
    cached = _MCQ_POOL_CACHE.get(key)
    if cached and (time.monotonic() - cached[0]) < CACHE_TTL_SECONDS:
        return
    existing = _PREFETCH_TASKS.get(key)
    if existing and not existing.done():
        return

    async def _run() -> list[MCQItem]:
        try:
            db_cached = await asyncio.to_thread(_load_db_mcq_pool, key[0], key[1], key[2])
            if db_cached:
                _MCQ_POOL_CACHE[key] = (time.monotonic(), db_cached)
                return db_cached
            count = compute_section_round_size(deck, section_index)
            items = await asyncio.to_thread(_generate_mcqs_sync, deck, section_index, count, "section")
            if items:
                _MCQ_POOL_CACHE[key] = (time.monotonic(), items)
                await asyncio.to_thread(_save_db_mcq_pool, key[0], key[1], key[2], items)
            return items
        except Exception:
            return []
        finally:
            _PREFETCH_TASKS.pop(key, None)

    try:
        _PREFETCH_TASKS[key] = asyncio.create_task(_run())
    except RuntimeError:
        pass


@dataclass
class QuizRoundState:
    round_id: str
    scope: str  # "section" | "deck" | "missed"
    section_index: int
    questions: list[MCQItem]
    current_index: int = 0
    correct_count: int = 0
    pass_threshold: float = PASS_THRESHOLD
    card_visible: bool = False
    card_shown_at: float = 0.0
    answered_ids: set[str] = field(default_factory=set)
    pending_advance: bool = False
    completed: bool = False
    last_reveal: dict | None = None
    missed_questions: list[MCQItem] = field(default_factory=list)
    attempts: list[QuizAttemptLog] = field(default_factory=list)
    updated_at: float = field(default_factory=time.monotonic)

    @property
    def total(self) -> int:
        return len(self.questions)

    @property
    def current_question(self) -> MCQItem | None:
        if 0 <= self.current_index < len(self.questions):
            return self.questions[self.current_index]
        return None

    @property
    def is_unanswered_on_screen(self) -> bool:
        q = self.current_question
        return bool(self.card_visible and q is not None and q.question_id not in self.answered_ids)

    @property
    def pass_ratio(self) -> float:
        return (self.correct_count / self.total) if self.total > 0 else 0.0

    @property
    def passed(self) -> bool:
        return self.completed and self.pass_ratio >= self.pass_threshold

    def get_question(self, question_id: str | None) -> MCQItem | None:
        if question_id:
            for q in self.questions:
                if q.question_id == question_id:
                    return q
        return self.current_question

    def mark_card_shown(self, question_id: str | None = None) -> MCQItem | None:
        target = self.get_question(question_id)
        if target is None:
            return None
        idx = self.questions.index(target)
        is_new_card = (not self.card_visible) or (idx != self.current_index)
        self.current_index = idx
        self.card_visible = True
        if is_new_card or self.card_shown_at <= 0:
            self.card_shown_at = time.monotonic()
        if target.question_id not in self.answered_ids:
            self.last_reveal = None
        self.updated_at = time.monotonic()
        return target

    def grade(
        self,
        question_id: str | None,
        selected_index: int | None,
        *,
        via: str,
        fallback_correct: bool | None = None,
        spoken_text: str = "",
    ) -> tuple[QuizAttemptLog, dict] | None:
        """Single authoritative grading path per question. Locks on first answer."""
        target = self.get_question(question_id)
        if target is None or target.question_id in self.answered_ids:
            return None

        self.answered_ids.add(target.question_id)
        now = time.monotonic()
        time_taken_ms = max(0, int((now - self.card_shown_at) * 1000)) if self.card_shown_at > 0 else 0

        if selected_index is not None and 0 <= selected_index < len(target.options):
            is_correct = selected_index == target.correct_index
            student_answer = target.option_label(selected_index)
        else:
            is_correct = bool(fallback_correct)
            student_answer = spoken_text.strip() or ("Correct spoken answer" if is_correct else "Incorrect spoken answer")
            if is_correct:
                selected_index = target.correct_index

        if is_correct:
            self.correct_count += 1
        else:
            self.missed_questions.append(target)

        attempt = QuizAttemptLog(
            question_id=target.question_id,
            question=target.question,
            options=list(target.options),
            student_answer=student_answer,
            correct_answer=target.option_label(target.correct_index),
            correct=is_correct,
            via=via,
            time_taken_ms=time_taken_ms,
        )
        self.attempts.append(attempt)
        self.pending_advance = True
        self.updated_at = now

        reveal = {
            "type": "quiz_reveal",
            "round_id": self.round_id,
            "question_id": target.question_id,
            "selected_index": selected_index,
            "correct_index": target.correct_index,
            "correct": is_correct,
            "explanation": target.explanation,
            "via": via,
            "question_number": self.current_index + 1,
            "total_in_round": self.total,
            "round_correct": self.correct_count,
            "attempt": attempt.model_dump(),
        }
        self.last_reveal = reveal
        return attempt, reveal

    def advance_on_turn_complete(self) -> tuple[str, MCQItem | None]:
        """Advance to the next card strictly after Veko finishes reacting (turn_complete)."""
        if not self.pending_advance:
            return ("noop", None)
        self.pending_advance = False
        self.updated_at = time.monotonic()

        if self.current_index + 1 < len(self.questions):
            self.current_index += 1
            self.card_visible = True
            self.card_shown_at = time.monotonic()
            self.last_reveal = None
            return ("next", self.current_question)

        self.completed = True
        self.card_visible = False
        return ("finished", None)

    def card_payload(self, q: MCQItem | None = None) -> dict | None:
        item = q or self.current_question
        if item is None:
            return None
        idx = self.questions.index(item)
        locked = item.question_id in self.answered_ids
        return {
            "type": "quiz_question",
            "round_id": self.round_id,
            "scope": self.scope,
            "section_index": self.section_index,
            "question_id": item.question_id,
            "question": item.question,
            "options": list(item.options),
            "correct_index": item.correct_index,
            "explanation": item.explanation,
            "question_number": idx + 1,
            "total_in_round": self.total,
            "round_correct": self.correct_count,
            "locked": locked,
            "reveal": self.last_reveal if locked else None,
        }


@dataclass
class SessionQuizTracker:
    active_round: QuizRoundState | None = None
    last_failed_round: QuizRoundState | None = None
    passed_sections: set[int] = field(default_factory=set)
    failed_sections: set[int] = field(default_factory=set)
    attempts_by_section: dict[int, list[QuizAttemptLog]] = field(default_factory=dict)
    asked_questions: list[str] = field(default_factory=list)
    updated_at: float = field(default_factory=time.monotonic)

    def start_round(
        self,
        *,
        scope: str,
        section_index: int,
        questions: list[MCQItem],
    ) -> QuizRoundState:
        rnd = QuizRoundState(
            round_id=uuid.uuid4().hex[:8],
            scope=scope,
            section_index=section_index,
            questions=questions,
        )
        if scope != "missed":
            seen = {_normalize_dedup_key(q) for q in self.asked_questions}
            for item in questions:
                k = _normalize_dedup_key(item.question)
                if k and k not in seen:
                    seen.add(k)
                    self.asked_questions.append(item.question)
            if len(self.asked_questions) > 40:
                self.asked_questions = self.asked_questions[-40:]
        self.active_round = rnd
        self.updated_at = time.monotonic()
        return rnd

    def record_attempt(self, section_index: int, attempt: QuizAttemptLog) -> None:
        self.attempts_by_section.setdefault(section_index, []).append(attempt)
        self.updated_at = time.monotonic()

    def finalize_active_round(self) -> tuple[bool, int, int, list[MCQItem]]:
        rnd = self.active_round
        if rnd is None:
            return (False, 0, 0, [])
        passed = rnd.passed
        if rnd.scope in ("section", "missed") and rnd.section_index > 0:
            if passed:
                self.passed_sections.add(rnd.section_index)
                self.failed_sections.discard(rnd.section_index)
                self.last_failed_round = None
            else:
                self.failed_sections.add(rnd.section_index)
                self.last_failed_round = rnd
        correct = rnd.correct_count
        total = rnd.total
        missed = list(rnd.missed_questions)
        self.active_round = None
        self.updated_at = time.monotonic()
        return (passed, correct, total, missed)


class ActiveQuizRegistry:
    """In-memory per-(user, deck) quiz tracker so state survives reconnects and backgrounding."""

    def __init__(self) -> None:
        self._store: dict[tuple[str, str], SessionQuizTracker] = {}

    def get_or_create(self, user_id: str, deck_id: str) -> SessionQuizTracker:
        self._prune()
        key = (user_id, deck_id)
        tracker = self._store.get(key)
        if tracker is None:
            tracker = SessionQuizTracker()
            self._store[key] = tracker
        tracker.updated_at = time.monotonic()
        return tracker

    def clear(self, user_id: str, deck_id: str) -> None:
        self._store.pop((user_id, deck_id), None)

    def _prune(self) -> None:
        now = time.monotonic()
        expired = [k for k, v in self._store.items() if (now - v.updated_at) > ROUND_TTL_SECONDS]
        for k in expired:
            self._store.pop(k, None)


quiz_registry = ActiveQuizRegistry()
