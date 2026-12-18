from datetime import datetime, timezone
from enum import Enum
from pydantic import BaseModel, Field


class TutorVibe(str, Enum):
    CHILL = "chill"
    SAVAGE = "savage"
    BRAINROT = "brainrot"


class SessionMode(str, Enum):
    STUDY = "study"  # unified voice study session with built-in objective quiz rounds


class KeyConcept(BaseModel):
    term: str = Field(..., description="Core concept or term from the lecture.")
    definition: str = Field(..., description="Short, plain-English 1-sentence definition.")


class StudySection(BaseModel):
    title: str = Field(..., description="Short name of this section or topic of the material.")
    explanation: str = Field(
        ...,
        description="2-4 sentence plain-English explanation of this section, the way a smart friend would explain it.",
    )
    key_points: list[str] = Field(
        default_factory=list,
        description="2-4 must-know facts from this section that are likely to show up on an exam.",
    )
    page_start: int = Field(default=0, description="1-based starting page number in the PDF (0 if unknown).")
    page_end: int = Field(default=0, description="1-based ending page number in the PDF (0 if unknown).")


class QuizQuestion(BaseModel):
    id: str = Field(..., description="Short ID such as q1, q2, q3.")
    topic: str = Field(..., description="Sub-topic or section this question covers.")
    question: str = Field(
        ...,
        description="Spoken-friendly quiz question that sounds natural when read out loud.",
    )
    expected_answer: str = Field(
        ...,
        description="Concise core answer the student should hit (1-2 sentences).",
    )
    hint: str = Field(
        ...,
        description="Helpful nudge that guides the student without giving away the answer.",
    )
    difficulty: str = Field(
        default="medium",
        description="One of: easy, medium, hard.",
    )
    options: list[str] = Field(
        default_factory=list,
        description="Optional 4 multiple-choice options when pre-generated.",
    )
    correct_index: int | None = Field(
        default=None,
        description="0-based index of the correct option when options are present.",
    )


class StudyDeckDraft(BaseModel):
    """Structured output schema returned directly by Gemini."""

    title: str = Field(..., description="Short, clear title for the study deck.")
    summary: list[str] = Field(
        ...,
        description="3 to 5 punchy takeaways summarizing the material.",
    )
    sections: list[StudySection] = Field(
        default_factory=list,
        description="The material broken into bite-sized teachable sections scaled to the PDF length, in learning order.",
    )
    key_concepts: list[KeyConcept] = Field(
        default_factory=list,
        description="5 to 10 high-yield terms and 1-sentence definitions.",
    )
    questions: list[QuizQuestion] = Field(
        default_factory=list,
        description="5 to 8 conversational, voice-friendly check-your-understanding questions ordered easy to hard.",
    )


class StudyDeck(StudyDeckDraft):
    deck_id: str
    user_id: str = ""
    filename: str
    source_pages: int
    extraction_mode: str = "text"
    extraction_model: str = ""
    source_text: str = Field(
        default="",
        description="Raw text from the PDF so the tutor can teach directly from the material.",
    )
    file_key: str | None = None
    file_mime: str | None = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class DeckSummary(BaseModel):
    deck_id: str
    title: str
    filename: str
    source_pages: int
    section_count: int = 0
    question_count: int
    completion_pct: int = 0
    current_section: int = 0
    created_at: datetime


class DeckUpdateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=160)


class AnswerRecord(BaseModel):
    question_id: str
    correct: bool
    confidence: str = "medium"
    note: str = ""


class QuizScoreState(BaseModel):
    answered: int = 0
    correct: int = 0
    total_questions: int = 0
    readiness_pct: int = 0
    verdict: str = "Warming Up"
    history: list[AnswerRecord] = Field(default_factory=list)


class StudentProfile(BaseModel):
    name: str = ""
    country: str = ""
    exam_system: str = ""
    education_level: str = ""
    department: str = ""
    default_vibe: str = "chill"
    study_struggle: str = ""
    next_exam_date: str = ""
    exam_anxiety: str = ""          # e.g. "chilling", "nervous", "terrified"
    prior_familiarity: str = ""     # e.g. "cold", "skimmed", "studied"
    exam_timing: str = ""           # e.g. "tomorrow morning", "next week"
    notes: str = ""                 # any extra personal context Veko picked up
    theme_preference: str = "paper"
    onboarding_completed: bool = False


class UserOut(StudentProfile):
    id: str
    email: str | None = None
    is_guest: bool = True
    created_at: datetime


class AuthResponse(BaseModel):
    token: str
    user: UserOut


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    name: str = ""


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)


class AppleAuthRequest(BaseModel):
    identity_token: str = Field(..., min_length=10)
    full_name: str = ""


