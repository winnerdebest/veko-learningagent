import json
import mimetypes
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, sessionmaker

from app.auth import DEFAULT_DEV_USER_ID
from app.db import (
    CrashReportRow,
    DeckProgressRow,
    DeckRow,
    LlmUsageRow,
    McqCacheRow,
    PaywallEventRow,
    SectionSessionRow,
    SessionLocal,
    SubscriptionEventRow,
    UserPushTokenRow,
    UserRow,
    UserSubscriptionRow,
    VoiceUsageRow,
    build_engine,
    init_db,
)
from app.models import (
    DeckProgress,
    DeckSummary,
    KeyConcept,
    QuizAttemptLog,
    QuizQuestion,
    SectionProgress,
    SectionSessionReport,
    SectionStatus,
    StudentProfile,
    StudyDeck,
    StudySection,
    TranscriptTurn,
    UserOut,
)
from app.services.storage import StorageService, storage_service


def _row_to_user_out(row: UserRow) -> UserOut:
    return UserOut(
        id=row.id,
        email=row.email,
        is_guest=row.is_guest,
        name=row.name,
        country=row.country,
        exam_system=row.exam_system,
        education_level=row.education_level,
        department=row.department,
        default_vibe=row.default_vibe,
        study_struggle=row.study_struggle,
        next_exam_date=row.next_exam_date,
        exam_anxiety=row.exam_anxiety,
        prior_familiarity=row.prior_familiarity,
        exam_timing=row.exam_timing,
        notes=row.notes,
        theme_preference=row.theme_preference,
        onboarding_completed=row.onboarding_completed,
        created_at=row.created_at,
    )


def _row_to_student_profile(row: UserRow) -> StudentProfile:
    return StudentProfile(
        name=row.name,
        country=row.country,
        exam_system=row.exam_system,
        education_level=row.education_level,
        department=row.department,
        default_vibe=row.default_vibe,
        study_struggle=row.study_struggle,
        next_exam_date=row.next_exam_date,
        exam_anxiety=row.exam_anxiety,
        prior_familiarity=row.prior_familiarity,
        exam_timing=row.exam_timing,
        notes=row.notes,
        theme_preference=row.theme_preference,
        onboarding_completed=row.onboarding_completed,
    )


def _row_to_deck(row: DeckRow) -> StudyDeck:
    return StudyDeck(
        deck_id=row.id,
        user_id=row.user_id,
        title=row.title,
        filename=row.filename,
        source_pages=row.source_pages,
        extraction_mode=row.extraction_mode,
        extraction_model=row.extraction_model,
        summary=json.loads(row.summary_json or "[]"),
        sections=[StudySection.model_validate(s) for s in json.loads(row.sections_json or "[]")],
        key_concepts=[KeyConcept.model_validate(c) for c in json.loads(row.key_concepts_json or "[]")],
        questions=[QuizQuestion.model_validate(q) for q in json.loads(row.questions_json or "[]")],
        source_text=row.source_text or "",
        file_key=row.file_key,
        file_mime=row.file_mime,
        created_at=row.created_at,
    )


