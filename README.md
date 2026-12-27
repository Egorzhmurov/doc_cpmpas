# Doc Compass

Create and share learning roadmaps, track progress through ordered steps, and keep Markdown notes. Explore and clone public roadmaps into a private workspace. The existing documentation URL analyzer, knowledge graph, topic Q&A and browser voice controls remain available at **Doc analyzer**.

## Requirements

- Node.js 20 or later and npm
- Windows PowerShell, Linux or macOS
- A writable directory for the SQLite database

## Setup

Run commands from the repository root unless noted. Install dependencies:

```powershell
npm --prefix backend install
npm --prefix frontend install
```

Create the backend configuration:

```powershell
# Windows PowerShell
Copy-Item backend\.env.example backend\.env
```

```sh
# Linux / macOS
cp backend/.env.example backend/.env
```

Edit `backend/.env` and set `JWT_SECRET` to a unique random value of at least 32 characters. For example, generate one locally with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Keep the secret private and never commit `.env`. Development uses an ephemeral secret if none is configured, so sessions expire on restart. Production refuses a missing, short or example secret.

The backend defaults to port `5000`; `DB_PATH=./data/doc_compass.db` is relative to `backend`, regardless of the starting directory. The database and its directory are created automatically. Seed three example public roadmaps once (the command is safe to repeat):

```powershell
npm --prefix backend run seed
```

The example roadmaps belong to a disabled seed account and cannot be used to log in. Register your own account to create or clone roadmaps.

The frontend defaults to `/api` and Vite proxies it to `http://localhost:5000`. To call a different backend directly, copy `frontend/.env.example` to `frontend/.env` and adjust `VITE_API_URL`; set the backend `CORS_ORIGIN` to the frontend origin. Vite environment changes require a restart or rebuild.

## Run locally

From the repository root, open two terminals:

```powershell
# Terminal 1 — backend (Windows, Linux and macOS)
npm --prefix backend run dev
```

```powershell
# Terminal 2 — frontend (Windows, Linux and macOS)
npm --prefix frontend run dev
```

Open `http://localhost:5173`. For a non-watch backend process use `npm --prefix backend start`. The API listens on `0.0.0.0` and uses Railway's `PORT` when supplied.

The optional legacy analyzer requires an OpenAI-compatible provider. For DeepSeek, add these settings locally to `backend/.env`, replacing the placeholder with your own key:

```dotenv
LLM_API_KEY=your_key
LLM_BASE_URL=https://api.deepseek.com
LLM_MODEL=deepseek-chat
```

Never send the key in chat or commit it. Restart the backend after changing the file. The previously supported root `.env` also works; `backend/.env` takes precedence. Without a key, roadmap features still work and the analyzer returns an explicit configuration error. Select **Analyze documentation** or **Doc analyzer** to submit a documentation URL; the search field on the home page searches existing roadmaps instead. The initial example graph is temporary. Topic answers use the available extracted page text and roadmap; speech controls depend on browser support.

The analyzer permits public HTTP(S) addresses on ports 80 and 443 only. It rejects credentials in URLs, private or special-purpose IPs, mixed public/private DNS results and unsafe redirects; it pins the checked address for each connection. Responses must be uncompressed HTML of at most 2 MiB and complete within 15 seconds. Private-network documentation, custom ports, compressed responses and some unusually encoded pages are therefore unsupported. The document text is sent to the configured LLM provider; treat generated answers as untrusted and verify them against the source.

## Using roadmaps

Explore public roadmaps by search or category. Register or log in to create, edit and delete your roadmaps and their steps. Click a step's status to cycle through **to do**, **in progress** and **done**; progress updates immediately. Add resource links, estimates and Markdown notes in the step editor. Public roadmap visitors cannot see another user's notes. Cloning a public roadmap creates a private copy with statuses reset and notes cleared. The dashboard aggregates completed steps and shows recently updated steps.

## API

The API is under `/api`. Responses are JSON; errors have an `error` field. Authentication uses `Authorization: Bearer <token>`:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Health and timestamp |
| POST | `/auth/register`, `/auth/login` | Register or log in |
| GET | `/auth/me` | Current user |
| GET | `/roadmaps/public?search=&category=` | Public feed |
| GET, POST | `/roadmaps` | List owned roadmaps or create one |
| GET, PUT, DELETE | `/roadmaps/:id` | Read, update or delete a roadmap |
| POST | `/roadmaps/:id/clone` | Clone a public roadmap |
| POST | `/roadmaps/:roadmapId/steps` | Create a step |
| PUT, DELETE | `/steps/:id` | Update or delete a step |
| PATCH | `/steps/:id/status` | Update step status |
| POST | `/analyze-url`, `/ask` | Existing documentation analyzer |
| POST, PUT | `/analyzer/progress/load`, `/analyzer/progress` | Load or update the current analyzer's progress and aggregated analytics |
| GET, PUT | `/roadmap-progress/:id`, `/roadmap-progress/:id/steps/:stepId` | Load and update personal step statuses for an accessible roadmap |

