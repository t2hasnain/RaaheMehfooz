# Frontend Plan — Next.js + Firebase (Auth, Firestore, Storage) + Apple-Maps UI

## 1. Tech Stack
- **Framework:** Next.js App Router (TypeScript, Tailwind CSS) in `frontend/my-app`
- **Firebase Client Suite (Blaze Plan):**
  - **Firebase Auth:** Email/Password + free `sendEmailVerification` + **Continue with Google** (`GoogleAuthProvider`) + clean post-login redirect (`?next=...`).
  - **Cloud Firestore:** Real-time `onSnapshot` listeners for `citizen_reports`, `votes`, `feedback`, `users/{uid}`, and `users/{uid}/ai_memory`.
  - **Firebase Storage:** Direct authenticated image uploads for report photos (`/reports/{uid}/{reportId}/...`) and user profile avatars (`/avatars/{uid}/...`), enforced by `storage.rules`.
- **Map Engine:** Leaflet (`Standard Clean Street`, `Esri Satellite Imagery`, and `Hybrid Labels` tile layers — zero API key cost, Apple-Maps-inspired floating controls).
- **Icons & Fonts:** `lucide-react`, `Plus Jakarta Sans`, `Inter`, `JetBrains Mono`.

---

## 2. Security Rules Artifacts (Mandatory Sync)
- **`firestore.rules`** (authored via `firestore-rules-author` subagent) + **`firestore.indexes.json`**:
  - `users/{uid}`: Self read/write profile fields; public minimal display fields (`full_name`, `avatar_url`, contributor counters); block self-escalation of `role`.
  - `users/{uid}/ai_memory/{memoryId}`: Strictly private (`request.auth.uid == uid`).
  - `citizen_reports/{reportId}`: Public read; authenticated verified create with strict enum/coordinate/length checks; **status update to `resolved` allowed ONLY if `request.auth.uid == resource.data.reporter_uid` or user has `responder`/`manager` role**.
  - `votes/{uid}` & `feedback/{feedbackId}`: Authenticated create/update (`1 vote per uid`), length-bounded comments.
- **`storage.rules`** + **`firebase.json`**:
  - Authenticated UID-scoped uploads only, `image/jpeg|png|webp`, `<= 5MB` reports / `<= 2MB` avatars.

---

## 3. Pages & Core UX Flows
1. **`/` — Apple-Maps-Inspired Live Map + Top AI Command Bar + Safer Routing:**
   - **Top Floating AI Bar:** Ask *"Where should I go?"* or *"Shahrah-e-Faisal pe paani ya khadda hai?"* → calls Groq/Gemini with bounded map viewport + top 15 sanitized nearby clusters + user's short/long-term memory → executes map fly-to / route preview actions.
   - **Basemap Switcher:** Instant toggle between **Map (Street)**, **Satellite**, and **Hybrid**, plus Rain/Susceptibility & Safety overlays.
   - **Smart Contributor Cluster Pins:**
     - **Single report:** `[User Avatar] [Hazard Icon] +1`
     - **Multiple nearby reports (~150 m):** `[Most-Liked/Helpful User Avatar] [Primary Hazard Icon] +N`
     - Clicking opens Cluster Drawer: top-voted report hero card (photo from Firebase Storage, Helpful button, feedback list, and **`Mark Fixed` button shown ONLY to the report creator or Responder/Manager**).
   - **Safer Route Panel:** Vehicle selector (`Bike` | `Car` | `Walk`), Origin/Destination, Fastest vs. Lower-Exposure Alternative polylines with **inline Route Hazard Icons** (`Water`, `Khadda`, `Construction`, `Blocked Drain`, `Safety`) and clear Reasons.
2. **`/report` — Gemini Vision Mode Multi-Hazard Reporting:**
   - Choose a stable Karachi area, then confirm the exact live GPS or map pin. The form shows how many community reports share that area.
   - Capture or choose up to four photos. Physical hazards need at least one photo and each photo must pass a time-bounded Gemini scene review; Street Safety photos are optional. The first reviewed photo suggests hazard types and details. Road photos are resized before upload when that reduces file size.
3. **`/login` & `/signup` — Auth & Verification:**
   - Email/Password signup + automatic free verification email screen (with Resend button) + **Continue with Google** + safe redirect back to requested route.
4. **`/profile` — Onboarding Details, Contributor Reputation & AI Memory:**
   - Complete/edit Full Name, Avatar upload, Primary Area, Vehicle Type, Preferred Language.
   - View personal impact stats: **Total Reports**, **Helpful Votes Received**, **Reports Fixed**, **My Reports** (with one-click `Mark Fixed`), and **Long-Term AI Memory** cards (view/add/delete remembered facts).
5. **`/dashboard` — Operations & Responder Triage:**
   - Responder/manager queue for verifying reports, assigning field teams, and viewing citywide analytics. Citizens are directed to the community feed.
6. **`/feed` — Community Reports:**
   - Show all reports with priority 1 GPS/photo and priority 2 map-pin provenance, latest/popular sorting, status filters, helpful votes, feedback and reporter-controlled fixed status.
   - The original reporter can correct title, description, hazard labels, severity, and passability, or delete the report and its stored photos. Report links can be shared and opened directly in the feed.
   - Allow map users to zoom and click a road location before opening `/report`; publish new reports through verified Firebase Auth and Firestore.
