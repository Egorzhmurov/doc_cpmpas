# Backend

Requires Node.js 20 or later. Run `npm install`, copy `.env.example` to `.env`,
then run `npm start` (or `npm run dev`). Configuration in `backend/.env` takes
precedence over the legacy repository-root `.env`; environment variables take
precedence over both. Relative `DB_PATH` values are resolved from `backend`.

Set a long, random `JWT_SECRET` of at least 32 characters. Production rejects
missing, short, or example secrets; development uses an ephemeral secret when
one is not configured, invalidating tokens on restart. `CORS_ORIGIN` is a single
explicit allowed origin. The existing analyzer and question routes require
`LLM_API_KEY` and optionally `LLM_BASE_URL` and `LLM_MODEL`; without a key they
return 503 while the roadmap API remains available.

Document URLs must resolve exclusively to public IP addresses and use HTTP(S)
on port 80 or 443. Redirects are checked and pinned separately; HTTPS
downgrades, compressed or non-HTML responses, responses over 2 MiB and requests
exceeding 15 seconds are rejected. The extracted title, headings and text are
sent to the configured LLM provider. Only one HTML page and at most 25,000
characters of its readable text are analyzed; private, login-protected,
JavaScript-rendered, and other inaccessible pages may not be usable, and a
partially rendered page may yield incomplete results. Answers may be wrong.

The analyzer keeps extracted text and its generated roadmap in a bounded
in-memory cache for up to 30 minutes. The opaque document ID is a bearer
capability; anyone possessing it can ask about that document until expiration.
Do not analyze sensitive pages on an untrusted deployment. Restart, eviction,
or a request routed to a different process loses this context; reanalyze the
page. Use shared, access-controlled storage and distributed rate limiting
before deploying multiple processes.
Questions use the extracted page text and up to 8,000 characters of the
generated roadmap, as well as the selected topic; none is a complete site index.

Analyzer progress and aggregate counts are stored in SQLite separately for each
authenticated account or browser-local guest capability. Only hashes of the
capability, document URL and step keys are stored, not raw URLs or document
text; predictable URLs can still be guessed from hashes. Guests lose access
when their browser storage is cleared, and guest data is not automatically
merged into an account. Reanalysis is needed after cache expiry or restart;
matching anchors (or labels where anchors are unavailable) restore saved steps.
AI-generated changes may prevent some matches. Progress requests are limited
to 300 per IP per 15 minutes, per process.

Optional video search requires a Google Cloud project with YouTube Data API v3
enabled and `YOUTUBE_API_KEY` set in `backend/.env`; never put the key in
frontend code or chat. Restrict its use and quota in Google Cloud. Searching
sends model-generated topic search terms to YouTube and consumes API quota.
YouTube relevance-ranked matches are filtered using the subject and available
language metadata, then sorted by publication date. Missing language metadata
is explicitly labeled unknown; a title/description language does not establish
the spoken language. Metadata and relevance can be wrong or incomplete, and
the results are not guaranteed to be the newest relevant videos globally. If a
Ukrainian query finds no suitable matches, one additional search uses the
English technical terms with a Ukrainian language hint, consuming extra quota.
Successful searches are cached in memory for 10 minutes per backend process;
concurrent identical searches share one request. Errors are not cached.
YouTube rate-limit or quota errors are reported separately. Cached search terms
and video results are held in process memory until eviction or restart.

Login/registration and LLM endpoints are limited separately to 30 requests
per IP per 15 minutes. Limits are in-memory and per process, not a distributed
abuse or spending control. Set `TRUST_PROXY_HOPS` only for a verified number
of trusted proxies which sanitize forwarded headers and block direct access.
The default is 0. Logout removes the token from the client; an issued JWT
remains usable until expiry.

Optional Microsoft Ostap playback requires `AZURE_SPEECH_KEY` and
`AZURE_SPEECH_REGION` for an Azure Speech resource. `/api/speech` sends the
requested answer text to the regional Microsoft Speech service as
`uk-UA-OstapNeural` and returns MP3 audio. This can incur Azure charges.
The key stays on the server; requests are limited to 15 per IP per 15 minutes
and 10,000 characters, and are not cached. This public guest-accessible route
is a paid-service proxy: in-memory rate limits alone do not prevent abuse or
unexpected costs on a public deployment. Add appropriate access controls,
distributed limits and Azure spending controls before exposing it publicly.

Run `npm run seed` explicitly to add three public roadmaps. Repeated runs do not
duplicate them. Their dedicated seed author has a disabled password and cannot
log in. Seeded roadmaps are not overwritten on later runs.

`npm test` runs backend tests. List endpoints return arrays; detail, create and
update endpoints return objects. Public roadmap details replace another user's
step notes with empty strings; clones are private and reset progress and notes. Deletes return a
JSON confirmation object. Requests should use JSON and bearer tokens.

On startup, older databases are migrated transactionally: existing NULL values
in the defaulted roadmap and step fields become their new defaults. IDs,
timestamps, and non-NULL data are retained. The migration rejects unexpected
columns rather than discarding them; back up the database before upgrading.