Roadmap and step content mutations require authentication and ownership. Private roadmaps require authentication; public details can be read anonymously. Personal progress on public roadmaps uses the signed-in account or the browser visitor capability. List endpoints return arrays; detail and mutation endpoints return objects. Password hashes are never returned.

Registration/login share a limit of 30 requests per IP per 15 minutes; the analyzer and question endpoints share another limit of 30, and video search has its own limit of 30. Limits are per backend process and do not replace authentication, a shared production rate limiter, or spend controls with your LLM provider. JWT logout removes the client token but does not revoke a copied token before its expiry.

## Tests and production build

```powershell
npm --prefix backend test
npm --prefix frontend test
npm --prefix frontend run test:ui
npm --prefix frontend run build
```

The frontend build is written to `frontend/dist`.

The backend keeps configuration in `src/config.js`, connection setup in
`src/db.js`, SQL repositories and migrations in `src/db/`, and authorization
middleware in `src/middleware/`. Analyzer handlers and processing live in
`src/routes/` and `src/services/`; roadmap routes remain in
`src/roadmap-api.js`. The SQLite schema remains in `src/db/schema.sql`.

## Railway deployment

Deploy the backend from `backend/` with `npm start`, `NODE_ENV=production`, a strong `JWT_SECRET`, `JWT_EXPIRES_IN`, and `CORS_ORIGIN` set to the exact public frontend origin. Set `DB_PATH` to a location on a persistent Railway volume: SQLite data on an ephemeral filesystem will not survive redeployments. SQLite is intended for a single backend instance; use a shared database before scaling to multiple instances. Run `npm run seed` explicitly against the same volume if desired. `TRUST_PROXY_HOPS` defaults to 0; set it to the verified number of trusted reverse proxies (1–5) only when direct access is blocked and those proxies sanitize forwarded headers. Otherwise clients can spoof their IP and bypass rate limits. With 0 behind a proxy, clients may share a rate limit.

Deploy `frontend/` as a static Vite build with `VITE_API_URL` set at build time to the backend's HTTPS URL ending in `/api`. Configure the static host to fall back to `index.html` for client-side routes, including direct visits to `/roadmaps/:id`. The backend does not serve the frontend build. Use HTTPS for both services and keep `.env`, keys and database files out of version control.

The required React Router v6 dependency has known advisories with no v6 fix currently offered by npm; moving to a fixed v7 release would require departing from the specified stack. `npm audit` also flags the HTML parser's transitive `domutils` dependency; the analyzer uses its streaming parser rather than the flagged DOM traversal functions. A compatible fix for all supported Node 20 versions is not currently offered. Review both dependency audits before public deployment.

## Documentation learning workflow

Open the document analyzer, enter a public HTML documentation URL and select a
roadmap topic or its circle to open its reading and video materials. The circle
does not mark the topic complete; use the completion control in the materials
instead. The example map offers article and video search links until a document
is analyzed. Results use the readable text of that page only, not a whole site;
login-protected, inaccessible and JavaScript-only pages may not work. AI output
can be incomplete or wrong. Completed topics and favorites are saved in SQLite,
and the analyzer displays aggregate document and completion counts. Logged-in
users retain their progress in their account; guests use a random browser-local
identity, so clearing browser storage or switching devices loses access. Guest
and account progress are separate and are not automatically merged. Analyze
the same URL again after a reload or restart to restore matching topics: stable
document anchors are preferred, otherwise matching labels are used, so changed
AI-generated topics might not restore. The database stores hashes of URLs and
topic identifiers, not the document text or raw URL; hashes are not anonymous
against someone who can guess a URL.

The language selector in the top navigation switches the interface between
Ukrainian and English and remembers the selection in the browser.
Previously generated document topics and user-authored roadmap content are
not translated automatically; analyze the document again in the selected
language to generate new explanations.

On public roadmaps, visitors can cycle each step's status independently of
the author's progress. Account progress and browser-local guest progress are
stored separately in SQLite; signing in does not transfer guest progress.
The analyzer also exposes the selected topic's completion circle on its
materials tabs and a right-side AI question panel. Questions can be typed or
dictated when the browser supports local speech processing and microphone access.
The assistant uses the selected topic and extracted page text as context;
answers may be incomplete and should be checked against the source.

Video search uses YouTube Data API v3 and requires a separately configured
`YOUTUBE_API_KEY` in `backend/.env`. Without it the video tab explains the
missing configuration. Selecting a topic automatically sends its generated
search terms to YouTube and consumes API quota; repeat selections use an
in-memory result cache until the document is analyzed again. Search results
include reading links and a built-in YouTube player. When the embedded player
reports the video ended, that topic is marked complete; a video can be skipped
and this is not proof of viewing. Reading and external YouTube playback cannot
be verified and must be marked complete manually. YouTube's player API and
embedded player load only after a video is selected. Relevance-ranked search
matches are sorted by publication date. Language metadata can
be missing or inaccurate, and unknown audio/language is labeled. Results are
not guaranteed to be the newest videos worldwide. Video thumbnails load directly
from YouTube's image servers when results are displayed.
The assistant microphone uses multilingual Whisper Tiny for Ukrainian and
English. Press it to start recording and press it again to stop; recognized text
is appended to any typed text and automatically sent to the configured AI
provider. Audio is processed locally, but first use downloads a model
(approximately 50 MB) from Hugging Face. The model loads while recording and
may delay transcription. Recognition can be inaccurate; cancel before sending
or edit and resubmit if needed. The 30-second recording limit stops and
transcribes automatically, but requires manual sending. Canceling, closing the
panel, or changing the topic discards the recording. The download requires
network access and browser storage; performance and accuracy depend on the
device and audio.

