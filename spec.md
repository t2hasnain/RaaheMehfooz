# spec.md — RaaheMehfooz (Karachi Flood, Multi-Hazard Road Intelligence & AI Safe Routing)

## 1. Problem Statement
In Karachi, commuters, motorbike riders, delivery drivers, and ambulances face compounding daily and monsoon hazards:
1. **Rain & Standing Water:** Commuters cannot tell whether water is *already* standing on a road or which low-lying corridors will flood after upcoming rain.
2. **Everyday Road Hazards (`Khaddas` & Construction):** Deep potholes (*khaddas*), dug-up roads, open construction trenches, and overflowing/blocked drains damage vehicles and stall traffic—especially when hidden under rainwater.
3. **Street Safety ("Chori / Snatching" Risk):** Blindly rerouting into unfamiliar, poorly lit side streets increases exposure to snatching and roadside hazards.

**RaaheMehfooz** (*Safe Path*) unites **real-time citizen hazard reporting (with Firebase Storage photos + multi-label Gemini Vision), contributor reputation, Apple-Maps-style Street/Satellite live views, dual-risk safer routing, and a map-aware Groq + Gemini AI assistant with short- and long-term memory**.

---

## 2. User Accounts, Profiles & Community Reputation
- **Authentication (Firebase Auth — 100% Free Tier Auth):**
  - **Email & Password Signup** with automatic free **Email Verification** (`sendEmailVerification`).
  - **Continue with Google** one-tap sign-in with automatic redirect back to active route/page.
- **Onboarding & User Profile (`users/{uid}`):**
  - After signup, users complete key profile details: **Full Name**, **Profile Photo** (stored in Firebase Storage), **Primary Karachi Area**, **Default Travel Mode** (`Motorbike` | `Car` | `rickshaw_transit` | `Walk`), and **Preferred Language** (`English` | `Roman Urdu / اردو`).
  - **Contributor Impact Dashboard on Profile:**
    - `reports_count`: Total hazard reports submitted.
    - `helpful_votes_received`: Total **"Helpful"** likes received across their reports from fellow citizens.
    - `resolved_count`: Number of reports confirmed fixed/cleared.
- **Feedback, Helpful Votes & Strict Report Status Ownership:**
  - Any signed-in verified user can mark a report **Helpful (+1)** and post short structured **Community Feedback** (e.g., *"Still flooded 10 mins ago"*, *"Khadda filled temporarily"*).
  - **Strict Status Control:** Marking a report's official status as **`fixed` / `resolved`** is restricted **ONLY to the original reporter who created it** (or an authorized **Responder/Manager**). Other users cannot hijack or close someone else's report.

---

## 3. Multi-Hazard Taxonomy & Gemini Vision Auto-Fill Mode
- **Supported Hazard Types (Single or Combined):**
  1. `standing_water` — Standing rainwater / flooded lane
  2. `pothole_khadda` — Pothole / road crater (*Khadda*)
  3. `road_construction` — Ongoing road construction / dug-up trench / barriers
  4. `blocked_drain` — Clogged storm drain / overflowing gutter
  5. `street_safety` — Poor lighting / high snatching (*chori*) risk stretch
  6. `water_point_fault` — Broken community water point (QR or map pin)
- **Gemini Vision Mode (Multi-Label Auto-Fill):**
  - User uploads/takes a photo (stored in **Firebase Storage** under `/reports/{uid}/{reportId}/...`).
  - **Gemini Vision** inspects the image and detects **one OR multiple simultaneous hazards** (e.g., a single photo showing *Standing Water + Deep Khadda + Construction Barriers*).
  - Automatically fills the form: **Detected Hazard Tags (multi-select)**, **Suggested Title**, **Severity** (`low` | `medium` | `high` | `critical`), **Vehicle Passability** (`all_vehicles` | `cars_only_bikes_risk` | `slow_single_lane` | `impassable_estimate`), **Visual Description**, and **Confidence Score** (allowing user edits before final submit).

---

## 4. Apple-Maps-Inspired Live Map, Satellite View & Smart Profile Clustering
- **Real-Time Multi-View Map (`/`):**
  - Apple-Maps-inspired clean UI with instant switcher between **Standard Street Map**, **High-Resolution Satellite View**, and **Hybrid Labels View**, plus toggles for **Post-Rain Flood Susceptibility**, **Open-Meteo Rain**, **Street Safety Zones**, and **Hospitals/Facilities**.
- **Smart Contributor Cluster Markers:**
  - **Single Report at Location:** Marker displays **`[Reporter Profile Avatar] +1`** alongside the **Hazard Type Icon**.
  - **Multiple Reports at Same Spot (~150 m radius):** Marker clusters them automatically and displays **`[Top Contributor Avatar — user with most Helpful likes & feedback] +N`** (e.g., `[Avatar] +5`) + primary **Hazard Icon**. Tapping opens the cluster sheet featuring the highest-voted report at the top, followed by all other reports and community feedback.
- **Route Comparison & Inline Route Hazard Icons:**
  - Compares **Fastest Route** vs. **Lower-Exposure Safer Alternative** (tailored to user's vehicle type, e.g., Motorbike vs. Car).
  - Places clear **Hazard Type Icons** directly along affected route segments (`Water`, `Khadda`, `Construction`, `Blocked Drain`, `Safety Risk`) and explains the exact **Reasons** why the safer route avoids them.

---

## 5. Top AI Command Bar (Groq + Gemini) & Short/Long-Term Memory
- **Top Floating AI Bar:**
  - Positioned at the top of the map (`"Where should I go? Ask about rain, khaddas, construction, or safer routes..."`).
  - **Bounded Map & Report Access:** Receives current map bounds, active route comparison, weather summary, and a **strictly capped list (max 15) of sanitized nearby report clusters** (never full database dumps or private user emails/UIDs).
  - Can return structured **Map Actions** (`fly_to_area`, `compare_route`, `toggle_satellite`, `highlight_cluster`).
- **Dual-AI Engine:**
  - **Groq API:** Powers sub-second conversational answers, route guidance ("Where should I go right now?"), and bilingual English / Roman Urdu chat.
  - **Gemini API:** Powers **Vision Mode** multi-hazard photo inspection and serves as fallback reasoning engine.
- **Short-Term & Long-Term AI Memory:**
  - **Short-Term Memory:** Session conversation history + live viewport, selected origin/destination, and active hazard filters.
  - **Long-Term Memory (`users/{uid}/ai_memory`):** Remembers user's vehicle type (e.g., *"Rides a 125cc bike — avoid deep khaddas and ankle-deep water"*), frequent destinations (Home, Office, University), and preferred language. Users can view and delete memory items anytime from their profile.

---

## 6. Security, Storage & Privacy Gates
- **Firestore & Storage Rules Always Synced:** `firestore.rules`, `firestore.indexes.json`, and `storage.rules` must be updated on every schema or upload change (zero open rules; strict MIME & file-size limits on Firebase Storage).
- **Honest Risk Language:** Relative 0–100 susceptibility scores are never presented as flood probability percentages, and routes are always labeled **"Lower-Exposure Alternative"**, never "100% Safe".
