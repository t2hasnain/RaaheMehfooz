"""Groq-ONLY Top AI Command Bar with bounded map context + short/long-term memory.

Strict separation:
- Groq handles ALL conversational chat, route Q&A, and memory extraction.
- Gemini handles ONLY multimodal Vision Mode image analysis (gemini_service.py).
"""

from __future__ import annotations

import json
import re
from collections import deque
from datetime import datetime, timezone
from typing import Any, Optional

from app.core.config import get_settings

MAX_SHORT_TERM_TURNS = 10
MAX_CLUSTERS_IN_PROMPT = 15

# Reliable Groq chat models to try if GROQ_MODEL is unset or returns 404
GROQ_CHAT_FALLBACK_MODELS = [
    "openai/gpt-oss-20b",
    "openai/gpt-oss-120b",
    "qwen/qwen3.8-27b",
]

# In-memory short-term session store (sliding window per session_id)
_SHORT_TERM_SESSIONS: dict[str, deque[dict[str, Any]]] = {}

# Canonical Karachi neighborhoods & common Roman Urdu spelling variants
KARACHI_LANDMARKS: dict[str, tuple[str, float, float]] = {
    "agra taj": ("Agra Taj Colony / Lyari", 24.8648, 66.9885),
    "agra tag": ("Agra Taj Colony / Lyari", 24.8648, 66.9885),
    "bihar colony": ("Bihar Colony / Lyari", 24.8710, 66.9940),
    "lyari": ("Lyari", 24.8675, 66.9935),
    "liyari": ("Lyari", 24.8675, 66.9935),
    "naya nazimabad": ("Naya Nazimabad", 24.9595, 67.0165),
    "naya nazmabad": ("Naya Nazimabad", 24.9595, 67.0165),
    "north nazimabad": ("North Nazimabad", 24.9380, 67.0390),
    "nazimabad": ("Nazimabad", 24.9145, 67.0320),
    "north karachi": ("North Karachi", 24.9800, 67.0600),
    "surjani": ("Surjani Town", 25.0050, 67.0630),
    "nursery": ("Nursery / Shahrah-e-Faisal", 24.8615, 67.0731),
    "shahrah-e-faisal": ("Shahrah-e-Faisal", 24.8655, 67.0785),
    "gulshan": ("Gulshan-e-Iqbal", 24.9182, 67.0971),
    "university road": ("University Road", 24.9205, 67.1015),
    "johar": ("Gulistan-e-Johar", 24.9200, 67.1340),
    "azizabad": ("Azizabad / FB Area", 24.9301, 67.0588),
    "saddar": ("Saddar / I.I. Chundrigar", 24.8535, 67.0151),
    "clifton": ("Clifton / Boat Basin", 24.8195, 67.0285),
    "dha": ("DHA Karachi", 24.8050, 67.0550),
    "korangi": ("Korangi", 24.8350, 67.1180),
    "malir": ("Malir", 24.8890, 67.1850),
    "site": ("SITE Industrial Area", 24.9060, 66.9980),
    "orangi": ("Orangi Town", 24.9460, 66.9920),
    "liaquatabad": ("Liaquatabad", 24.9080, 67.0430),
    "pechs": ("PECHS / Tariq Road", 24.8715, 67.0595),
    "garden": ("Garden East / West", 24.8725, 67.0220),
    "kharadar": ("Kharadar", 24.8540, 66.9960),
    "mauripur": ("Mauripur Road", 24.8620, 66.9580),
}


def get_session_history(session_id: str) -> list[dict[str, Any]]:
    q = _SHORT_TERM_SESSIONS.get(session_id)
    return list(q) if q else []


def clear_session_history(session_id: str) -> None:
    _SHORT_TERM_SESSIONS.pop(session_id, None)


