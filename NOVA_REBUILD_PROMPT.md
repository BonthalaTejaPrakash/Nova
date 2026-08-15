# NOVA AI OS — SINGLE REBUILD PROMPT (everything built so far, step by step)

Copy-paste this whole prompt to rebuild the exact app:

---

Build "NOVA AI OS" — a full-stack web app (React + FastAPI + MongoDB) for an always-on autonomous AI agent platform. Dark, premium, minimal design: background #050505, white CTAs, Outfit font for headings, JetBrains Mono for technical accents, Inter for body. No purple gradients, no clutter. Every interactive element gets a kebab-case data-testid.

STEP 1 — LANDING PAGE (route /)
- Sticky glass header: pulsing white dot + "NOVA AI OS" wordmark, nav (Product, Features, Architecture, Pricing, FAQ), Sign In link, white "Join Waitlist" button, mobile hamburger menu.
- Hero: mono overline "ALWAYS-ON AUTONOMOUS AGENT PLATFORM", huge light heading "Your personal AI operating system. Running even when you're not.", waitlist email form, live counter "X builders already waiting" (from GET /api/waitlist/count), pulsing radial-gradient AI orb with expanding rings on the right, subtle grid background.
- Showcase: fake-terminal card "nova://tasks/tsk_8f2a · RUNNING" with an animated task timeline (Understanding request ✓, Planning ✓, Searching web ✓, Reading sources ✓, Analyzing ●, Creating report ○, Sending to Telegram ○) + an "YOUR DEVICE: OFFLINE → CLOUD TASK CONTINUE / DEVICE TASK WAITING_FOR_DEVICE" callout.
- Features: 9-card bento grid (Always-On Task Engine, Persistent Memory, Subagents, Sandboxed Tools, Model Router, Device Network, Automations, Human Approval, Jarvis Mode) with lucide icons.
- Architecture: vertical stack diagram USER → WEB APPLICATION → SECURE CONNECTION → VPS ALWAYS ONLINE → NOVA CORE → AGENT ENGINE → grid of TOOLS/MEMORY/SKILLS/AUTOMATIONS/SUBAGENTS/INTEGRATIONS.
- Integrations: infinite CSS marquee of Telegram, Slack, Discord, WhatsApp, Email, GitHub, GitLab, Google, Microsoft, Salesforce, MCP Servers, Webhooks (react-icons).
- Pricing: FREE $0 / STARTER $12 / PRO $39 (inverted white card, POPULAR badge) / BUSINESS Custom, with feature checklists + "indicative pre-launch pricing" disclaimer.
- FAQ accordion (shadcn) + footer with "SYSTEM STATUS: ● ONLINE".

STEP 2 — WAITLIST BACKEND + RESEND EMAILS
- POST /api/waitlist {email} → EmailStr validation, lowercase, 409 on duplicate, store in Mongo. GET /api/waitlist/count.
- On signup, fire-and-forget (asyncio.create_task): (a) dark NOVA-branded confirmation email to the signup, (b) admin alert email to ADMIN_EMAIL — both via Resend SDK, sender onboarding@resend.dev. If RESEND_API_KEY missing, log "not configured" and skip gracefully (never fail the signup).

STEP 3 — DUAL AUTHENTICATION
- JWT email/password: POST /api/auth/register {email,password≥6,name} and /api/auth/login → httpOnly cookies access_token (60min) + refresh_token (7d), samesite=none secure; bcrypt hashing; brute-force lockout (5 fails per ip:email = 15 min, 429); POST /api/auth/refresh; POST /api/auth/logout; unique index on email; admin user seeded on startup from ADMIN_EMAIL/ADMIN_PASSWORD env.
- Google social login (Emergent-managed): "Continue with Google" → auth.emergentagent.com redirect → callback URL fragment #session_id= → POST /api/auth/session exchanges it (X-Session-ID header to the Emergent session-data endpoint), upserts user, stores session_token in user_sessions (7d expiry), sets session_token cookie.
- get_current_user accepts: access_token cookie, session_token cookie, or Authorization: Bearer (either token type). GET /api/auth/me.
- Frontend: AuthContext (user null=checking/false=guest/object), ProtectedRoute, AuthCallback for the OAuth hash, /auth page with SIGN IN / CREATE ACCOUNT tabs + Google button, axios instance with withCredentials + auto-refresh-on-401 interceptor.