For optional personal speech recognition, install and start the **local**
training service separately. On Windows PowerShell, from the repository root:

```powershell
py -3.14 -m venv backend\.venv-voice
.\backend\.venv-voice\Scripts\python.exe -m pip install --extra-index-url https://download.pytorch.org/whl/cu128 -r backend\voice-requirements.txt
$env:VOICE_TRAINING_ORIGIN = "http://127.0.0.1:18124"
.\backend\.venv-voice\Scripts\python.exe backend\voice_training.py
```

On Unix with Python 3.10 or later:

```sh
python3 -m venv backend/.venv-voice
backend/.venv-voice/bin/python -m pip install -r backend/voice-requirements.txt
VOICE_TRAINING_ORIGIN=http://localhost:5173 backend/.venv-voice/bin/python backend/voice_training.py
```

Set `VOICE_TRAINING_ORIGIN` to the exact local frontend origin; the service
listens only on `127.0.0.1:18128` and rejects other origins. The Windows command
installs CUDA-enabled PyTorch; other platforms can follow PyTorch's installation
instructions for their accelerator. The dependencies can take several
gigabytes, and the first training downloads the public Whisper Tiny model.
The model download exposes network metadata to Hugging Face; recordings and
transcripts are not uploaded.

Open **Train recognition for my voice** in the assistant, record at least six
different phrases in one language, and enter the exact transcript for each
before saving it. Train once the examples are ready. One recording is held out
for a basic accuracy check; the new model is enabled only if it improves that
check, which does not guarantee improvement on other speech. Training can be
stopped between processing steps. The selected personal model is used for
future dictation while the local training service is running; disable it in the
same panel to use browser Whisper instead. Data is stored unencrypted in
`~/.doccompass/voice` under the current OS account, including old model
versions. Use **Delete recordings and model** to remove that language's
recordings and models. On a shared OS account, other users of that account may
be able to access them.

Answer playback defaults to **Piper**, an open-source local voice that requires
no Azure key. It uses Ukrainian Lada (x-low, about 21 MB) or English LJSpeech
(medium, about 64 MB), according to the interface language. On first use the
voice model is downloaded from Hugging Face, and the app serves the speech
runtime and phonemizer assets (about 29 MB more) to the browser. Synthesis runs
on the device; answer text is not sent to Hugging Face or a speech service.
Model downloads still expose the usual network metadata to Hugging Face. Voice
files are cached in browser storage when available; the first load can take
several minutes. Subsequent use can work offline if the voice and app assets
are cached and the app itself remains accessible. Clearing site storage removes
the cached voice. Long answers are played in chunks. Performance and Ukrainian
pronunciation depend on the device and the small model.

The Piper web and WASM packages are MIT-licensed; their phonemizer includes
[eSpeak NG](https://github.com/espeak-ng/espeak-ng), licensed under GPL-3.0.
The [Lada model card](https://huggingface.co/diffusionstudio/piper-voices/blob/840e38a7e26d813bd6221b78cfbaefa3585b3f71/uk/uk_UA/lada/x_low/MODEL_CARD)
identifies an Apache-2.0 dataset; the
[LJSpeech model card](https://huggingface.co/diffusionstudio/piper-voices/blob/840e38a7e26d813bd6221b78cfbaefa3585b3f71/en/en_US/ljspeech/medium/MODEL_CARD)
identifies a public-domain dataset. Review upstream component and model
licenses, including GPL obligations, before redistributing.

The optional browser voice depends on installed system voices. If the embedded
browser has no voices, try Chrome or Edge and install an operating-system voice
for the selected language. Typing remains available when local speech is not
supported.

The answer panel also offers **Microsoft Ostap**, a Ukrainian neural voice. To
enable it, create an Azure Speech resource, then add `AZURE_SPEECH_KEY` and
`AZURE_SPEECH_REGION` (the resource's region identifier, such as `westeurope`)
to `backend/.env` and restart the backend. Keep the key out of chat and source
control. Choosing Ostap and pressing play sends the answer text to Microsoft
Azure Speech and may incur charges; it does not enable microphone recognition.
The local and browser voices remain selectable. See Microsoft's
[Speech REST documentation](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-text-to-speech)
for resource setup, supported regions and pricing.
See `backend/README.md` for limits, privacy and configuration.



# [Click here to visit the website](https://doc-compass-bay.vercel.app/)