class UserStore:
    """Multi-user account & onboarding store backed by Postgres (or local SQLite)."""

    def __init__(self, session_factory: Callable[[], Session] = SessionLocal) -> None:
        self._session_factory = session_factory

    def ensure_user(self, user_id: str) -> UserOut:
        with self._session_factory() as db:
            row = db.get(UserRow, user_id)
            if row is None:
                row = UserRow(id=user_id, is_guest=True)
                db.add(row)
                db.commit()
                db.refresh(row)
            return _row_to_user_out(row)

    def create_guest(self) -> UserOut:
        user_id = uuid.uuid4().hex
        with self._session_factory() as db:
            row = UserRow(id=user_id, is_guest=True)
            db.add(row)
            db.commit()
            db.refresh(row)
            return _row_to_user_out(row)

    def get(self, user_id: str) -> UserOut | None:
        with self._session_factory() as db:
            row = db.get(UserRow, user_id)
            return _row_to_user_out(row) if row else None

    def get_by_email(self, email: str) -> UserRow | None:
        clean = email.strip().lower()
        with self._session_factory() as db:
            return db.scalar(select(UserRow).where(UserRow.email == clean))

    def register(
        self,
        email: str,
        password_hash: str,
        name: str = "",
        upgrade_user_id: str | None = None,
    ) -> UserOut:
        clean = email.strip().lower()
        with self._session_factory() as db:
            existing = db.scalar(select(UserRow).where(UserRow.email == clean))
            if existing is not None:
                raise ValueError("An account with this email already exists.")

            row: UserRow | None = None
            if upgrade_user_id:
                candidate = db.get(UserRow, upgrade_user_id)
                if candidate and candidate.is_guest and not candidate.email:
                    row = candidate

            if row is None:
                row = UserRow(id=uuid.uuid4().hex)
                db.add(row)

            row.email = clean
            row.password_hash = password_hash
            row.is_guest = False
            if name.strip():
                row.name = name.strip()
            row.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(row)
            return _row_to_user_out(row)

    def upsert_oauth_user(self, email: str, name: str = "") -> UserOut:
        clean = email.strip().lower()
        with self._session_factory() as db:
            row = db.scalar(select(UserRow).where(UserRow.email == clean))
            if row is None:
                row = UserRow(
                    id=uuid.uuid4().hex,
                    email=clean,
                    is_guest=False,
                    name=name.strip(),
                )
                db.add(row)
            else:
                row.is_guest = False
                if name.strip() and not (row.name or "").strip():
                    row.name = name.strip()
            row.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(row)
            return _row_to_user_out(row)

    def upsert_apple_user(
        self,
        apple_sub: str,
        email: str | None = None,
        name: str = "",
    ) -> UserOut:
        clean_sub = apple_sub.strip()
        clean_email = email.strip().lower() if email and email.strip() else None
        clean_name = name.strip()
        with self._session_factory() as db:
            row = db.scalar(select(UserRow).where(UserRow.apple_sub == clean_sub))
            if row is None and clean_email:
                row = db.scalar(select(UserRow).where(UserRow.email == clean_email))
                if row is not None:
                    row.apple_sub = clean_sub
            if row is None:
                row = UserRow(
                    id=uuid.uuid4().hex,
                    email=clean_email or f"{clean_sub}@apple.veko.local",
                    apple_sub=clean_sub,
                    is_guest=False,
                    name=clean_name,
                )
                db.add(row)
            else:
                row.is_guest = False
                if clean_email and not (row.email or "").strip():
                    row.email = clean_email
                if clean_name and not (row.name or "").strip():
                    row.name = clean_name
            row.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(row)
            return _row_to_user_out(row)

    def update_fields(self, user_id: str, **kwargs) -> UserOut:
        allowed = {
            "name",
            "country",
            "exam_system",
            "education_level",
            "department",
            "default_vibe",
            "study_struggle",
            "next_exam_date",
            "exam_anxiety",
            "prior_familiarity",
            "exam_timing",
            "notes",
            "theme_preference",
            "onboarding_completed",
        }
        clearable_optional = {"country", "exam_system", "education_level", "next_exam_date"}
        with self._session_factory() as db:
            row = db.get(UserRow, user_id)
            if row is None:
                row = UserRow(id=user_id, is_guest=True)
                db.add(row)
            for k, v in kwargs.items():
                if k not in allowed or v is None:
                    continue
                if isinstance(v, bool):
                    setattr(row, k, v)
                else:
                    val = str(v).strip()
                    if val or k in clearable_optional:
                        setattr(row, k, val)
            row.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(row)
            return _row_to_user_out(row)

    def get_profile(self, user_id: str = DEFAULT_DEV_USER_ID) -> StudentProfile:
        with self._session_factory() as db:
            row = db.get(UserRow, user_id)
            if row is None:
                return StudentProfile()
            return _row_to_student_profile(row)

    def update_profile(self, user_id: str = DEFAULT_DEV_USER_ID, **kwargs) -> StudentProfile:
        user = self.update_fields(user_id, **kwargs)
        return StudentProfile(**user.model_dump(include=set(StudentProfile.model_fields.keys())))

    def reset_profile(self, user_id: str = DEFAULT_DEV_USER_ID) -> StudentProfile:
        with self._session_factory() as db:
            row = db.get(UserRow, user_id)
            if row is not None:
                row.name = ""
                row.country = ""
                row.exam_system = ""
                row.education_level = ""
                row.department = ""
                row.default_vibe = "chill"
                row.study_struggle = ""
                row.next_exam_date = ""
                row.exam_anxiety = ""
                row.prior_familiarity = ""
                row.exam_timing = ""
                row.notes = ""
                row.onboarding_completed = False
                row.updated_at = datetime.now(timezone.utc)
                db.commit()
        return StudentProfile()

    def delete_user(
        self,
        user_id: str,
        storage: StorageService | None = None,
    ) -> bool:
        """Permanently delete a user and all associated data & uploaded files (Apple 5.1.1(v))."""
        store = storage or storage_service
        file_keys: list[str] = []
        with self._session_factory() as db:
            row = db.get(UserRow, user_id)
            if row is None:
                return False
            decks = db.scalars(select(DeckRow).where(DeckRow.user_id == user_id)).all()
            file_keys = [d.file_key for d in decks if d.file_key]
            deck_ids = [d.id for d in decks]

            if deck_ids:
                db.execute(delete(McqCacheRow).where(McqCacheRow.deck_id.in_(deck_ids)))
            db.execute(delete(UserPushTokenRow).where(UserPushTokenRow.user_id == user_id))
            db.execute(delete(SectionSessionRow).where(SectionSessionRow.user_id == user_id))
            db.execute(delete(DeckProgressRow).where(DeckProgressRow.user_id == user_id))
            db.execute(delete(DeckRow).where(DeckRow.user_id == user_id))
            db.execute(delete(VoiceUsageRow).where(VoiceUsageRow.user_id == user_id))
            db.execute(delete(LlmUsageRow).where(LlmUsageRow.user_id == user_id))
            db.execute(delete(UserSubscriptionRow).where(UserSubscriptionRow.user_id == user_id))
            db.execute(delete(PaywallEventRow).where(PaywallEventRow.user_id == user_id))
            db.execute(delete(SubscriptionEventRow).where(SubscriptionEventRow.user_id == user_id))
            db.execute(delete(CrashReportRow).where(CrashReportRow.user_id == user_id))
            db.delete(row)
            db.commit()

        for key in file_keys:
            try:
                store.delete_object(key)
            except Exception:
                pass
        return True


