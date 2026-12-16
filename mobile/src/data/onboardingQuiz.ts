import type { TutorVibe } from '@/api/client';

export interface SubjectOption {
  id: string;
  label: string;
  shortLabel: string;
}

export const SUBJECT_CHIPS: SubjectOption[] = [
  { id: 'Biology', label: 'Biology', shortLabel: 'Bio' },
  { id: 'Computer Science', label: 'Computer Science', shortLabel: 'CS' },
  { id: 'Medicine / Nursing', label: 'Medicine / Nursing', shortLabel: 'Med' },
  { id: 'Law', label: 'Law', shortLabel: 'Law' },
  { id: 'Business / Econ', label: 'Business / Econ', shortLabel: 'Biz' },
  { id: 'Engineering', label: 'Engineering', shortLabel: 'Eng' },
  { id: 'Psychology', label: 'Psychology', shortLabel: 'Psych' },
  { id: 'General Studies', label: 'General / Other', shortLabel: 'General' },
];

export interface MiniQuizItem {
  subjectId: string;
  topicTag: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

export const MINI_QUIZ_BANK: Record<string, MiniQuizItem> = {
  Biology: {
    subjectId: 'Biology',
    topicTag: 'Cell Bio · 5-sec check',
    question: 'Where inside the cell does glycolysis actually happen?',
    options: ['Cytoplasm', 'Mitochondrial matrix', 'Nucleus', 'Golgi apparatus'],
    correctIndex: 0,
    explanation: 'Glycolysis happens in the cytoplasm without needing oxygen — before pyruvate enters the mitochondria.',
  },
  'Computer Science': {
    subjectId: 'Computer Science',
    topicTag: 'Algorithms · 5-sec check',
    question: 'What is the time complexity of binary search on a sorted list?',
    options: ['O(n)', 'O(log n)', 'O(n log n)', 'O(1)'],
    correctIndex: 1,
    explanation: 'Each step cuts the remaining search space in half, giving O(log n).',
  },
  'Medicine / Nursing': {
    subjectId: 'Medicine / Nursing',
    topicTag: 'Cardiology · 5-sec check',
    question: 'Which structure acts as the heart’s natural primary pacemaker?',
    options: ['AV node', 'SA node', 'Purkinje fibers', 'Bundle of His'],
    correctIndex: 1,
    explanation: 'The sinoatrial (SA) node in the right atrium initiates each normal heartbeat.',
  },
  Law: {
    subjectId: 'Law',
    topicTag: 'Contracts · 5-sec check',
    question: 'Which element means something of value is exchanged by both parties?',
    options: ['Jurisdiction', 'Consideration', 'Tortious intent', 'Precedent'],
    correctIndex: 1,
    explanation: 'Consideration is the bargained-for exchange of value required to form a binding contract.',
  },
  'Business / Econ': {
    subjectId: 'Business / Econ',
    topicTag: 'Microeconomics · 5-sec check',
    question: 'What do economists call the value of the next best choice you gave up?',
    options: ['Sunk cost', 'Opportunity cost', 'Fixed overhead', 'Marginal revenue'],
    correctIndex: 1,
    explanation: 'Opportunity cost measures the benefit you forego by picking one option over the next best alternative.',
  },
  Engineering: {
    subjectId: 'Engineering',
    topicTag: 'Circuits · 5-sec check',
    question: 'By Ohm’s Law, if voltage stays fixed and resistance doubles, current will…',
    options: ['Double', 'Stay the same', 'Cut in half', 'Drop to zero'],
    correctIndex: 2,
    explanation: 'Since I = V / R, doubling resistance R while keeping V constant cuts current I in half.',
  },
  Psychology: {
    subjectId: 'Psychology',
    topicTag: 'Cognitive Psych · 5-sec check',
    question: 'Which study technique beats passive re-reading for long-term exam recall?',
    options: ['Highlighting twice', 'Active retrieval practice', 'Reading silently late', 'Copying slides word-for-word'],
    correctIndex: 1,
    explanation: 'Actively pulling answers from memory strengthens recall pathways far more than re-reading.',
  },
  'General Studies': {
    subjectId: 'General Studies',
    topicTag: 'Exam Science · 5-sec check',
    question: 'What is the fastest way to spot gaps before an exam?',
    options: ['Re-reading Chapter 1', 'Explaining it out loud + quick quizzes', 'Color-coding notes', 'Skimming headings'],
    correctIndex: 1,
    explanation: 'Teaching a concept back out loud and testing yourself reveals weak spots immediately.',
  },
};

export interface PersonaReactionSet {
  right: string;
  wrong: string;
}

export const PERSONA_QUIZ_REACTIONS: Record<TutorVibe, PersonaReactionSet> = {
  chill: {
    right: 'Ohh yes, nailed it! See? You already have solid instincts — we’re gonna make your notes feel this smooth.',
    wrong: 'Ooh close one! No stress at all — that’s literally why quick back-and-forth checks make it stick before exam day.',
  },
  savage: {
    right: 'Okay, okay — I wasn’t expecting you to lock in that fast! Don’t get comfortable, wait till we load your actual slides.',
    wrong: 'Nah, that was a pure vibes guess — I can hear it from here! Good thing we caught that now instead of on exam day.',
  },
  brainrot: {
    right: 'Wait no cap, instant +1000 exam aura! You actually speedran that question.',
    wrong: 'Lowkey cooked on that one, not gonna lie — but now your brain will never forget the right answer.',
  },
};

export function getMiniQuizForSubject(subject: string): MiniQuizItem {
  if (subject && MINI_QUIZ_BANK[subject]) {
    return MINI_QUIZ_BANK[subject];
  }
  const low = (subject || '').toLowerCase();
  if (low.includes('bio') || low.includes('chem') || low.includes('life')) return MINI_QUIZ_BANK.Biology;
  if (low.includes('comp') || low.includes('cs') || low.includes('soft') || low.includes('data')) {
    return MINI_QUIZ_BANK['Computer Science'];
  }
  if (low.includes('med') || low.includes('nurs') || low.includes('pharm') || low.includes('anat')) {
    return MINI_QUIZ_BANK['Medicine / Nursing'];
  }
  if (low.includes('law') || low.includes('legal')) return MINI_QUIZ_BANK.Law;
  if (low.includes('bus') || low.includes('econ') || low.includes('fin') || low.includes('acct')) {
    return MINI_QUIZ_BANK['Business / Econ'];
  }
  if (low.includes('eng') || low.includes('phys') || low.includes('elec') || low.includes('mech')) {
    return MINI_QUIZ_BANK.Engineering;
  }
  if (low.includes('psych') || low.includes('neuro') || low.includes('soc')) return MINI_QUIZ_BANK.Psychology;
  return MINI_QUIZ_BANK['General Studies'];
}

/**
 * Neutral age verification helper. Returns true if the student is strictly under 13
 * based on birth year and month (1..12). Uses conservative month-level cutoff.
 */
export function isUnder13(birthYear: number, birthMonth: number, now: Date = new Date()): boolean {
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;
  let age = curYear - birthYear;
  if (birthMonth > curMonth) {
    age -= 1;
  }
  return age < 13;
}

export interface StudyPlanStep {
  stepNumber: number;
  title: string;
  detail: string;
}

export interface PersonalizedStudyPlan {
  headline: string;
  tutorName: string;
  focusLine: string;
  scheduleLine: string;
  quizNote: string;
  steps: StudyPlanStep[];
}

const VIBE_DISPLAY: Record<TutorVibe, string> = {
  chill: 'Chill Study Buddy',
  savage: 'Savage Tutor',
  brainrot: 'Brainrot / ELI5',
};

const VIBE_STYLE_VERB: Record<TutorVibe, string> = {
  chill: 'calm, step-by-step voice walk-through',
  savage: 'sharp, no-excuses voice grill',
  brainrot: 'fast, unforgettable analogy breakdown',
};

export function buildPersonalizedPlan(input: {
  name: string;
  subject: string;
  educationLevel: string;
  vibe: TutorVibe;
  country?: string;
  examDate?: string;
  miniQuizRight: boolean | null;
}): PersonalizedStudyPlan {
  const cleanName = input.name.trim() || 'Student';
  const cleanSubject = input.subject.trim() || 'your courses';
  const cleanLevel = input.educationLevel.trim() || 'Study';
  const tutorName = VIBE_DISPLAY[input.vibe];
  const examTrim = (input.examDate || '').trim();
  const countryTrim = (input.country || '').trim();

  const focusParts = [cleanSubject, cleanLevel];
  if (countryTrim) focusParts.push(countryTrim);

  const scheduleLine = examTrim
    ? `Target exam date: ${examTrim}`
    : 'Self-paced · 10-minute voice rounds';

  const quizNote =
    input.miniQuizRight === true
      ? `Warm-up check passed — Veko will start at ${cleanLevel.toLowerCase()} depth and hit exam traps early.`
      : input.miniQuizRight === false
        ? `Warm-up check flagged a quick review — Veko will anchor fundamentals first before quizzing.`
        : `Ready to adapt live to your ${cleanSubject} notes.`;

  return {
    headline: `${cleanName}’s Study Plan`,
    tutorName,
    focusLine: focusParts.join(' · '),
    scheduleLine,
    quizNote,
    steps: [
      {
        stepNumber: 1,
        title: `Upload your ${cleanSubject} notes`,
        detail: 'PDF slides or lecture photos — Veko turns them into bite-sized chapters.',
      },
      {
        stepNumber: 2,
        title: `Run a ${VIBE_STYLE_VERB[input.vibe]}`,
        detail: `Talk back out loud or interrupt ${tutorName} anytime something feels unclear.`,
      },
      {
        stepNumber: 3,
        title: 'Lock it in with chapter recall checks',
        detail: examTrim
          ? `Pass quick voice + tap checks to stay ahead of ${examTrim}.`
          : 'Pass quick 2–5 question recall checks before moving to the next chapter.',
      },
    ],
  };
}
