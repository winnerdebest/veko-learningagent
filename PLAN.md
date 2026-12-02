# Veko — AI Voice Study & Quiz App (Project Plan)

## 1. Concept & Target Market
- **App Name:** **Veko** *(App Store title: `Veko: AI Voice Study & Quiz` — verified clear in Education on the US App Store)*
- **Target Audience:** American college & high school students cramming for exams (StudyTok).
- **Core Wedge:** Unlike static note apps (Coconote / TurboLearn), students drop any lecture PDF or snap a photo of slides, pick a funny tutor vibe (*Chill Study Buddy*, *Savage Tutor*, *Brainrot / ELI5*), and **Veko talks to them out loud and quizzes them back-and-forth** in real time while tracking exam readiness.

## 2. $0-Budget Tech Stack (Verified Against Free Tier)
- **Backend:** **FastAPI (Python)**
  - **PDF → Study Deck Extraction:** Google AI Studio Free Tier (`Gemini 4 Hydrogen` / `Gemini 3.8 Flash` — `250K TPM`, 20 RPD free, no billing needed) + `PyMuPDF` (`fitz`).
  - **Real-Time Voice Tutor:** Google AI Studio Free Tier **Gemini Live API** (`Gemini 2.5 Flash Native Audio Dialog` — `Unlimited RPM`, `1M TPM`, `Unlimited RPD`; or `Gemini 3.8 Live` — `Unlimited RPM`, `65K TPM`, `Unlimited RPD`).
- **Mobile App:** **Expo (React Native + TypeScript)**
  - Tested on real iPhone at **$0** using **Expo Go** (no $99 Apple Developer account needed until TestFlight / App Store / RevenueCat).
  - Uses `expo-document-picker`, `expo-image-picker`, `expo-av` / `expo-audio`, and WebSockets (or `react-native-webview` for continuous full-duplex audio streaming in Expo Go).
- **Database & Auth:** **Supabase Free Tier** (Postgres + Auth + Storage).
- **Monetization (Launch):** **RevenueCat** ($9.99/week, $19.99/month, $69.99/year — with 1 free PDF + 3-min voice quiz preview).

## 3. First Milestone (Start Here!)
1. Scaffold `backend/` (FastAPI) with:
   - `POST /api/upload-pdf` — parses PDF into a compact JSON Study Deck (topics + quiz questions).
   - `WS /ws/voice-quiz` — bridges browser/mobile mic audio directly to **Gemini Live API** with selectable tutor personas (*Chill*, *Savage*, *Brainrot*).
   - `GET /test-voice` — built-in 1-page browser mic tester so we can upload a PDF and hear Veko quiz us out loud in minutes.
2. Scaffold `mobile/` (Expo React Native) with 4 MVP screens:
   - Upload PDF / Snap Slides
   - Pick Tutor Vibe
   - Live Voice Quiz (animated orb + live captions + Hint/Skip)
   - Exam Readiness Score + 9:16 Shareable "Cooked vs. Locked In" Roast Card
