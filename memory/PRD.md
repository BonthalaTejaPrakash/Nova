# NOVA AI OS — PRD

## Original Problem Statement
Build a landing page for NOVA AI OS — an always-on autonomous AI agent Web OS platform (master prompt describes a full personal AI operating environment: agent engine, always-on task engine, memory, skills, subagents, device network, Jarvis mode/voice, multi-channel gateway (Telegram/Slack/Discord), MCP, automations, admin panel, SaaS plans FREE/STARTER/PRO/BUSINESS, VPS deployment). User request scope for this phase: **landing page**. User skipped clarifications → defaults: marketing landing page + waitlist signup stored in DB.
User also provided API keys (OpenRouter, NVIDIA, "open code") for future AI features — NOT used or stored yet (not needed for landing page). Repos referenced: caveman, claude-mem, ponytail, awesome-llm-apps.

## Architecture
- Backend: FastAPI + MongoDB (motor). Routes prefixed /api.
- Frontend: React 19 (CRA/craco), Tailwind, shadcn/ui (accordion, sonner), framer-motion, lucide-react, react-icons.
- Design: dark Swiss/high-contrast monochrome (#050505 base), Outfit headings, JetBrains Mono technical accents, white CTAs. Guidelines at /app/design_guidelines.json.

## Implemented (June 2026)
- POST /api/waitlist (EmailStr validation, 409 duplicate), GET /api/waitlist/count
- Landing page (/): sticky glass header + mobile menu, hero with pulsing Jarvis orb + waitlist form + live waitlist counter, task-terminal showcase (animated task timeline + offline callout), 9-card bento features grid, architecture stack diagram, integrations marquee, 4-tier pricing (PRO inverted), FAQ accordion, footer
- data-testids on all interactive/key elements
- Resend emails: waitlist confirmation to signup + admin alert to ADMIN_EMAIL (fire-and-forget, non-blocking). LIMITATION: Resend account in testing mode — only delivers to the Resend account owner's email until a domain is verified at resend.com/domains
- Dual auth: JWT email/password (access 60min + refresh 7d httpOnly cookies, brute-force lockout 5/15min, admin seeding) AND Emergent-managed Google login (session_token cookie + user_sessions collection). Shared users collection with custom user_id
- Dashboard (/dashboard, protected): NOVA Chat (streaming SSE via OpenRouter free model `openrouter/free`, sessions + history, memory injected into system prompt), Tasks (real task records per chat, RUNNING/COMPLETED/FAILED), Memory CRUD, Devices (honest empty state, DEVICE AGENT COMING SOON), While You Were Away panel (tasks + notifications since previous login)
- API keys in backend/.env only: OPENROUTER_API_KEY, RESEND_API_KEY, JWT_SECRET; CORS locked to frontend origin
- Tested: iteration_1 (landing 100%), iteration_2 (auth/chat/dashboard 19/19 backend + all frontend flows 100%)

## User Personas
- Indie builders / power users wanting an always-on AI agent
- Prospects evaluating the product pre-launch (waitlist)

## Backlog (prioritized)
- P0: Verify Resend sender domain so emails deliver to real recipients (currently testing-mode limited)
- P1: Background/long-running task engine (tasks that survive browser close), task detail view
- P1: Model provider settings screen (provider, key, model, fallback); NVIDIA key unused so far
- P2: Skills, automations/cron, device agent registration, Jarvis voice mode, admin panel, MCP

## Notes / Decisions
- Pricing shown is indicative placeholder launch pricing (disclaimer on page); billing not implemented.
- No fake features: waitlist is the only live functionality; no "Connected" integration claims on page.