def _append_session_turn(session_id: str, role: str, content: str) -> None:
    if session_id not in _SHORT_TERM_SESSIONS:
        _SHORT_TERM_SESSIONS[session_id] = deque(maxlen=MAX_SHORT_TERM_TURNS * 2)
    _SHORT_TERM_SESSIONS[session_id].append(
        {
            "role": role,
            "content": content[:800],
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )


def sanitize_clusters_for_ai(clusters: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Strip PII and strictly cap cluster count so full DB is never dumped into LLM."""
    sanitized: list[dict[str, Any]] = []
    for c in clusters[:MAX_CLUSTERS_IN_PROMPT]:
        top = c.get("top_report") or {}
        sanitized.append(
            {
                "cluster_id": c.get("cluster_id"),
                "area": c.get("area"),
                "lat": round(float(c.get("lat", 0.0)), 4),
                "lng": round(float(c.get("lng", 0.0)), 4),
                "report_count": c.get("report_count", 1),
                "primary_category": c.get("primary_category"),
                "categories": c.get("categories", []),
                "severity": top.get("severity", "medium"),
                "title": str(top.get("title", ""))[:100],
                "helpful_count": c.get("total_helpful", 0),
                "feedback_count": c.get("total_feedback", 0),
                "status": top.get("status", "open"),
            }
        )
    return sanitized


def extract_mentioned_landmarks(question: str) -> list[tuple[str, float, float]]:
    """Find distinct Karachi landmarks mentioned in the question in order of appearance."""
    q = question.lower()
    hits: list[tuple[int, str, float, float]] = []
    seen_labels: set[str] = set()
    # Check longer keys first so "naya nazimabad" matches before "nazimabad"
    for key in sorted(KARACHI_LANDMARKS.keys(), key=len, reverse=True):
        idx = q.find(key)
        if idx != -1:
            label, lat, lng = KARACHI_LANDMARKS[key]
            if label not in seen_labels:
                seen_labels.add(label)
                hits.append((idx, label, lat, lng))
    hits.sort(key=lambda x: x[0])
    return [(label, lat, lng) for _, label, lat, lng in hits]


def extract_origin_destination(question: str) -> Optional[tuple[tuple[str, float, float], tuple[str, float, float]]]:
    """Parse directional origin -> destination from English & Roman Urdu route queries.

    Handles:
    - "from Lyari Agra Taj to Naya Nazimabad" -> (Lyari, Naya Nazimabad)
    - "best route for Naya Nazimabad from Lyari Agra Tag" -> (Lyari, Naya Nazimabad)
    - "Lyari se Naya Nazimabad" -> (Lyari, Naya Nazimabad)
    """
    q = question.lower()

    # Case 1: "... for/to <DEST> from <ORIGIN>"
    m_for_from = re.search(r"\b(?:for|to)\s+(.+?)\s+\bfrom\s+(.+?)(?:[?.!,]|$)", q)
    if m_for_from:
        dest_hits = extract_mentioned_landmarks(m_for_from.group(1))
        orig_hits = extract_mentioned_landmarks(m_for_from.group(2))
        if orig_hits and dest_hits and orig_hits[0][0] != dest_hits[0][0]:
            return orig_hits[0], dest_hits[0]

    # Case 2: "... from <ORIGIN> to/for <DEST>"
    m_from_to = re.search(r"\bfrom\s+(.+?)\s+\b(?:to|for)\s+(.+?)(?:[?.!,]|$)", q)
    if m_from_to:
        orig_hits = extract_mentioned_landmarks(m_from_to.group(1))
        dest_hits = extract_mentioned_landmarks(m_from_to.group(2))
        if orig_hits and dest_hits and orig_hits[0][0] != dest_hits[0][0]:
            return orig_hits[0], dest_hits[0]

    # Case 3: Roman Urdu "<ORIGIN> se <DEST>" or "<ORIGIN> to <DEST>"
    m_se = re.search(r"(.+?)\s+\b(?:se|to)\s+(.+?)(?:[?.!,]|$)", q)
    if m_se:
        orig_hits = extract_mentioned_landmarks(m_se.group(1))
        dest_hits = extract_mentioned_landmarks(m_se.group(2))
        if orig_hits and dest_hits and orig_hits[0][0] != dest_hits[0][0]:
            return orig_hits[0], dest_hits[0]

    # Fallback: first and last distinct mentioned landmarks
    all_hits = extract_mentioned_landmarks(question)
    if len(all_hits) >= 2 and all_hits[0][0] != all_hits[-1][0]:
        return all_hits[0], all_hits[-1]
    return None


def infer_long_term_memory_facts(question: str) -> list[dict[str, str]]:
    """Extract lightweight, transparent commute preference facts for optional Firestore saving."""
    q = question.lower()
    facts: list[dict[str, str]] = []
    if any(w in q for w in ("bike", "motorbike", "motorcycle", "125", "70cc", "cd70")):
        facts.append({"key": "vehicle_type", "value": "motorbike (sensitive to khaddas & ankle-deep water)", "source": "inferred"})
    elif any(w in q for w in ("car", "sedan", "civic", "corolla", "alto", "mehran")):
        facts.append({"key": "vehicle_type", "value": "car (avoid flooded lanes & deep water)", "source": "inferred"})

    if any(w in q for w in ("kya", "kidhar", "kidhaar", "barish", "paani", "khadda", "raasta", "jaon", "jaoon")):
        facts.append({"key": "preferred_language", "value": "Roman Urdu", "source": "inferred"})

    m_home = re.search(r"(?:live in|from|home is in|rehta hoon|ghar)\s+([a-zA-Z\-\s]{3,28})", q)
    if m_home:
        area_guess = m_home.group(1).strip().title()
        if len(area_guess) >= 3:
            facts.append({"key": "frequent_area", "value": area_guess, "source": "inferred"})
    return facts


def infer_map_actions(question: str) -> list[dict[str, Any]]:
    """Derive deterministic map UI actions (fly_to, toggle_view) from user prompt."""
    q = question.lower()
    actions: list[dict[str, Any]] = []
    landmarks = extract_mentioned_landmarks(question)
    for label, lat, lng in landmarks[:2]:
        actions.append({"type": "fly_to", "label": f"Focus {label}", "lat": lat, "lng": lng, "zoom": 14})
    if "satellite" in q:
        actions.append({"type": "toggle_view", "label": "Switch to Satellite", "view": "satellite"})
    return actions


def _deterministic_summary(zones: list[dict[str, Any]], computed_route: Optional[dict[str, Any]]) -> str:
    lines: list[str] = []
    if computed_route and computed_route.get("safer_alternative"):
        safer = computed_route["safer_alternative"]
        lines.append(
            f"Lower-exposure route: {safer['distance_km']} km (~{safer['eta_min']} min)."
        )
        for r in computed_route.get("reasons", [])[:3]:
            lines.append(f"- {r}")
    else:
        for z in zones[:3]:
            lines.append(
                f"- {z['name']}: rain {z['rain_next_24h_mm']} mm, susceptibility {z['post_rain_susceptibility']}/100 ({z['susceptibility_label']}), safety risk {z['street_safety_risk']}/100"
            )
    lines.append("Note: Relative exposure indicators only, not a 100% safety guarantee.")
    return "\n".join(lines)


def chat_with_groq_and_memory(
    question: str,
    session_id: str,
    zones: list[dict[str, Any]],
    clusters: list[dict[str, Any]],
    disclaimer: str,
    viewport_bbox: Optional[list[float]] = None,
    active_route: Optional[dict[str, Any]] = None,
    long_term_memory: Optional[list[dict[str, Any]]] = None,
    computed_route_for_query: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    """Answer user map/route query STRICTLY via Groq (never Gemini) with bounded context + memory."""
    bounded_clusters = sanitize_clusters_for_ai(clusters)
    history = get_session_history(session_id)
    suggested_facts = infer_long_term_memory_facts(question)
    map_actions = infer_map_actions(question)

    bounded_context = {
        "disclaimer": disclaimer,
        "viewport_bbox": viewport_bbox,
        "active_route_summary": active_route,
        "computed_route_for_question": computed_route_for_query,
        "user_long_term_memory": (long_term_memory or [])[:10],
        "zones": zones[:8],
        "nearby_hazard_clusters_capped": bounded_clusters,
    }

    settings = get_settings()
    groq_key = (settings.GROQ_API_KEY or "").strip()
    configured_model = (settings.GROQ_MODEL or "").strip()

    candidate_models: list[str] = []
    if configured_model:
        candidate_models.append(configured_model)
    for m in GROQ_CHAT_FALLBACK_MODELS:
        if m not in candidate_models:
            candidate_models.append(m)

    answer_text: str | None = None
    provider = "deterministic_fallback"
    last_err: str | None = None

    if groq_key:
        from groq import Groq

        client = Groq(api_key=groq_key)
        system_prompt = (
            "You are RaaheMehfooz, Karachi's civic flood, multi-hazard road (standing water, khaddas/potholes, "
            "road construction, blocked drains, street safety/chori risk), and lower-exposure routing AI assistant. "
            "Reply concisely and accurately in the user's language (English or Roman Urdu). "
            "STRICT GROUNDING RULES:\n"
            "1. ALWAYS respect the exact origin -> destination direction from computed_route_for_question (NEVER flip origin and destination).\n"
            "2. Cite ONLY the actual distance_km, eta_min, road_names, and reasons from computed_route_for_question (or active_route_summary) and nearby_hazard_clusters_capped. NEVER invent road names or numbers.\n"
            "3. If road_names are provided in computed_route_for_question, list those exact Karachi roads in order.\n"
            "4. Never claim a route is '100% safe' or present susceptibility scores as flood probability percentages."
        )
        messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
        for turn in history[-6:]:
            messages.append({"role": turn["role"], "content": turn["content"]})
        messages.append(
            {
                "role": "user",
                "content": f"BOUNDED_MAP_CONTEXT:\n{json.dumps(bounded_context)[:5500]}\n\nQUESTION: {question}",
            }
        )

        for model_name in candidate_models:
            try:
                completion = client.chat.completions.create(
                    model=model_name,
                    messages=messages,
                    temperature=0.25,
                    max_tokens=500,
                )
                text = (completion.choices[0].message.content or "").strip()
                if text:
                    answer_text = text
                    provider = f"groq:{model_name}"
                    break
            except Exception as exc:
                last_err = f"{type(exc).__name__}"
                continue

    if not answer_text:
        answer_text = _deterministic_summary(zones, computed_route_for_query)
        provider = f"deterministic_fallback({last_err or 'no_groq_key'})"

    _append_session_turn(session_id, "user", question)
    _append_session_turn(session_id, "assistant", answer_text)

    return {
        "answer": answer_text,
        "provider": provider,
        "session_id": session_id,
        "short_term_turns": len(get_session_history(session_id)) // 2,
        "context_limits": {
            "clusters_sent": len(bounded_clusters),
            "max_clusters_allowed": MAX_CLUSTERS_IN_PROMPT,
            "pii_stripped": True,
        },
        "map_actions": map_actions,
        "suggested_memory_facts": suggested_facts,
    }
