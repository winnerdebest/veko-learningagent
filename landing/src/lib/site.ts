export const SITE = {
  name: "Veko",
  fullName: "Veko: AI Study App & Exam Prep",
  tagline: "Study out loud with Veko.",
  description:
    "Drop your lecture PDFs or note photos. Talk them through live with an AI voice tutor, get quizzed on what matters, and actually remember it for exam day.",
  url: "https://veko.buildwithwinner.name.ng",
  supportEmail: "winnerbrown9@gmail.com",
  /**
   * Paste your live Apple App Store URL here once approved
   * (e.g. "https://apps.apple.com/app/id1234567890").
   * Leaving it blank keeps the Download button clean and shows a quiet
   * launch notice on click instead of a broken link.
   */
  appStoreUrl: "",
  androidStatus: "Coming soon",
  lastLegalUpdate: "December 17, 2026",
} as const;

export type VibeId = "chill" | "savage" | "brainrot";

export interface TutorVibeItem {
  id: VibeId;
  label: string;
  tagline: string;
  quote: string;
  audioSrc: string;
  solid: string;
  edge: string;
  softBg: string;
  text: string;
}

export const TUTOR_VIBES: TutorVibeItem[] = [
  {
    id: "chill",
    label: "Chill",
    tagline: "Calm, clear, patient",
    quote:
      "Hey, I'm Veko. Drop your notes and we'll take this one simple step at a time.",
    audioSrc: "/audio/chill.wav",
    solid: "#057A55",
    edge: "#03543A",
    softBg: "rgba(5, 122, 85, 0.09)",
    text: "#057A55",
  },
  {
    id: "savage",
    label: "Savage",
    tagline: "Blunt, sharp, exam-focused",
    quote:
      "Yo, I'm Veko. Drop those slides now, because we're not letting this exam cook you.",
    audioSrc: "/audio/savage.wav",
    solid: "#C81E1E",
    edge: "#8E1414",
    softBg: "rgba(200, 30, 30, 0.09)",
    text: "#B91C1C",
  },
  {
    id: "brainrot",
    label: "Brainrot",
    tagline: "High energy, memey, sticky",
    quote:
      "Yo, Veko here! Drop the PDF right now and let's farm some serious exam aura.",
    audioSrc: "/audio/brainrot.wav",
    solid: "#D97706",
    edge: "#92400E",
    softBg: "rgba(217, 119, 6, 0.10)",
    text: "#92400E",
  },
];
