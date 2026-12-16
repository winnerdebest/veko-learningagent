import asyncio
import logging
import uuid

import pymupdf
from google import genai
from google.genai import types

from app.config import settings
from app.models import StudyDeck, StudyDeckDraft, StudySection

logger = logging.getLogger("veko.extract")

MAX_PROMPT_CHARS = 180_000     # handles large 50-150 page PDFs comfortably in Gemini Flash
MAX_SOURCE_CHARS = 250_000     # full searchable text kept on disk for lookup_pdf_section
MIN_TEXT_THRESHOLD = 120
HEDGE_DELAY_SECONDS = 3.5      # hedge with next fast model after 3.5s instead of waiting 10s
TOTAL_TIMEOUT_SECONDS = 75
VISION_MAX_IMAGE_DIM = 1400    # crisp handwriting/formulas while cutting vision payload 5x-8x
VISION_JPEG_QUALITY = 75
FAST_EXTRACTION_PRIORITY = (
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-4-hydrogen",
)


def optimize_image_for_vision(
    image_bytes: bytes,
    mime_type: str,
    max_dim: int = VISION_MAX_IMAGE_DIM,
    jpeg_quality: int = VISION_JPEG_QUALITY,
) -> tuple[bytes, str]:
    """Downscale oversized phone camera photos to <= max_dim pixels (ignoring EXIF DPI) for fast Gemini Vision."""
    if not image_bytes:
        return image_bytes, mime_type
    lower_mime = (mime_type or "").lower()
    ext = "png" if "png" in lower_mime else ("webp" if "webp" in lower_mime else "jpeg")
    try:
        src_pix = pymupdf.Pixmap(image_bytes)
        src_w, src_h = int(src_pix.width), int(src_pix.height)
        src_pix = None
        longest = max(src_w, src_h)
        if longest <= 0:
            return image_bytes, mime_type
        # Skip re-encoding already-small JPEGs
        if longest <= max_dim and ext == "jpeg" and len(image_bytes) <= 320_000:
            return image_bytes, "image/jpeg"

        scale = min(1.0, max_dim / float(longest))
        target_w = max(1, round(src_w * scale))
        target_h = max(1, round(src_h * scale))

        doc = pymupdf.open(stream=image_bytes, filetype=ext)
        try:
            if len(doc) == 0:
                return image_bytes, mime_type
            page = doc[0]
            rw = float(page.rect.width) or float(src_w)
            rh = float(page.rect.height) or float(src_h)
            pix = page.get_pixmap(
                matrix=pymupdf.Matrix(target_w / rw, target_h / rh),
                colorspace=pymupdf.csRGB,
                alpha=False,
            )
            out = pix.tobytes("jpeg", jpg_quality=jpeg_quality)
            if out and (longest > max_dim or len(out) < len(image_bytes)):
                return out, "image/jpeg"
            return image_bytes, mime_type
        finally:
            doc.close()
    except Exception as exc:
        logger.debug("Image resize skipped (%s): %s", mime_type, exc)
        return image_bytes, mime_type


def _build_extraction_prompt(page_count: int) -> str:
    if page_count <= 1:
        sec_range = "1 to 2"
        summary_range = "2 to 3"
        concept_range = "3 to 5"
        question_range = "3 to 4"
    elif page_count <= 3:
        sec_range = "2 to 4"
        summary_range = "3 to 4"
        concept_range = "4 to 7"
        question_range = "4 to 6"
    elif page_count <= 8:
        sec_range = "3 to 6"
        summary_range = "3 to 5"
        concept_range = "5 to 9"
        question_range = "5 to 8"
    elif page_count <= 25:
        sec_range = "6 to 12"
        summary_range = "3 to 5"
        concept_range = "6 to 12"
        question_range = "6 to 10"
    elif page_count <= 60:
        sec_range = "10 to 16"
        summary_range = "3 to 5"
        concept_range = "6 to 12"
        question_range = "6 to 10"
    else:
        sec_range = "12 to 20"
        summary_range = "3 to 5"
        concept_range = "6 to 12"
        question_range = "6 to 10"

    return f"""You are preparing material for Veko, a voice study buddy that talks students through their lecture notes out loud.
Read the {page_count}-page lecture notes, guide, or textbook and return a compact Study Deck.

- title: short and clear.
- summary: {summary_range} punchy takeaways.
- sections: break the material into {sec_range} bite-sized teachable chunks in the order a student should learn them (following real topic/sub-chapter boundaries). Each explanation is 2 to 4 sentences in plain, friendly English (how a smart friend would explain it), plus 2 to 4 exam-worthy key points.
- IMPORTANT for page_start and page_end: ALWAYS use the exact 1-based PDF page numbers from the `--- Page N ---` markers (between 1 and {page_count}). NEVER use printed textbook page numbers or Table of Contents page numbers!
- key_concepts: {concept_range} terms with 1-sentence definitions.
- questions: {question_range} check-your-understanding questions, easy to hard. They must sound natural spoken out loud (never "see figure 3" or multiple-choice letters). expected_answer is 1 to 2 sentences. hint nudges without spoiling. IDs are q1, q2, q3...

Stay faithful to the material. Be concise; do not pad.
"""


