# design.md — RaaheMehfooz Brand & Apple-Maps-Inspired UI/UX System

## 1. Brand Identity
- **Name:** **RaaheMehfooz** (*"Safe Path"*)
- **Tagline:** *Barish ho ya khatra — har safar mehfooz.* (Rain or risk — every journey safe.)
- **Logo Asset:** `frontend/my-app/public/brand/raahemehfooz-logo.jpg` paired with `Plus Jakarta Sans` wordmark (`Raahe` in `#0F172A`, `Mehfooz` in `#0284C7`).
- **Aesthetic Direction:** **Apple Maps Precision × Civic-Tech Clarity** — crisp floating cards (`bg-white/92 backdrop-blur-md`), subtle hairlines (`1px solid #E2E8F0`), smooth rounded corners (`rounded-2xl`), real-time Street/Satellite switching, and tactile contributor cluster pills. Zero neon purple gradients or "AI slop".

---

## 2. Color Tokens & Hazard Semantic Palette
| Token / Role | Hex | Usage |
| --- | --- | --- |
| `--bg-canvas` | `#F8FAFC` | App canvas & light map background |
| `--bg-glass` | `rgba(255,255,255,0.92)` | Apple-style floating map bars & cards (`backdrop-blur-md`, `1px solid #E2E8F0`) |
| `--ink-primary` | `#0F172A` | Primary headings, shield navy, primary CTA |
| `--ink-secondary` | `#475569` | Route reasons, feedback text, descriptions |
| `--ink-muted` | `#64748B` | Provenance chips & timestamps |
| **Standing Water / Rain** | `#0284C7` | Water droplet pins, flood susceptibility, rain forecast |
| **Safer Route / Fixed** | `#059669` / `#10B981` | Recommended lower-exposure route polyline & resolved badge |
| **Pothole (`Khadda`)** | `#D97706` | Amber hazard badge & route warning icon |
| **Road Construction** | `#EA580C` | Construction orange cone/barrier badge & corridor icon |
| **Blocked Drain** | `#0369A1` | Deep slate-blue drainage alert badge |
| **Street Safety / `Chori`** | `#DC2626` | High-alert red shield badge & evening caution zone |

---

## 3. Typography (`next/font/google`)
- **Headings & Brand:** `Plus Jakarta Sans` (`600`, `700`, `tracking-[-0.02em]`)
- **Body, AI Chat & Cards:** `Inter` (`400`, `500`, `600`)
- **Metrics, ETAs, Counts (`+4`), Rainfall & Scores:** `JetBrains Mono` (`tabular-nums`)

---

## 4. Map UI Components (Apple-Maps-Inspired)
1. **Top Floating AI Command Bar (`/`):**
   - Centered floating pill at top of viewport (`max-w-2xl`, `h-12`, `rounded-full`, `#FFFFFF` with crisp border & soft elevation).
   - Sparkle/Compass icon + prompt input: *"Where should I go? Ask about rain, khaddas, construction, or safer routes..."* + quick chips (`Safer route to Saddar`, `Rain & Khaddas nearby`, `اردو`).
   - Expands smoothly downward into a compact conversational AI card showing Groq's answer, cited nearby report clusters, memory badge, and one-tap **Map Action** pills (`Show on Map`, `Preview Safer Route`).
2. **Basemap & Layer Segmented Switcher (Top-Right / Floating):**
   - Apple-style segmented control: **`Map`** (Clean Street) | **`Satellite`** (Esri World Imagery) | **`Hybrid`** (Satellite + Road Labels) + quick layer toggles (`Rain & Flood`, `Reports`, `Safety`).
3. **Smart Contributor Cluster Marker Pill:**
   - Capsule map pin (`bg-white`, `rounded-full`, `shadow-md`, `border-2` colored by primary hazard):
     - **1 Report:** `[24px User Avatar]` + `[Hazard Type Icon]` + **`+1`** (`JetBrains Mono`).
     - **Multiple Reports (~150 m):** `[24px Avatar of Most-Liked/Helpful Reporter]` + `[Primary Hazard Icon]` + **`+N`** (e.g., `+4`).
   - Clicking opens a clean bottom/side sheet showing the **Top Helpful Report** first (with reporter name, badge, Helpful thumbs-up count, feedback count, photo from Firebase Storage) + tabbed list of all corroborating reports at that spot.
4. **Route Hazard Icons (`lucide-react`, `strokeWidth={1.8}`):**
   - `Droplets` → Standing Water / Flood
   - `CircleAlert` / `TriangleAlert` → `Khadda` (Pothole)
   - `Construction` → Road Construction / Dug-up Road
   - `Waves` → Blocked Drain
   - `ShieldAlert` → Street Safety / `Chori` Risk
   - `Wrench` → Water Point Fault

---

## 5. Vision Mode Reporting (`/report`) & User Profile (`/profile`)
- **Gemini Vision Auto-Fill Dropzone:** Upload photo → subtle scanning shimmer → auto-populates **multiple hazard tags** (e.g. `Standing Water` + `Khadda` + `Construction`), severity pill, vehicle passability badge, and editable summary.
- **Profile & Impact Card (`/profile`):** Clean Apple-Card layout showing Avatar, Name, Area, Vehicle Mode, **3 Impact Counters** (`Reports Submitted`, `Helpful Likes`, `Marked Fixed`), **My Reports list** (with owner-only `Mark as Fixed` toggle), and **AI Memory Manager** (view/remove saved long-term preferences).

## 6. Community Feed & Report Provenance
- **Owner controls:** Feed cards for a reporter's live Firebase reports offer Edit, Delete, and Share. Edit affects the report narrative and hazard assessment; location and evidence changes require a new report.
- **Chat routing:** A route question selects map start, end, and vehicle where named, runs the mapped comparison, and shows the lower-exposure recommendation in blue with a light dashed fastest comparison. Show the engine's reasons and report-cluster counts. If mapped roads cannot connect the points, explain that without drawing a guessed route.
- **Report location:** Always show the area selector beside the exact GPS/map pin. Canonical area labels let reports from the same neighborhood accumulate, while map marker `+N` represents reports within the local clustering radius.
- **Photo evidence:** Show up to four photo thumbnails with a primary image in the report form and feed. Review each resized physical-hazard image for a road scene and use the first for detail suggestions. Offer retry when analysis times out. Uploaded photos remain user evidence and every new report starts unverified.
- **Feed (`/feed`):** Show all citizen reports as readable cards with reporter, area, date, hazard, verification and status. Group priority 1 GPS plus uploaded photo reports above priority 2 manually placed map pin reports; older reports with no recorded method follow. Offer Latest / Most Popular sorting within each group and All / Open / In Progress / Fixed / My Reports filters.
- **Discussion:** Show helpful votes and community updates. Only the original reporter or an authorized responder/manager may mark a report fixed. A map click opens the report form with its precise pin, and live GPS plus a successful photo upload is required for priority 1.
- **Imagery honesty:** Satellite and Hybrid use EOxCloudless 2016 archival imagery with visible attribution. They are location context, not evidence that a road hazard is current.
