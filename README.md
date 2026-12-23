# NoteStream AI — Video Summarizer & Meeting Notes Assistant

**NoteStream AI** is a full-stack AI web application and Manifest V3 browser extension that converts uploaded videos/audio, YouTube links, and live meetings into structured, executive-ready notes, playable audio recordings, speaker-attributed transcripts, and grounded follow-up Q&A.

## Features

- **3 Ingestion Modes:**
  - **Upload Video / Audio:** Drag-and-drop `.mp4`, `.webm`, `.mp3`, `.wav`, or `.m4a` files up to 25 MB (inline Base64 `< 10 MB`, Gemini Files API `10–25 MB`).
  - **YouTube URL:** Extracts timestamped transcripts with `youtube-transcript` and shows instant thumbnail previews.
  - **Meeting Link & Live Recording:** Syncs with Google Meet, Zoom, Microsoft Teams, or Webex links; captures tab audio + microphone (`getDisplayMedia` + `getUserMedia` mixed via `AudioContext`) with live `SpeechRecognition` text preview.
- **Structured Executive Notes:** Powered by Google Gemini (`gemini-3.5-flash-lite`) with strict `zod` schema validation for Executive Summary, Key Takeaways, Timestamped Chapters, Action Items (owner, priority, deadline), Key Decisions, Open Questions, and Full Voice Transcript.
- **Audio & History Persistence:** Stores recorded/uploaded audio in `IndexedDB` for in-browser playback and `.webm` download, alongside up to 20 saved analyses in `localStorage`.
- **One-Click Exports & Grounded Q&A:** Copy formatted Markdown for Notion/Slack, download `.md`, `.txt`, or `.json`, and ask follow-up questions strictly grounded in the analyzed session.
- **Manifest V3 Browser Extension (`chrome-extension/`):** Side Panel extension with `tabCapture` / `desktopCapture` offscreen recording, automatic YouTube **Summarize Video** mode, audio/notes downloads, and sync to the web app.

## Tech Stack

Next.js 16 (App Router) · React 19 · TypeScript (Strict Mode) · Tailwind CSS v4 · Google Gemini API (`@google/genai`) · Zod · YouTube Transcript · Lucide React · Web Audio & MediaRecorder APIs · IndexedDB & localStorage · Chrome Extension Manifest V3

## Getting Started

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure your Gemini API key:**
   ```bash
   cp .env.example .env.local
   ```
   Edit `.env.local` and set:
   ```env
   GEMINI_API_KEY=your_actual_gemini_api_key
   ```

3. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` (or the port shown in your terminal).

4. **Load the Chrome Extension (optional):**
   - Open `chrome://extensions` and enable **Developer mode**.
   - Click **Load unpacked** and select the `chrome-extension/` folder.
   - Set **NoteStream Server** in the Side Panel to your local or deployed app URL.

## Production Build

```bash
npm run build
npm run start
```