# Backwards-compatible default constant for tests/scripts
EXTRACTION_PROMPT = _build_extraction_prompt(10)


def extract_pdf_text(pdf_bytes: bytes) -> tuple[str, int]:
    """Extract selectable text and page count from a PDF using PyMuPDF."""
    try:
        doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    except Exception as exc:
        raise ValueError(f"Could not open PDF file: {exc}") from exc

    try:
        page_count = len(doc)
        if page_count == 0:
            raise ValueError("The uploaded PDF has 0 pages.")

        chunks: list[str] = []
        total_chars = 0
        for idx, page in enumerate(doc, start=1):
            page_text = (page.get_text("text") or "").strip()
            if not page_text:
                continue
            remaining = MAX_PROMPT_CHARS - total_chars
            if remaining <= 0:
                break
            snippet = (f"\n--- Page {idx} ---\n" + page_text)[:remaining]
            chunks.append(snippet)
            total_chars += len(snippet)

        return "".join(chunks).strip(), page_count
    finally:
        doc.close()


def _candidate_models() -> list[str]:
    configured = [
        m.strip()
        for m in [settings.extraction_model, *settings.extraction_fallback_models.split(",")]
        if m.strip()
    ]
    # Keep fast, reliable extraction models first even if older env vars list slow thinking models ahead of them
    ordered = [*FAST_EXTRACTION_PRIORITY, *configured]
    return list(dict.fromkeys(ordered))


def _thinking_config_for(model: str) -> types.ThinkingConfig | None:
    low = (model or "").lower()
    if "flash-lite" in low:
        return types.ThinkingConfig(thinking_level=types.ThinkingLevel.MINIMAL)
    if "hydrogen" in low or low.startswith("gemini-4"):
        return types.ThinkingConfig(thinking_level=types.ThinkingLevel.LOW)
    return None


async def _try_model(client: genai.Client, model: str, contents: list[object]) -> tuple[str, StudyDeckDraft]:
    cfg_kwargs: dict[str, object] = {
        "response_mime_type": "application/json",
        "response_schema": StudyDeckDraft,
        "temperature": 0.3,
    }
    thinking_cfg = _thinking_config_for(model)
    if thinking_cfg is not None:
        cfg_kwargs["thinking_config"] = thinking_cfg

    response = await client.aio.models.generate_content(
        model=model,
        contents=contents,
        config=types.GenerateContentConfig(**cfg_kwargs),
    )
    if not response or not response.text:
        raise RuntimeError(f"{model} returned an empty response")
    return model, StudyDeckDraft.model_validate_json(response.text)


async def _race_models(client: genai.Client, contents: list[object]) -> tuple[str, StudyDeckDraft]:
    """Hedged requests: start the primary model, and if it is slow or fails, start the next one.
    The first valid answer wins and everything else is cancelled."""
    models = _candidate_models()
    pending: set[asyncio.Task] = set()
    errors: list[str] = []
    next_idx = 0

    def launch_next() -> None:
        nonlocal next_idx
        if next_idx < len(models):
            pending.add(asyncio.create_task(_try_model(client, models[next_idx], contents)))
            next_idx += 1

    launch_next()
    loop = asyncio.get_running_loop()
    deadline = loop.time() + TOTAL_TIMEOUT_SECONDS

    try:
        while pending:
            remaining = deadline - loop.time()
            if remaining <= 0:
                break
            done, _ = await asyncio.wait(
                pending,
                timeout=min(HEDGE_DELAY_SECONDS, remaining),
                return_when=asyncio.FIRST_COMPLETED,
            )
            if not done:
                launch_next()  # primary is slow: hedge with the next model
                continue
            for task in done:
                pending.discard(task)
                try:
                    return task.result()
                except Exception as exc:
                    errors.append(str(exc)[:200])
                    logger.warning("Extraction model failed: %s", exc)
            if not pending:
                launch_next()  # everything in flight failed: move on immediately
    finally:
        for task in pending:
            task.cancel()

    raise RuntimeError("All extraction models failed or timed out: " + " | ".join(errors or ["timeout"]))


