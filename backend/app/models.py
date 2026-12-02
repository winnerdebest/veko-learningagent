from datetime import datetime, timezone
from enum import Enum
from pydantic import BaseModel, Field


class TutorVibe(str, Enum):
    CHILL = "chill"
    SAVAGE = "savage"
    BRAINROT = "brainrot"


class SessionMode(str, Enum):
    STUDY = "study"  # walk through the material together like a study buddy
    QUIZ = "quiz"    # rapid-fire exam drill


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
    filename: str
    source_pages: int
    extraction_mode: str = "text"
    extraction_model: str = ""
    source_text: str = Field(
        default="",
        description="Raw text from the PDF so the tutor can teach directly from the material.",
    )
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class DeckSummary(BaseModel):
    deck_id: str
    title: str
    filename: str
    source_pages: int
    section_count: int = 0
    question_count: int
    created_at: datetime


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
    department: str = ""
    exam_anxiety: str = ""          # e.g. "chilling", "nervous", "terrified"
    prior_familiarity: str = ""     # e.g. "cold", "skimmed", "studied"
    exam_timing: str = ""           # e.g. "tomorrow morning", "next week"
    notes: str = ""                 # any extra personal context Veko picked up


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

