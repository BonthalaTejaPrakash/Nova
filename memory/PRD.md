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
- Landing page (/): sticky glass header + mobile menu, hero with pulsing Jarvis orb + waitlist form, task-terminal showcase (animated task timeline + offline callout), 9-card bento features grid, architecture stack diagram, integrations marquee, 4-tier pricing (PRO inverted), FAQ accordion, footer
- data-testids on all interactive/key elements
- Tested: iteration_1 — backend 100%, frontend 100%

## User Personas
- Indie builders / power users wanting an always-on AI agent
- Prospects evaluating the product pre-launch (waitlist)

## Backlog (prioritized)
- P0: Auth + basic NOVA dashboard shell (login → workspace)
- P0: AI chat using user's OpenRouter/NVIDIA keys (free models) — via integration_expert; keys to be stored in backend/.env, never frontend
- P1: Task engine (background tasks with states QUEUED/RUNNING/COMPLETED), task history UI
- P1: Model provider settings screen (provider, key, model, fallback)
- P2: Memory, skills, automations, device dashboard, Jarvis voice mode, admin panel

## Notes / Decisions
- Pricing shown is indicative placeholder launch pricing (disclaimer on page); billing not implemented.
- No fake features: waitlist is the only live functionality; no "Connected" integration claims on page.