class OnboardingUpdateRequest(BaseModel):
    name: str | None = None
    country: str | None = None
    exam_system: str | None = None
    education_level: str | None = None
    department: str | None = None
    default_vibe: str | None = None
    study_struggle: str | None = None
    next_exam_date: str | None = None
    exam_anxiety: str | None = None
    prior_familiarity: str | None = None
    exam_timing: str | None = None
    notes: str | None = None
    theme_preference: str | None = None
    onboarding_completed: bool | None = None


class SectionStatus(str, Enum):
    NOT_STARTED = "not_started"
    IN_PROGRESS = "in_progress"
    COVERED = "covered"
    MASTERED = "mastered"
    SKIPPED = "skipped"


class SectionProgress(BaseModel):
    index: int                      # 1-based section index
    title: str
    page_start: int = 0
    page_end: int = 0
    status: SectionStatus = SectionStatus.NOT_STARTED


class DeckProgress(BaseModel):
    deck_id: str
    current_section: int = 0        # 1-based index of active section (0 = not started)
    total_sections: int = 0
    completion_pct: int = 0
    sections: list[SectionProgress] = Field(default_factory=list)
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class TranscriptTurn(BaseModel):
    role: str = Field(..., description="'user' or 'veko'")
    text: str = Field(..., min_length=1)


class QuizAttemptLog(BaseModel):
    question_id: str = ""
    question: str
    options: list[str] = Field(default_factory=list)
    student_answer: str = ""
    correct_answer: str = ""
    correct: bool = False
    via: str = "tap"  # "tap" or "voice"
    time_taken_ms: int = 0


class SectionSessionSummarizeRequest(BaseModel):
    section_index: int = Field(..., ge=1)
    section_title: str = ""
    vibe: str = "chill"
    duration_seconds: int = Field(default=0, ge=0)
    transcript: list[TranscriptTurn] = Field(default_factory=list)
    quiz_log: list[QuizAttemptLog] = Field(default_factory=list)


class SectionSessionReport(BaseModel):
    id: str
    deck_id: str
    section_index: int
    section_title: str
    vibe: str = "chill"
    duration_seconds: int = 0
    overview: str = ""
    what_went_right: list[str] = Field(default_factory=list)
    what_went_wrong: list[str] = Field(default_factory=list)
    patterns_noticed: list[str] = Field(default_factory=list)
    focus_next: list[str] = Field(default_factory=list)
    transcript: list[TranscriptTurn] = Field(default_factory=list)
    quiz_log: list[QuizAttemptLog] = Field(default_factory=list)
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class PlanBadgeConfig(BaseModel):
    label: str
    style: str = "accent"  # "accent" | "subtle"


class PublicAppConfig(BaseModel):
    paywall_headline: str
    paywall_subhead: str
    paywall_benefits: list[str] = Field(default_factory=list)
    voice_limit_hours: float
    voice_limit_period: str  # e.g. "week"
    plan_badges: dict[str, PlanBadgeConfig] = Field(default_factory=dict)
    persona_trial_lines: dict[str, str] = Field(default_factory=dict)
    deck_limit_line: str = ""
    terms_url: str = ""
    privacy_url: str = ""
    free_daily_voice_seconds: int = 300
    free_max_decks: int | None = None


class UserEntitlement(BaseModel):
    entitled: bool = False
    tier: str = "free"  # "free" | "pro"
    status: str = "free"  # "free" | "active" | "trialing" | "grace_period" | "billing_issue" | "canceled" | "expired" | "admin_grant"
    plan_id: str = "free"
    product_id: str = ""
    billing_issue: bool = False
    grace_period_until: datetime | None = None
    current_period_end: datetime | None = None
    can_start_voice: bool = True
    block_reason: str | None = None  # "trial_exhausted" | "window_cooldown" | "pool_exhausted" | None
    voice_returns_at: datetime | None = None
    remaining_seconds: int = 300
    free_decks_used: int = 0
    free_decks_limit: int | None = None


class PaywallEventIn(BaseModel):
    event: str = Field(..., min_length=1, max_length=64)
    source: str = Field(default="", max_length=64)
    product_id: str = Field(default="", max_length=128)
    outcome: str = Field(default="", max_length=128)


class CrashReportIn(BaseModel):
    platform: str = Field(default="unknown", max_length=32)
    os_version: str = Field(default="", max_length=64)
    app_version: str = Field(default="", max_length=64)
    screen: str = Field(default="", max_length=128)
    error_name: str = Field(default="Error", max_length=128)
    message: str = Field(..., min_length=1, max_length=2000)
    stack: str = Field(default="", max_length=8000)
    is_fatal: bool = False