class DeckStore:
    """Multi-user deck & progress store backed by Postgres/SQLite + Cloudflare R2."""

    def __init__(
        self,
        data_dir: Path | None = None,
        session_factory: Callable[[], Session] | None = None,
        storage: StorageService | None = None,
    ) -> None:
        if session_factory is not None:
            self._session_factory = session_factory
            self._storage = storage or storage_service
        elif data_dir is not None:
            # Isolated SQLite + local storage for unit tests passing tmp_path
            data_dir.mkdir(parents=True, exist_ok=True)
            test_engine = build_engine(f"sqlite:///{(data_dir / 'test_veko.db').as_posix()}")
            init_db(test_engine)
            self._session_factory = sessionmaker(
                bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False
            )
            self._storage = storage or StorageService(local_dir=data_dir / "uploads", force_local=True)
        else:
            self._session_factory = SessionLocal
            self._storage = storage or storage_service

    def _ensure_owner(self, db: Session, user_id: str) -> None:
        if db.get(UserRow, user_id) is None:
            db.add(UserRow(id=user_id, is_guest=True))
            db.flush()

    def upload_stored_file(self, file_key: str, raw_bytes: bytes, content_type: str) -> None:
        self._storage.upload_bytes(file_key, raw_bytes, content_type=content_type)

    def save(
        self,
        deck: StudyDeck,
        pdf_bytes: bytes | None = None,
        user_id: str = DEFAULT_DEV_USER_ID,
        file_bytes: bytes | None = None,
        file_mime: str | None = None,
        defer_storage_upload: bool = False,
        has_stored_file: bool = False,
        content_hash: str | None = None,
    ) -> StudyDeck:
        owner_id = user_id or deck.user_id or DEFAULT_DEV_USER_ID
        raw_bytes = file_bytes if file_bytes is not None else pdf_bytes
        mime = file_mime or ("application/pdf" if pdf_bytes is not None else None)
        file_key = deck.file_key

        if raw_bytes or has_stored_file:
            ext = Path(deck.filename).suffix.lower()
            if not ext and mime:
                ext = mimetypes.guess_extension(mime) or ""
            if not ext:
                ext = ".pdf" if mime == "application/pdf" else ".bin"
            file_key = f"uploads/{owner_id}/{deck.deck_id}{ext}"
            if raw_bytes and not defer_storage_upload:
                self._storage.upload_bytes(file_key, raw_bytes, content_type=mime or "application/octet-stream")

        with self._session_factory() as db:
            self._ensure_owner(db, owner_id)
            row = db.get(DeckRow, deck.deck_id)
            if row is None:
                row = DeckRow(id=deck.deck_id, user_id=owner_id)
                db.add(row)
            row.user_id = owner_id
            row.title = deck.title
            row.filename = deck.filename
            row.source_pages = deck.source_pages
            row.extraction_mode = deck.extraction_mode
            row.extraction_model = deck.extraction_model
            row.summary_json = json.dumps(deck.summary)
            row.sections_json = json.dumps([s.model_dump() for s in deck.sections])
            row.key_concepts_json = json.dumps([c.model_dump() for c in deck.key_concepts])
            row.questions_json = json.dumps([q.model_dump() for q in deck.questions])
            row.source_text = deck.source_text
            if file_key:
                row.file_key = file_key
            if mime:
                row.file_mime = mime
            if content_hash:
                row.content_hash = content_hash[:64]
            row.created_at = deck.created_at
            db.commit()
            db.refresh(row)
            return _row_to_deck(row)

    def find_by_content_hash(self, user_id: str, content_hash: str) -> StudyDeck | None:
        """Strictly per-user SHA-256 upload lookup so re-uploads cost 0 tokens without cross-user leakage."""
        clean_uid = (user_id or "").strip()
        clean_hash = (content_hash or "").strip()[:64]
        if not clean_uid or not clean_hash:
            return None
        with self._session_factory() as db:
            row = db.scalar(
                select(DeckRow)
                .where(DeckRow.user_id == clean_uid, DeckRow.content_hash == clean_hash)
                .order_by(DeckRow.created_at.desc())
                .limit(1)
            )
            return _row_to_deck(row) if row is not None else None

    def get(self, deck_id: str, user_id: str | None = None) -> StudyDeck | None:
        with self._session_factory() as db:
            row = db.get(DeckRow, deck_id)
            if row is None:
                return None
            if user_id and row.user_id != user_id:
                return None
            return _row_to_deck(row)

    def get_file_bytes(self, deck_id: str, user_id: str | None = None) -> tuple[bytes, str] | None:
        with self._session_factory() as db:
            row = db.get(DeckRow, deck_id)
            if row is None:
                return None
            if user_id and row.user_id != user_id:
                return None
            if not row.file_key:
                return None
            data = self._storage.download_bytes(row.file_key)
            if data is None:
                return None
            return data, (row.file_mime or "application/pdf")

    def list_summaries(self, user_id: str | None = None) -> list[DeckSummary]:
        with self._session_factory() as db:
            stmt = select(DeckRow).order_by(DeckRow.created_at.desc())
            if user_id:
                stmt = stmt.where(DeckRow.user_id == user_id)
            rows = db.scalars(stmt).all()
            deck_ids = [r.id for r in rows]
            prog_map: dict[str, DeckProgressRow] = {}
            if deck_ids:
                for p in db.scalars(
                    select(DeckProgressRow).where(DeckProgressRow.deck_id.in_(deck_ids))
                ).all():
                    prog_map[p.deck_id] = p
            return [
                DeckSummary(
                    deck_id=r.id,
                    title=r.title,
                    filename=r.filename,
                    source_pages=r.source_pages,
                    section_count=len(json.loads(r.sections_json or "[]")),
                    question_count=len(json.loads(r.questions_json or "[]")),
                    completion_pct=int(prog_map[r.id].completion_pct) if r.id in prog_map else 0,
                    current_section=int(prog_map[r.id].current_section) if r.id in prog_map else 0,
                    created_at=r.created_at,
                )
                for r in rows
            ]

    def count_all(self) -> int:
        with self._session_factory() as db:
            return len(db.scalars(select(DeckRow.id)).all())

    def rename(self, deck_id: str, title: str, user_id: str | None = None) -> StudyDeck | None:
        cleaned = title.strip()[:160]
        if not cleaned:
            return None
        with self._session_factory() as db:
            row = db.get(DeckRow, deck_id)
            if row is None:
                return None
            if user_id and row.user_id != user_id:
                return None
            row.title = cleaned
            db.commit()
            db.refresh(row)
            return _row_to_deck(row)

    def delete(self, deck_id: str, user_id: str | None = None) -> bool:
        with self._session_factory() as db:
            row = db.get(DeckRow, deck_id)
            if row is None:
                return False
            if user_id and row.user_id != user_id:
                return False
            file_key = row.file_key
            # Remove progress & cached MCQs explicitly for SQLite setups where FK cascade may not be enabled
            db.execute(delete(McqCacheRow).where(McqCacheRow.deck_id == deck_id))
            prog = db.scalar(select(DeckProgressRow).where(DeckProgressRow.deck_id == deck_id))
            if prog is not None:
                db.delete(prog)
            db.delete(row)
            db.commit()
        if file_key:
            self._storage.delete_object(file_key)
        return True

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
        with self._session_factory() as db:
            row = db.scalar(select(DeckProgressRow).where(DeckProgressRow.deck_id == deck.deck_id))
            if row is None:
                return self._default_progress(deck)
            try:
                sections = [SectionProgress.model_validate(s) for s in json.loads(row.sections_json or "[]")]
                return DeckProgress(
                    deck_id=row.deck_id,
                    current_section=row.current_section,
                    total_sections=row.total_sections,
                    completion_pct=row.completion_pct,
                    sections=sections,
                    updated_at=row.updated_at,
                )
            except Exception:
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

        owner_id = deck.user_id or DEFAULT_DEV_USER_ID
        with self._session_factory() as db:
            self._ensure_owner(db, owner_id)
            row = db.scalar(select(DeckProgressRow).where(DeckProgressRow.deck_id == deck.deck_id))
            if row is None:
                row = DeckProgressRow(deck_id=deck.deck_id, user_id=owner_id)
                db.add(row)
            row.current_section = progress.current_section
            row.total_sections = progress.total_sections
            row.completion_pct = progress.completion_pct
            row.sections_json = json.dumps([s.model_dump(mode="json") for s in progress.sections])
            row.updated_at = progress.updated_at
            db.commit()

        return progress

    def reset_progress(self, deck: StudyDeck) -> DeckProgress:
        with self._session_factory() as db:
            row = db.scalar(select(DeckProgressRow).where(DeckProgressRow.deck_id == deck.deck_id))
            if row is not None:
                db.delete(row)
                db.commit()
        return self._default_progress(deck)

    def search_deck_text(self, deck_id: str, query: str, max_chars: int = 3500) -> str:
        """Return the most relevant page snippets from a deck's full source_text."""
        deck = self.get(deck_id)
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
    """Backwards-compatible facade delegating to UserStore for a given user_id."""

    def __init__(self, users: UserStore) -> None:
        self._users = users

    def get(self, user_id: str = DEFAULT_DEV_USER_ID) -> StudentProfile:
        return self._users.get_profile(user_id)

    def update(self, user_id: str = DEFAULT_DEV_USER_ID, **kwargs) -> StudentProfile:
        return self._users.update_profile(user_id, **kwargs)

    def reset(self, user_id: str = DEFAULT_DEV_USER_ID) -> StudentProfile:
        return self._users.reset_profile(user_id)


