import type { TutorVibe } from '@/api/client';

export type RealSubjectId =
  | 'Biology'
  | 'Computer Science'
  | 'Medicine / Nursing'
  | 'Law'
  | 'Business / Econ'
  | 'Engineering'
  | 'Psychology';

export type SubjectChipId = RealSubjectId | 'Other';

export interface MiniQuizItem {
  id: string;
  subjectId: RealSubjectId;
  topicTag: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

/**
 * Pre-written subject-specific questions (2 per real subject chip) testing genuine domain knowledge.
 * Custom subjects entered via "Other" skip the quiz completely so starting level is never fabricated.
 */
export const SUBJECT_QUIZ_BANK: Record<RealSubjectId, [MiniQuizItem, MiniQuizItem]> = {
  Biology: [
    {
      id: 'bio-1',
      subjectId: 'Biology',
      topicTag: 'Cell Biology',
      question: 'Where inside the cell does glycolysis happen?',
      options: ['Cytoplasm', 'Mitochondrial matrix', 'Nucleus', 'Golgi apparatus'],
      correctIndex: 0,
      explanation: 'Glycolysis happens in the cytoplasm without needing oxygen.',
    },
    {
      id: 'bio-2',
      subjectId: 'Biology',
      topicTag: 'Genetics',
      question: 'Which enzyme synthesizes mRNA from a DNA template during transcription?',
      options: ['DNA ligase', 'RNA polymerase', 'Helicase', 'Ribosome'],
      correctIndex: 1,
      explanation: 'RNA polymerase reads the DNA template strand to build complementary mRNA.',
    },
  ],
  'Computer Science': [
    {
      id: 'cs-1',
      subjectId: 'Computer Science',
      topicTag: 'Algorithms',
      question: 'What is the worst-case time complexity of binary search on a sorted array?',
      options: ['O(n)', 'O(log n)', 'O(n log n)', 'O(1)'],
      correctIndex: 1,
      explanation: 'Each comparison cuts the remaining search range in half, giving O(log n).',
    },
    {
      id: 'cs-2',
      subjectId: 'Computer Science',
      topicTag: 'Data Structures',
      question: 'Which data structure removes items in Last-In, First-Out (LIFO) order?',
      options: ['Queue', 'Hash table', 'Stack', 'Linked list'],
      correctIndex: 2,
      explanation: 'A stack pushes and pops from the same top end, following LIFO order.',
    },
  ],
  'Medicine / Nursing': [
    {
      id: 'med-1',
      subjectId: 'Medicine / Nursing',
      topicTag: 'Cardiology',
      question: 'Which structure serves as the heart’s natural primary pacemaker?',
      options: ['AV node', 'SA node', 'Purkinje fibers', 'Bundle of His'],
      correctIndex: 1,
      explanation: 'The sinoatrial (SA) node in the right atrium initiates each normal heartbeat.',
    },
    {
      id: 'med-2',
      subjectId: 'Medicine / Nursing',
      topicTag: 'Respiratory',
      question: 'In the lungs, where does gas exchange between air and blood occur?',
      options: ['Trachea', 'Bronchi', 'Alveoli', 'Larynx'],
      correctIndex: 2,
      explanation: 'Thin-walled alveoli are surrounded by capillaries where oxygen and CO2 diffuse.',
    },
  ],
  Law: [
    {
      id: 'law-1',
      subjectId: 'Law',
      topicTag: 'Contracts',
      question: 'Which contract element requires something of value exchanged by both parties?',
      options: ['Jurisdiction', 'Consideration', 'Precedent', 'Strict liability'],
      correctIndex: 1,
      explanation: 'Consideration is the bargained-for exchange of value needed for a binding contract.',
    },
    {
      id: 'law-2',
      subjectId: 'Law',
      topicTag: 'Torts',
      question: 'Which element of negligence asks whether the defendant owed a standard of care?',
      options: ['Duty of care', 'Damages', 'Affirmative defense', 'Jurisdiction'],
      correctIndex: 0,
      explanation: 'Negligence starts by establishing that the defendant owed a legal duty of care.',
    },
  ],
  'Business / Econ': [
    {
      id: 'biz-1',
      subjectId: 'Business / Econ',
      topicTag: 'Microeconomics',
      question: 'What do economists call the value of the next best alternative you give up?',
      options: ['Sunk cost', 'Opportunity cost', 'Fixed overhead', 'Marginal revenue'],
      correctIndex: 1,
      explanation: 'Opportunity cost is the benefit given up by choosing one option over the next best.',
    },
    {
      id: 'biz-2',
      subjectId: 'Business / Econ',
      topicTag: 'Accounting',
      question: 'On a balance sheet, Assets always equal Liabilities plus what?',
      options: ['Net revenue', 'Operating cash', 'Shareholders’ equity', 'Gross margin'],
      correctIndex: 2,
      explanation: 'The core accounting equation is Assets = Liabilities + Shareholders’ Equity.',
    },
  ],
  Engineering: [
    {
      id: 'eng-1',
      subjectId: 'Engineering',
      topicTag: 'Circuits',
      question: 'By Ohm’s Law, if voltage stays constant and resistance doubles, what happens to current?',
      options: ['It doubles', 'It stays the same', 'It cuts in half', 'It drops to zero'],
      correctIndex: 2,
      explanation: 'Since I = V / R, doubling resistance at constant voltage halves the current.',
    },
    {
      id: 'eng-2',
      subjectId: 'Engineering',
      topicTag: 'Mechanics',
      question: 'Which SI unit measures mechanical work and energy?',
      options: ['Watt', 'Newton', 'Joule', 'Pascal'],
      correctIndex: 2,
      explanation: 'One joule equals one newton of force applied over one meter of distance.',
    },
  ],
  Psychology: [
    {
      id: 'psych-1',
      subjectId: 'Psychology',
      topicTag: 'Neuroscience',
      question: 'Which brain region plays the primary role in forming new long-term declarative memories?',
      options: ['Cerebellum', 'Hippocampus', 'Medulla', 'Occipital lobe'],
      correctIndex: 1,
      explanation: 'The hippocampus consolidates new facts and events into long-term memory.',
    },
    {
      id: 'psych-2',
      subjectId: 'Psychology',
      topicTag: 'Learning',
      question: 'In Pavlov’s experiment, a bell repeatedly paired with food becomes what?',
      options: ['Conditioned stimulus', 'Unconditioned response', 'Positive punisher', 'Sensory adaptation'],
      correctIndex: 0,
      explanation: 'Through classical conditioning, a neutral bell becomes a conditioned stimulus.',
    },
  ],
};

export interface PersonaReactionSet {
  right: string;
  wrong: string;
}

/**
 * Concise single-line persona reactions (no em dashes, never calls a wrong answer a guess).
 */
export const PERSONA_QUIZ_REACTIONS: Record<TutorVibe, PersonaReactionSet> = {
  chill: {
    right: 'Nice work, that clicked right away.',
    wrong: 'Good catch to review before exam day.',
  },
  savage: {
    right: 'Sharp answer. Let’s keep that pace up.',
    wrong: 'Not that one. Lock this in now.',
  },
  brainrot: {
    right: 'Instant +1000 aura. Clean answer.',
    wrong: 'Plot twist on that one. Now it sticks.',
  },
};

export function isRealSubjectChip(subjectId: string): subjectId is RealSubjectId {
  return Object.prototype.hasOwnProperty.call(SUBJECT_QUIZ_BANK, subjectId);
}

/**
 * Returns the 2 pre-written subject questions for real subject chips, or [] for "Other".
 */
export function getQuizQuestionsForSubject(subjectChipId: string): MiniQuizItem[] {
  if (isRealSubjectChip(subjectChipId)) {
    return SUBJECT_QUIZ_BANK[subjectChipId];
  }
  return [];
}

/**
 * Sets starting level strictly from real subject questions answered (never from "Other" or skip).
 */
export function deriveStartingLevel(
  correctCount: number,
  totalAnswered: number
): 'Exam-Ready' | 'Intermediate' | 'Fundamentals' | null {
  if (totalAnswered <= 0) return null;
  if (correctCount >= totalAnswered) return 'Exam-Ready';
  if (correctCount > 0) return 'Intermediate';
  return 'Fundamentals';
}

export function isAgeUnder13(age: number): boolean {
  return !Number.isFinite(age) || age < 13;
}

export interface StudyPlanStep {
  stepNumber: number;
  title: string;
}

export interface PersonalizedStudyPlan {
  headline: string;
  tutorName: string;
  focusLine: string;
  steps: [StudyPlanStep, StudyPlanStep, StudyPlanStep];
}

const VIBE_DISPLAY: Record<TutorVibe, string> = {
  chill: 'Chill Study Buddy',
  savage: 'Savage Tutor',
  brainrot: 'Brainrot / ELI5',
};

/**
 * Builds the concise single-card Plan Reveal data:
 * - Exactly 3 rows: Tutor, Focus (student's exact subject), First session (3 steps, max 5 words each)
 * - No "10-minute voice rounds", no "General Studies" filler, and no quiz claims unless real subject quiz answered
 */
export function buildPersonalizedPlan(input: {
  name: string;
  subject: string;
  vibe: TutorVibe;
  startingLevel: 'Exam-Ready' | 'Intermediate' | 'Fundamentals' | null;
}): PersonalizedStudyPlan {
  const cleanName = input.name.trim() || 'Your';
  const headline = cleanName === 'Your' ? 'Your Study Plan' : `${cleanName}’s Study Plan`;
  const cleanSubject = input.subject.trim() || 'Your subject';
  const focusLine = input.startingLevel
    ? `${cleanSubject} · ${input.startingLevel}`
    : cleanSubject;

  return {
    headline,
    tutorName: VIBE_DISPLAY[input.vibe],
    focusLine,
    steps: [
      { stepNumber: 1, title: 'Upload your slides or notes' },
      { stepNumber: 2, title: 'Talk through key concepts' },
      { stepNumber: 3, title: 'Pass quick voice recall checks' },
    ],
  };
}
