# Velvet — Adaptive Gemini Roleplay Studio

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![Google Gemini](https://img.shields.io/badge/Google%20Gemini-%40google%2Fgenai-8E75B2?logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-22.5%2B%20(node%3Asqlite)-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-d6b88a.svg)](LICENSE)

**Velvet** is a fast, local-first roleplay workspace powered directly by your **Google Gemini API** key. Designed as a calm, distraction-free alternative to cluttered frontends, it pairs a **scenario-adaptive ("Chameleon") glass UI** with **Brutal Memory**—a live memory engine that counts down before the model starts forgetting, compresses overflow history into part-wise plot ledgers, and locks each character's exact talking pattern so voices never flatten over long stories.

---

## Screenshots

### 1. Chameleon Glass UI & Brutal Memory (`Forgetting Countdown` + `Talking Pattern DNA`)
*A lush forest fantasy scene automatically adapts the UI's accent palette while the right drawer displays the live token/message countdown, extracted character speech fingerprints, and `Part 1` plot ledger.*

![Velvet Chameleon UI and Brutal Memory Studio](docs/screenshots/01-brutal-memory-studio.png)

### 2. Multi-Scenario Switching, Group Cast + Narrator & Dynamic Ambient Audio
*Switching to a cyberpunk safehouse immediately shifts the glass atmosphere, enables multi-character + Narrator turn controls, and pairs the scene background with matching ambient audio.*

![Velvet Scene Switcher, Group Chat and Ambient Audio](docs/screenshots/02-chameleon-scene-audio.png)

### 3. Live Prompt Inspector & First-Priority Memory Ordering
*Inspect every section and token count sent to Gemini—confirming Brutal Memory and Character Talking Pattern DNA are injected first ahead of recent verbatim dialogue.*

![Velvet Live Prompt Inspector](docs/screenshots/03-prompt-inspector.png)

---

## Why Velvet?

Long-form AI roleplay usually hits two walls:
1. **UI bloat vs. visual monotony** — either dozens of noisy knobs compete with the story, or one fixed app theme clashes with half your scenarios.
2. **Silent forgetting & voice drift** — once a chat crosses ~20k tokens, models quietly lose early plot facts and every character starts sounding generic.

Velvet solves both:
- **Neutral frosted dark-glass UI** that adapts its glow and accent color to *whatever* scene background you load—green forest, medieval city, neon safehouse, or obsidian minimal.
- **Brutal Memory** that warns you *before* the threshold hits (`~N messages pending`), summarizes overflow turns into dense `Part 1`, `Part 2`, ... ledgers, and preserves **Character Talking Pattern DNA** at the top of memory.

---

## Core Features

### 🧠 Brutal Memory & Voice Preservation Engine
- **Live Forgetting Countdown HUD**: Continuously monitors active tokens against your per-chat threshold (default `20,000` tokens) and converts remaining headroom into **`~N messages pending`** using a rolling message-token average.
- **Keep-Recent Overlap Window**: When triggered (automatically at threshold or manually anytime), the newest `K` messages (default `10`) remain verbatim in chat history so immediate scene cadence never snaps.
- **Part-Wise Plot & State Ledger (`Part 1`, `Part 2`, ...)**: Extracts chronological events, locations, injuries/items, promises, secrets, and relationship shifts using Gemini structured JSON output. Older messages stay readable in the UI under subtle Part dividers—never deleted.
- **Character Talking Pattern DNA**: Tracks and updates each character's speech cadence, verbal tics, formatting habits (`*actions*` vs `"dialogue"`), relationship attitude, and **2–4 verbatim signature quotes** as style anchors.
- **Edit, Lock & Rollback**: Edit any Part summary or character voice profile inline, lock (`🔒`) profiles against future overwrites, or roll back a Part to restore those messages into the active window.

### 🎭 Full Roleplay & SillyTavern Ecosystem Support
- **Direct Gemini Integration (`@google/genai`)**: Connect with your Google AI Studio API key, fetch live account models (`gemini-2.5-pro`, `gemini-2.5-flash`, `gemini-2.5-flash-lite`, etc.), stream responses via SSE, count tokens via `models.countTokens`, and configure safety thresholds, temperature, top-P, top-K, and thinking budget.
- **SillyTavern Card & Library Compatibility**:
  - Parses SillyTavern `.png` character cards (`tEXt`, `zTXt`, and `iTXt` `chara` / `ccv3` chunks) and `.json` V1/V2/V3 cards—including embedded `character_book` lorebooks and `alternate_greetings`.
  - One-click **Sync from SillyTavern** imports your existing characters, World Info lorebooks, scene backgrounds, and ambient audio into local storage without modifying your SillyTavern installation.
- **Personas (`{{user}}` / `{{char}}`)**: Create multiple personas, set defaults, or switch who you're playing as mid-conversation right from the top bar.
- **Rich Message Controls**: Swipes (`< 1 / N >`), Regenerate, Continue last message, Inline Edit, Delete, and **Branch / Fork** from any message into an alternate timeline.
- **Group Chats & Dedicated Narrator**: Combine multiple characters in one scene with **AI-Picked**, **Round-Robin**, or **Manual** speaker modes plus an optional atmospheric **Narrator**.
- **World Info / Lorebooks & Author's Note**: Keyword/regex-triggered lorebooks (global, embedded, or per-chat), quick `OOC` composer toggle, and depth-configurable Author's Note.
- **Dynamic Scene Backgrounds & Ambient Audio**: Per-chat background blur, dim, glass opacity, and auto-synced ambient audio matching (`scene name.jpg` → `scene-name.mp3`) with **Auto-Sync** / **Lock** and volume controls.
- **Prompt Inspector**: View the exact assembled system prompt, Brutal Memory injection, triggered lorebook entries, and token counts before sending.

---

## Architecture

```mermaid
flowchart LR
    UI["React 19 + Vite + Tailwind v4"] -->|REST + SSE Streaming| API["Express 5 Server (server/)"]
    API -->|"@google/genai SDK"| Gemini["Google Gemini API"]
    API --> DB["SQLite via node:sqlite (data/roleplay.db)"]
    API --> Assets["Local Avatars, Backgrounds & Ambient Audio"]
```

### Prompt Assembly Order
Every turn sent to Gemini is assembled deterministically in this order:
1. **System & Group/Narrator Rules**
2. **Character Card(s) & Active Persona** (`{{user}}` / `{{char}}` macros resolved)
3. **Brutal Memory (`Part 1`, `Part 2`, ...) + Character Talking Pattern DNA** *(pinned first in memory)*
4. **Triggered World Info / Lorebook Entries**
5. **Recent Verbatim Chat History** *(unsummarized active window)*
6. **Author's Note & Post-History Instructions** *(injected at configurable depth)*

---

## Quick Start

### Prerequisites
- **Node.js 22.5+** (uses built-in `node:sqlite`, zero native C++ build tools required; tested on Node `v24.18.1`)
- A **Google AI Studio API Key** ([get one here](https://aistudio.google.com/apikey))

### Install & Run
```bash
git clone https://github.com/puzzlecracker18/velvet-roleplay-studio.git
cd velvet-roleplay-studio
npm install
npm run build
npm start
```

Or on **Windows**, double-click **`start.bat`**—it installs/builds automatically on first run, starts the server on `http://127.0.0.1:3847`, and opens your browser.

### Development Mode & Tests
```bash
# Run Express API + Vite HMR dev server concurrently
npm run dev

# Run TypeScript check & test suite
npx tsc --noEmit
npm test
```

---

## Project Structure

```text
├── server/
│   ├── index.ts              # Express server & static SPA entry
│   ├── db.ts                 # SQLite schema & settings helpers (node:sqlite)
│   ├── gemini.ts             # @google/genai client, streaming, countTokens, speaker picker
│   ├── promptEngine.ts       # Macros, Lorebook matcher, Brutal Memory ordering, countdown math
│   ├── brutalMemory.ts       # Threshold compression, Part ledger & Talking Pattern DNA
│   ├── cards.ts              # SillyTavern PNG/JSON card & World Info parser + bulk sync
│   └── routes/               # REST & SSE routes (chats, characters, personas, lorebooks, assets, settings)
├── src/
│   ├── App.tsx               # Main Chameleon workspace & SSE stream orchestration
│   ├── api.ts                # Typed API & SSE client
│   ├── hooks/                # Ambient audio sync hook
│   ├── utils/                # Background accent color extraction & prose formatter
│   └── components/           # SidebarRail, TopHudBar, ChatStage, ComposerBar, drawers & modals
├── tests/                    # Automated tests (cards, promptEngine, brutalMemory)
├── docs/screenshots/         # README showcase screenshots
├── start.bat                 # 1-click Windows launcher
└── package.json
```

---

## Privacy & Local Storage

- Everything runs locally on `127.0.0.1:3847`.
- Your Gemini API key, SQLite database (`data/roleplay.db`), character cards, chats, backgrounds, and audio stay strictly on your machine and are excluded from version control via `.gitignore`.

---

## License

MIT License — see [LICENSE](LICENSE).
