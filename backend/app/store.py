import json
from datetime import datetime, timezone
from pathlib import Path
from app.config import settings
from app.models import (
    DeckProgress,
    DeckSummary,
    SectionProgress,
    SectionStatus,
    StudentProfile,
    StudyDeck,
)


class DeckStore:
    """In-memory deck store backed by local JSON files for fast prototyping."""

    def __init__(self, data_dir: Path | None = None) -> None:
        self._data_dir = data_dir or settings.data_dir
        self._data_dir.mkdir(parents=True, exist_ok=True)
        self._decks: dict[str, StudyDeck] = {}
        self._load_existing()

    def _load_existing(self) -> None:
        for path in sorted(self._data_dir.glob("*.json")):
            if path.name.endswith(".progress.json"):
                continue
            try:
                raw = json.loads(path.read_text(encoding="utf-8"))
                deck = StudyDeck.model_validate(raw)
                self._decks[deck.deck_id] = deck
            except Exception:
                # Skip corrupt local dev files rather than crashing startup
                continue

    def save(self, deck: StudyDeck, pdf_bytes: bytes | None = None) -> StudyDeck:
        self._decks[deck.deck_id] = deck
        file_path = self._data_dir / f"{deck.deck_id}.json"
        file_path.write_text(deck.model_dump_json(indent=2), encoding="utf-8")
        if pdf_bytes:
            (self._data_dir / f"{deck.deck_id}.pdf").write_bytes(pdf_bytes)
        return deck

    def get_pdf_path(self, deck_id: str) -> Path | None:
        pdf_path = self._data_dir / f"{deck_id}.pdf"
        return pdf_path if pdf_path.exists() else None

    def get(self, deck_id: str) -> StudyDeck | None:
        return self._decks.get(deck_id)

    def list_summaries(self) -> list[DeckSummary]:
        ordered = sorted(
            self._decks.values(),
            key=lambda d: d.created_at,
            reverse=True,
        )
        return [
            DeckSummary(
                deck_id=d.deck_id,
                title=d.title,
                filename=d.filename,
                source_pages=d.source_pages,
                section_count=len(d.sections),
                question_count=len(d.questions),
                created_at=d.created_at,
            )
            for d in ordered
        ]

    def delete(self, deck_id: str) -> bool:
        existed = deck_id in self._decks
        self._decks.pop(deck_id, None)
        for suffix in (".json", ".pdf", ".progress.json"):
            file_path = self._data_dir / f"{deck_id}{suffix}"
            if file_path.exists():
                file_path.unlink()
        return existed

    def _progress_path(self, deck_id: str) -> Path:
        return self._data_dir / f"{deck_id}.progress.json"

    def _default_progress(self, deck: StudyDeck) -> DeckProgress:
        sections = [
            SectionProgress(
                index=i,
                title=s.title,
                page_start=s.page_start,
                page_end=s.page_end,
                status=SectionStatus.NOT_STARTED,
            )
            for i, s in enumerate(deck.sections, start=1)
        ]
        return DeckProgress(
            deck_id=deck.deck_id,
            current_section=0,
            total_sections=len(sections),
            completion_pct=0,
            sections=sections,
        )

    def get_progress(self, deck: StudyDeck) -> DeckProgress:
        path = self._progress_path(deck.deck_id)
        if path.exists():
            try:
                return DeckProgress.model_validate_json(path.read_text(encoding="utf-8"))
            except Exception:
                pass
        return self._default_progress(deck)

    def update_progress(
        self,
        deck: StudyDeck,
        current_section_index: int | None = None,
        mark_section_index: int | None = None,
        mark_status: str | None = None,
    ) -> DeckProgress:
        progress = self.get_progress(deck)
        if not progress.sections and deck.sections:
            progress = self._default_progress(deck)

        valid_statuses = {s.value: s for s in SectionStatus}
        by_idx = {s.index: s for s in progress.sections}

        if mark_section_index and mark_section_index in by_idx and mark_status in valid_statuses:
            by_idx[mark_section_index].status = valid_statuses[mark_status]

        if current_section_index and current_section_index in by_idx:
            # If moving away from a previous in_progress section without an explicit mark, mark it covered
            prev = progress.current_section
            if (
                prev
                and prev != current_section_index
                and prev in by_idx
                and by_idx[prev].status == SectionStatus.IN_PROGRESS
                and mark_section_index != prev
            ):
                by_idx[prev].status = SectionStatus.COVERED

            progress.current_section = current_section_index
            if by_idx[current_section_index].status == SectionStatus.NOT_STARTED:
                by_idx[current_section_index].status = SectionStatus.IN_PROGRESS

        done_states = {SectionStatus.COVERED, SectionStatus.MASTERED, SectionStatus.SKIPPED}
        done_count = sum(1 for s in progress.sections if s.status in done_states)
        progress.total_sections = len(progress.sections)
        progress.completion_pct = (
            round((done_count / progress.total_sections) * 100)
            if progress.total_sections > 0
            else 0
        )
        progress.updated_at = datetime.now(timezone.utc)
        self._progress_path(deck.deck_id).write_text(progress.model_dump_json(indent=2), encoding="utf-8")
        return progress

    def reset_progress(self, deck: StudyDeck) -> DeckProgress:
        path = self._progress_path(deck.deck_id)
        if path.exists():
            path.unlink()
        return self._default_progress(deck)

    def search_deck_text(self, deck_id: str, query: str, max_chars: int = 3500) -> str:
        """Return the most relevant page snippets from a deck's full source_text."""
        deck = self._decks.get(deck_id)
        if not deck or not deck.source_text:
            return "No raw PDF text available for this deck."

        pages = deck.source_text.split("--- Page ")
        terms = [t.lower() for t in query.split() if len(t) > 2]
        if not terms:
            return deck.source_text[:max_chars]

        scored: list[tuple[int, str]] = []
        for chunk in pages:
            chunk = chunk.strip()
            if not chunk:
                continue
            low = chunk.lower()
            hits = sum(low.count(term) for term in terms)
            if hits > 0:
                scored.append((hits, f"--- Page {chunk}"))

        if not scored:
            return f"No exact match for '{query}'. Outline topics: " + ", ".join(
                s.title for s in deck.sections
            )

        scored.sort(key=lambda item: item[0], reverse=True)
        out: list[str] = []
        used = 0
        for _, snippet in scored[:4]:
            piece = snippet[: max_chars - used]
            out.append(piece)
            used += len(piece)
            if used >= max_chars:
                break
        return "\n\n".join(out)


class ProfileStore:
    """Persists the student's profile locally so Veko remembers who they are across sessions."""

    def __init__(self, path: Path | None = None) -> None:
        self._path = path or (settings.data_dir.parent / "student_profile.json")
        self._path.parent.mkdir(parents=True, exist_ok=True)
        self._profile = self._load()

    def _load(self) -> StudentProfile:
        if self._path.exists():
            try:
                return StudentProfile.model_validate_json(self._path.read_text(encoding="utf-8"))
            except Exception:
                pass
        return StudentProfile()

    def get(self) -> StudentProfile:
        return self._profile

    def update(self, **kwargs: str) -> StudentProfile:
        data = self._profile.model_dump()
        for k, v in kwargs.items():
            if k in data and v is not None and str(v).strip():
                data[k] = str(v).strip()
        self._profile = StudentProfile.model_validate(data)
        self._path.write_text(self._profile.model_dump_json(indent=2), encoding="utf-8")
        return self._profile

    def reset(self) -> StudentProfile:
        self._profile = StudentProfile()
        if self._path.exists():
            self._path.unlink()
        return self._profile


deck_store = DeckStore()
profile_store = ProfileStore()
