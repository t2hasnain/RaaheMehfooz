# AGENTS.md — RaaheMehfooz (CodeStorm Karachi)

## 1. Non-Negotiable Security & `.env` Rules
- **NEVER read, open, print, `cat`, `grep`, or inspect any `.env`, `.env.local`, or `.env.production` file.**
- **ONLY read `.env.example`** (in `/frontend` or `/backend`) to check existing environment variable names and structure. Treat values in `.env.example` as fake placeholders for reference and testing by variable name only.
- **Adding new environment variables:** Never add a new env key without asking the user first. Once approved, add the key with a fake placeholder ONLY to `.env.example` and instruct the user to put the real value in their local `.env`.
- **Never hardcode secrets, API keys, Groq/Gemini keys, or Firebase service-account keys** in code, tests, or logs.
- **Never expose `API_SECRET`, `GEMINI_API_KEY`, `GROQ_API_KEY`, or Firebase Admin credentials to the client browser.** In Next.js, server secrets must only be used inside Server Components, Server Actions, or `/app/api/**` route handlers (never `NEXT_PUBLIC_*`).
- **CORS & Auth:** FastAPI must strictly allow `FRONTEND_ORIGIN` via CORS and validate `X-API-Secret` on protected routes.

## 2. Firebase Auth, Firestore & Storage Rules (Mandatory Sync on Every Edit)
- **Database, Auth & Media Stack:** This project uses **Firebase Auth** (Email/Password with free email verification + Continue with Google), **Cloud Firestore**, and **Firebase Storage** (Blaze Plan enabled for report photos & user avatars).
- **Mandatory Firestore Rules Sync (`firestore.rules` + `firestore.indexes.json`):** Whenever ANY Firestore collection, subcollection (`votes`, `feedback`, `ai_memory`), field, query pattern, role, or status ownership flow is added or edited, you **MUST** immediately update `firestore.rules` and `firestore.indexes.json` in the same task.
- **Specialist Delegation:** When authoring or modifying `firestore.rules`, always delegate to the `firestore-rules-author` subagent if available (or follow `firestore-rules-creation` skill).
- **Mandatory Firebase Storage Rules Sync (`storage.rules`):** Whenever ANY Firebase Storage path, upload feature (report images, profile avatars), file size limit, or MIME-type rule is added or edited, you **MUST** immediately update `storage.rules` in the same task:
  - Enforce authenticated uploads scoped by UID (`/reports/{uid}/{reportId}/{fileName}` and `/avatars/{uid}/{fileName}`).
  - Restrict content types strictly to `image/jpeg`, `image/png`, and `image/webp`.
  - Enforce strict file-size caps (`<= 5MB` for report photos, `<= 2MB` for avatars).
- **Zero Open Rules & Strict Status Ownership:**
  - Never ship `allow read, write: if true;` in `firestore.rules` or `storage.rules`.
  - Only the **original reporter (`resource.data.reporter_uid == request.auth.uid`)** or an authorized **Responder/Manager** may mark a report's status as `fixed` / `resolved`. Other authenticated users may only submit helpful votes and feedback documents.

## 3. Bounded AI Context, Dual-Model (Groq + Gemini) & Memory Rules
- **Groq + Gemini Separation:** Use **Groq** (`GROQ_API_KEY`, `GROQ_MODEL`) for ultra-fast conversational chat, Top AI Command Bar routing Q&A, and memory summarization; use **Gemini** (`GEMINI_API_KEY`, `GEMINI_MODEL`) for multimodal **Vision Mode** (multi-hazard photo auto-fill) and fallback reasoning.
- **Bounded Map & Report Access:** Never dump the entire database into LLM prompts. Limit AI map context to current viewport/route corridor and at most **15 sanitized cluster/report summaries**, stripping all private PII (emails, phone numbers, raw auth UIDs).
- **Transparent AI Memory:** Short-term memory stays scoped to the active session; long-term memory (`users/{uid}/ai_memory`) must only store user-helpful commute preferences (saved areas, vehicle type, language) and remain viewable/deletable by that user.

## 4. Branding & UI/UX Rules (Mandatory)
- **Brand Identity:** Always use **RaaheMehfooz** (*"Safe Path"*) branding as defined in `design.md`.
- **Logo:** Use `frontend/my-app/public/brand/raahemehfooz-logo.jpg` paired with `Plus Jakarta Sans` typography (`Raahe` in `#0F172A`, `Mehfooz` in `#0284C7`).
- **Apple-Maps-Inspired Civic Aesthetic:** Follow `design.md` strictly — clean Apple-Maps-style floating panels, Street / Satellite / Hybrid map switcher, contributor avatar cluster pills (`[Avatar] +1` or `[Top-Liked Avatar] +N`), distinct route hazard icons (Water, `Khadda`/Pothole, Construction, Blocked Drain, Safety), provenance chips, and zero neon/purple AI slop.
- **Honest Risk Language:** Never claim a route is "100% safe" or present modeled susceptibility scores as flood probability percentages. Always show data source, age, and reason.

## 5. Architecture & Workflow Constraints
- **Do not reinstall or re-scaffold** Next.js (`/frontend/my-app`) or FastAPI (`/backend`).
- **Library Approval:** Before installing any new npm or pip package, state why it is needed and wait for confirmation.
- Follow `spec.md`, `design.md`, `backend/plan.md`, `backend/task.md`, `frontend/plan.md`, and `frontend/task.md` strictly and complete tasks atomically.
