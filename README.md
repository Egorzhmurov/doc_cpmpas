# doc_cpmpas
# DocCompass

AI-powered documentation navigator. Paste a documentation URL and DocCompass transforms it into an interactive **knowledge graph** with topic questions and optional browser voice controls. PDF input, hierarchical section trees and AI-generated learning roadmaps are planned.

Built as a practical full-stack AI engineering project covering **MCP (Model Context Protocol)**, **AI Agent workflows**, **Context Caching**, and **Automated Evals**.

## Features and plans

- **Dual Input (URL + PDF):** URL parsing is implemented; PDF drag-and-drop is planned.
- **Interactive Visualization:** An interactive knowledge graph (`@xyflow/react`), topic checklist, favorites and source anchors are implemented; hierarchical section trees and generated roadmaps are planned.
- **Voice Q&A Tutor:** Questions are answered using the selected topic's summary. Supported browsers can transcribe a question and speak the answer.
- **Custom MCP Server and automated evals:** Planned.
- **LLM Layer:** Uses the OpenAI-compatible SDK with DeepSeek configuration.

## Architecture

### Frontend implementation

The current frontend is a React/Vite single-page application in `frontend/`. It supports URL analysis, topic selection, a topic checklist and favorites, and questions about a topic. PDF uploads and MCP are not implemented.

- `src/App.jsx` owns shared request, language, selection, voice and progress state. Progress and favorites are in-memory only.
- `src/components/` contains the header, sidebar, URL form, knowledge map, assistant panel and roadmap.
- `src/services/api.js` calls `POST /api/analyze-url` and `POST /api/ask`, checks responses and surfaces server errors.
- `src/utils/graph.js` converts the API graph to a radial React Flow layout and builds links to available source anchors.
- `src/lenguages/` provides Russian, Ukrainian and English interface strings and localized example content.
- `src/styles/main.css` defines the dark theme and desktop, tablet and mobile layouts.
- `vite.config.js` proxies `/api` to `http://localhost:3001` during development. For a production deployment, route `/api` to the backend on the same origin.

The initial map is explicitly an example, not a result from the API. After analysis, selecting a topic shows its summary; a source link appears only when the backend returned an anchor. The checklist follows the returned topic order, not an AI-generated curriculum. Questions are answered using the selected topic's generated summary, not the complete source document, so answers may lack context. Browser speech recognition supports voice input where available; browser speech synthesis can read answers aloud. The backend needs a configured LLM key for analysis and answers.

The language selector defaults to the browser language when supported (Russian, Ukrainian or English), otherwise English, and remembers the selection in local storage when available. Voice input and playback use the selected language. Imported document content, API error details and model answers are not automatically translated; choose a matching interface language for speech playback.

```text
doc-compass/
├── backend/    # Node.js (JS, ESM): Express API, URL parser and DeepSeek API
└── frontend/   # React (JS + Vite): responsive URL analysis and React Flow graph
```

## Tech Stack

- **Backend:** Node.js (JavaScript, ESM), Express, Cheerio, OpenAI SDK
- **Frontend:** React (JavaScript), Vite, CSS, `@xyflow/react`, `lucide-react`

## Installation

1. **Create `.env` in the repository root:**
   ```dotenv
   PORT=3001
   LLM_API_KEY=your_key
   LLM_BASE_URL=https://api.deepseek.com
   LLM_MODEL=deepseek-chat
   ```
   Replace `your_key` locally with your DeepSeek API key. Do not commit the file.

2. **Install backend dependencies:**
   ```bash
   cd backend
   npm install
   ```

3. **Install frontend dependencies:**
   ```bash
   cd ../frontend
   npm install
   ```

## Running Locally

Use two terminals:

1. **Terminal 1 — Start the Backend API (`http://localhost:3001`):**
   ```bash
   cd backend
   node --watch src/index.js
   ```

2. **Terminal 2 — Start the Frontend UI (`http://localhost:5173`):**
   ```bash
   cd frontend
   npm run dev
   ```

## Usage

1. Open `http://localhost:5173`; the initial graph is an example.
2. Paste a public documentation URL and select **Разведать**.
3. Pan or zoom the graph, select a topic and mark topics as studied or save them as favorites. When available, the source link opens its heading.
4. Type a question about the selected topic, or dictate it in a browser that supports speech recognition. Send it to the assistant and use the audio control to read its response aloud if your browser supports speech synthesis.

The development proxy assumes the backend uses port 3001. If `PORT` differs, update the proxy target in `frontend/vite.config.js` to match.

## Roadmap

- [x] Architecture design & monorepo setup
- [ ] Backend: URL (`cheerio`) & PDF (`pdf-parse`) ingestion + DeepSeek structured JSON output
- [ ] Custom MCP server (`@modelcontextprotocol/sdk`) with Zod validation
- [ ] Python `edge-tts` worker integration via `child_process.spawn`
- [ ] Automated evals suite
- [ ] Frontend: dark-themed React Flow graph, tree, roadmap, drag-and-drop PDF upload & voice Q&A UI