class SectionSessionStore:
    """Stores per-section AI Coach Overviews & saved manuscripts."""

    def __init__(self, session_factory: Callable[[], Session] = SessionLocal) -> None:
        self._session_factory = session_factory

    @staticmethod
    def _row_to_report(row: SectionSessionRow) -> SectionSessionReport:
        return SectionSessionReport(
            id=row.id,
            deck_id=row.deck_id,
            section_index=row.section_index,
            section_title=row.section_title,
            vibe=row.vibe,
            duration_seconds=row.duration_seconds,
            overview=row.overview,
            what_went_right=json.loads(row.what_went_right_json or "[]"),
            what_went_wrong=json.loads(row.what_went_wrong_json or "[]"),
            patterns_noticed=json.loads(row.patterns_noticed_json or "[]"),
            focus_next=json.loads(row.focus_next_json or "[]"),
            transcript=[
                TranscriptTurn.model_validate(t)
                for t in json.loads(row.transcript_json or "[]")
            ],
            quiz_log=[
                QuizAttemptLog.model_validate(q)
                for q in json.loads(getattr(row, "quiz_log_json", "[]") or "[]")
            ],
            updated_at=row.updated_at,
        )

    def save_report(
        self,
        *,
        user_id: str,
        deck_id: str,
        section_index: int,
        section_title: str,
        vibe: str,
        duration_seconds: int,
        overview: str,
        what_went_right: list[str],
        what_went_wrong: list[str],
        patterns_noticed: list[str],
        focus_next: list[str],
        transcript: list[TranscriptTurn],
        quiz_log: list[QuizAttemptLog] | None = None,
    ) -> SectionSessionReport:
        with self._session_factory() as db:
            row = db.scalar(
                select(SectionSessionRow).where(
                    SectionSessionRow.user_id == user_id,
                    SectionSessionRow.deck_id == deck_id,
                    SectionSessionRow.section_index == section_index,
                )
            )
            if row is None:
                row = SectionSessionRow(
                    id=uuid.uuid4().hex,
                    user_id=user_id,
                    deck_id=deck_id,
                    section_index=section_index,
                )
                db.add(row)
            row.section_title = section_title
            row.vibe = vibe
            row.duration_seconds = duration_seconds
            row.overview = overview
            row.what_went_right_json = json.dumps(what_went_right)
            row.what_went_wrong_json = json.dumps(what_went_wrong)
            row.patterns_noticed_json = json.dumps(patterns_noticed)
            row.focus_next_json = json.dumps(focus_next)
            row.transcript_json = json.dumps([t.model_dump() for t in transcript])
            row.quiz_log_json = json.dumps([q.model_dump() for q in (quiz_log or [])])
            row.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(row)
            return self._row_to_report(row)

    def save_session_activity(
        self,
        *,
        user_id: str,
        deck_id: str,
        section_index: int,
        section_title: str,
        vibe: str,
        duration_seconds: int,
        transcript: list[TranscriptTurn] | None = None,
        quiz_log: list[QuizAttemptLog] | None = None,
    ) -> SectionSessionReport:
        """Persist raw quiz attempts & transcript without generating/overwriting Coach Review."""
        incoming_quiz = list(quiz_log or [])
        incoming_turns = list(transcript or [])
        with self._session_factory() as db:
            row = db.scalar(
                select(SectionSessionRow).where(
                    SectionSessionRow.user_id == user_id,
                    SectionSessionRow.deck_id == deck_id,
                    SectionSessionRow.section_index == section_index,
                )
            )
            if row is None:
                row = SectionSessionRow(
                    id=uuid.uuid4().hex,
                    user_id=user_id,
                    deck_id=deck_id,
                    section_index=section_index,
                    overview="",
                    what_went_right_json="[]",
                    what_went_wrong_json="[]",
                    patterns_noticed_json="[]",
                    focus_next_json="[]",
                )
                db.add(row)
                existing_quiz: list[dict] = []
            else:
                try:
                    existing_quiz = json.loads(getattr(row, "quiz_log_json", "[]") or "[]")
                except Exception:
                    existing_quiz = []

            # Merge quiz attempts while preserving existing order and deduplicating by question_id
            seen_qids = {
                str(item.get("question_id", ""))
                for item in existing_quiz
                if isinstance(item, dict) and item.get("question_id")
            }
            merged_quiz = list(existing_quiz)
            for attempt in incoming_quiz:
                dumped = attempt.model_dump()
                qid = str(dumped.get("question_id", ""))
                if qid and qid in seen_qids:
                    continue
                if qid:
                    seen_qids.add(qid)
                merged_quiz.append(dumped)

            row.section_title = section_title or row.section_title
            row.vibe = vibe or row.vibe
            row.duration_seconds = max(row.duration_seconds or 0, max(0, duration_seconds))
            if incoming_turns:
                row.transcript_json = json.dumps([t.model_dump() for t in incoming_turns])
            row.quiz_log_json = json.dumps(merged_quiz)
            row.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(row)
            return self._row_to_report(row)

    def list_for_deck(self, user_id: str, deck_id: str) -> list[SectionSessionReport]:
        with self._session_factory() as db:
            rows = db.scalars(
                select(SectionSessionRow)
                .where(
                    SectionSessionRow.user_id == user_id,
                    SectionSessionRow.deck_id == deck_id,
                )
                .order_by(SectionSessionRow.section_index.asc())
            ).all()
            return [self._row_to_report(r) for r in rows]


init_db()
user_store = UserStore()
deck_store = DeckStore()
profile_store = ProfileStore(user_store)
section_session_store = SectionSessionStore()