def _build_local_fallback_sections(pdf_bytes: bytes, page_count: int) -> list[StudySection]:
    """Build real sections locally from the PDF's TOC (or even page chunks) if all LLM models 503."""
    sections: list[StudySection] = []
    try:
        doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
        try:
            toc = doc.get_toc()  # list of [level, title, page_num]
            top = [(t.strip(), p) for lvl, t, p in toc if lvl <= 2 and 1 <= p <= page_count and t.strip()]
            if len(top) >= 3:
                step = max(1, len(top) // 16)
                picked = top[::step][:16]
                for idx, (title, p_start) in enumerate(picked):
                    p_end = (picked[idx + 1][1] - 1) if idx + 1 < len(picked) else page_count
                    p_end = max(p_start, p_end)
                    sections.append(
                        StudySection(
                            title=title,
                            explanation=f"Covers {title} (PDF pages {p_start}-{p_end}).",
                            page_start=p_start,
                            page_end=p_end,
                        )
                    )
                return sections
        finally:
            doc.close()
    except Exception:
        pass

    target = 4 if page_count <= 8 else (8 if page_count <= 25 else 12)
    chunk_size = max(1, (page_count + target - 1) // target)
    for start in range(1, page_count + 1, chunk_size):
        end = min(page_count, start + chunk_size - 1)
        sections.append(
            StudySection(
                title=f"Pages {start}-{end}" if start != end else f"Page {start}",
                explanation=f"Covers PDF pages {start} to {end}.",
                page_start=start,
                page_end=end,
            )
        )
    return sections


async def build_study_deck_from_pdf(pdf_bytes: bytes, filename: str) -> StudyDeck:
    """Parse PDF via PyMuPDF (multimodal fallback for scans) and build a StudyDeck."""
    if not settings.gemini_api_key or settings.gemini_api_key.startswith("your_"):
        raise RuntimeError(
            "GEMINI_API_KEY is not configured. Copy backend/.env.example to backend/.env and add your key."
        )

    extracted_text, page_count = extract_pdf_text(pdf_bytes)
    client = genai.Client(api_key=settings.gemini_api_key)

    prompt = _build_extraction_prompt(page_count)
    if len(extracted_text) >= MIN_TEXT_THRESHOLD:
        extraction_mode = "text"
        contents: list[object] = [
            prompt,
            f"Lecture material ({filename}, {page_count} pages):\n\n{extracted_text}",
        ]
    else:
        extraction_mode = "multimodal_pdf"
        contents = [
            prompt,
            types.Part.from_bytes(data=pdf_bytes, mime_type="application/pdf"),
        ]

    try:
        model_used, draft = await _race_models(client, contents)
    except RuntimeError:
        if not extracted_text:
            raise
        # Never leave the student with 0 parts: build real sections from PDF TOC or page chunks!
        logger.warning("Structured extraction failed; building local TOC/page sections so progress bar still works.")
        model_used = "local (PDF TOC fallback — Gemini 503)"
        draft = StudyDeckDraft(
            title=filename.rsplit(".", 1)[0],
            summary=["Gemini extraction models were temporarily busy (503), so Veko built the outline directly from your PDF."],
            sections=_build_local_fallback_sections(pdf_bytes, page_count),
        )

    for idx, q in enumerate(draft.questions, start=1):
        if not q.id:
            q.id = f"q{idx}"

    # Hard safety clamp so page_start/page_end never exceed actual PDF page_count
    for sec in draft.sections:
        if sec.page_start < 1 or sec.page_start > page_count:
            sec.page_start = 0
        if sec.page_end < 1 or sec.page_end > page_count:
            sec.page_end = sec.page_start
        elif sec.page_start and sec.page_end < sec.page_start:
            sec.page_end = sec.page_start

    return StudyDeck(
        deck_id=uuid.uuid4().hex[:10],
        filename=filename,
        source_pages=page_count,
        extraction_mode=extraction_mode,
        extraction_model=model_used,
        source_text=extracted_text[:MAX_SOURCE_CHARS],
        **draft.model_dump(),
    )


async def build_study_deck_from_image(
    image_bytes: bytes,
    filename: str,
    mime_type: str,
) -> StudyDeck:
    """Build a StudyDeck from a snapped photo of lecture slides, whiteboard, or handwritten notes."""
    if not settings.gemini_api_key or settings.gemini_api_key.startswith("your_"):
        raise RuntimeError(
            "GEMINI_API_KEY is not configured. Copy backend/.env.example to backend/.env and add your key."
        )

    client = genai.Client(api_key=settings.gemini_api_key)
    opt_bytes, opt_mime = await asyncio.to_thread(optimize_image_for_vision, image_bytes, mime_type)
    prompt = _build_extraction_prompt(1) + (
        "\nThis is a photo of lecture slides, a whiteboard, or handwritten notes. "
        "Read all visible text, formulas, and diagrams carefully and turn them into a clear Study Deck."
    )
    contents: list[object] = [
        prompt,
        types.Part.from_bytes(data=opt_bytes, mime_type=opt_mime),
    ]

    model_used, draft = await _race_models(client, contents)

    for idx, q in enumerate(draft.questions, start=1):
        if not q.id:
            q.id = f"q{idx}"
    for sec in draft.sections:
        sec.page_start = 1
        sec.page_end = 1

    synth_text = "\n".join(
        [f"# {draft.title}", *draft.summary]
        + [f"{s.title}: {s.explanation} {' '.join(s.key_points)}" for s in draft.sections]
    )

    return StudyDeck(
        deck_id=uuid.uuid4().hex[:10],
        filename=filename,
        source_pages=1,
        extraction_mode="image_slide",
        extraction_model=model_used,
        source_text=synth_text[:MAX_SOURCE_CHARS],
        **draft.model_dump(),
    )



def combine_images_to_pdf(images: list[tuple[bytes, str]]) -> bytes:
    """Combine multiple slide/note photos into a compact multi-page PDF for R2 storage & page rendering."""
    out_doc = pymupdf.open()
    try:
        for img_bytes, mime in images:
            opt_bytes, opt_mime = optimize_image_for_vision(img_bytes, mime)
            ext = "png" if "png" in opt_mime else ("webp" if "webp" in opt_mime else "jpeg")
            img_doc = pymupdf.open(stream=opt_bytes, filetype=ext)
            try:
                pdf_page_bytes = img_doc.convert_to_pdf()
                page_doc = pymupdf.open("pdf", pdf_page_bytes)
                try:
                    out_doc.insert_pdf(page_doc)
                finally:
                    page_doc.close()
            finally:
                img_doc.close()
        return out_doc.tobytes()
    finally:
        out_doc.close()


async def build_study_deck_from_images(
    images: list[tuple[bytes, str]],
    label: str = "notes_photos.pdf",
) -> StudyDeck:
    """Build a single StudyDeck from multiple snapped photos of notes or lecture slides."""
    if not images:
        raise ValueError("Please provide at least one image.")
    if len(images) == 1:
        return await build_study_deck_from_image(images[0][0], label, images[0][1])
    if not settings.gemini_api_key or settings.gemini_api_key.startswith("your_"):
        raise RuntimeError(
            "GEMINI_API_KEY is not configured. Copy backend/.env.example to backend/.env and add your key."
        )

    page_count = len(images)
    client = genai.Client(api_key=settings.gemini_api_key)
    opt_images = await asyncio.to_thread(
        lambda: [optimize_image_for_vision(img_bytes, mime) for img_bytes, mime in images]
    )
    prompt = _build_extraction_prompt(page_count) + (
        f"\nYou are given {page_count} consecutive photos of lecture slides, whiteboards, or handwritten notes "
        f"(Page 1 through Page {page_count}). Read all visible text, formulas, and diagrams carefully across all "
        "pages in order and combine them into one cohesive Study Deck with accurate 1-based page_start/page_end."
    )
    contents: list[object] = [prompt]
    for idx, (img_bytes, mime) in enumerate(opt_images, start=1):
        contents.append(f"--- Photo Page {idx} ---")
        contents.append(types.Part.from_bytes(data=img_bytes, mime_type=mime))

    model_used, draft = await _race_models(client, contents)

    for idx, q in enumerate(draft.questions, start=1):
        if not q.id:
            q.id = f"q{idx}"
    for sec in draft.sections:
        if sec.page_start < 1 or sec.page_start > page_count:
            sec.page_start = 1
        if sec.page_end < sec.page_start or sec.page_end > page_count:
            sec.page_end = sec.page_start

    synth_text = "\n".join(
        [f"# {draft.title}", *draft.summary]
        + [f"{s.title}: {s.explanation} {' '.join(s.key_points)}" for s in draft.sections]
    )

    return StudyDeck(
        deck_id=uuid.uuid4().hex[:10],
        filename=label,
        source_pages=page_count,
        extraction_mode="multi_image_notes",
        extraction_model=model_used,
        source_text=synth_text[:MAX_SOURCE_CHARS],
        **draft.model_dump(),
    )