STEP 4 — DASHBOARD (route /dashboard, protected)
- Top bar (logo, user email, logout) + icon sidebar tabs: NOVA Chat, Tasks, Automations, Memory, Devices, Settings.
- "WHILE YOU WERE AWAY" dismissible panel: on login, previous_login_at is tracked; GET /api/dashboard/away returns tasks completed/failed + notifications since the previous login.

STEP 5 — AI CHAT (streaming, multi-provider)
- POST /api/chat/stream {session_id?, message} → SSE: data:{text} chunks, then event:done {session_id} or event:error {message}.
- Providers (OpenAI-compatible /chat/completions): OpenRouter (https://openrouter.ai/api/v1, default model "openrouter/free") and NVIDIA NIM (https://integrate.api.nvidia.com/v1). Per-user model settings {primary, fallback} stored in Mongo; if primary yields nothing, automatically retry with fallback.
- System prompt: "You are NOVA, an always-on personal AI operating system..." + injects the user's 10 latest memories as known facts. Honest about unbuilt features.
- Persists chat_sessions + messages; each chat creates a task record (RUNNING→COMPLETED/FAILED) + notification. GET /api/chat/sessions, GET /api/chat/sessions/{id}/messages.
- Chat UI: session list sidebar, New chat, streamed typing, user bubbles white, assistant bubbles dark bordered, error bubbles red.

STEP 6 — VOICE MODE (browser-native, free)
- Mic button (push-to-talk): Web Speech API SpeechRecognition — transcript auto-sends to chat; red pulsing state while listening; disabled with tooltip if browser unsupported.
- Speaker toggle: when on, speak the full assistant reply via speechSynthesis after streaming completes.

STEP 7 — BACKGROUND RESEARCH TASKS (survive browser close)
- POST /api/tasks/research {prompt} → task QUEUED, runs server-side via asyncio.create_task: events pushed to the task doc (Understanding request → Searching the web → Read N sources → Analyzing and writing report → Report ready); real web search via ddgs (DuckDuckGo, no key); LLM writes a cited plain-text report with primary→fallback model logic; result + sources + model_used saved; notification on completion/failure. GET /api/tasks, GET /api/tasks/{id}.
- Tasks tab UI: research prompt input + Research button, task list polling every 5s, status badges (QUEUED amber / RUNNING white / COMPLETED green / FAILED red), expandable detail with PROGRESS timeline, scrollable REPORT, SOURCES links.

STEP 8 — SCHEDULED AUTOMATIONS
- POST /api/automations {prompt, schedule_type: hourly|daily|weekly, run_at_utc "HH:MM", weekday 0-6}; compute next_run_at in UTC; GET list; POST /{id}/toggle (pause/resume, recompute next run); DELETE.
- Server-side scheduler: asyncio loop every 60s finds due active automations, advances next_run_at + last_run_at, then executes each as a research task (results land in Tasks + notifications + While You Were Away).
- Automations tab UI: prompt + frequency + local time input (converted to UTC), list with schedule description, next/last run local times, ACTIVE/PAUSED badge, pause/play + delete.

STEP 9 — MODEL SETTINGS
- GET /api/settings/models → per-user settings, available model catalogs (OpenRouter free list + NVIDIA NIM list), providers_configured flags. PUT saves {primary, fallback|null} (provider pattern-validated).
- Settings tab UI: CONFIGURED badges per provider, primary picker (provider + model selects), "Enable fallback model" checkbox + fallback picker, Save with toast.

STEP 10 — HONESTY & MISC
- Devices tab: real GET /api/devices (empty) → "No devices connected · NOVA DEVICE AGENT — COMING SOON" + planned capabilities grid. Never fake connected states, results, or progress.
- Memory tab: CRUD (content + category fact/preference/project/procedure), injected into chat context.
- All backend routes prefixed /api; Mongo docs use custom string ids (user_id, task_id...), always query with {"_id": 0}; datetimes as UTC ISO strings; CORS locked to the frontend origin; secrets only in backend/.env.

ENV KEYS NEEDED: MONGO_URL, DB_NAME, CORS_ORIGINS, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, RESEND_API_KEY, SENDER_EMAIL, OPENROUTER_API_KEY, OPENROUTER_MODEL, NVIDIA_API_KEY (backend) + REACT_APP_BACKEND_URL (frontend).
