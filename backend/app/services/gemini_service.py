"""Gemini Vision multi-hazard auto-fill analyzer and fallback assistant."""

from __future__ import annotations

import json
from typing import Any

from app.core.config import get_settings

VALID_CATEGORIES = [
    "standing_water",
    "pothole_khadda",
    "road_construction",
    "blocked_drain",
    "street_safety",
    "water_point_fault",
]


def _extract_json_block(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        if cleaned.lower().startswith("json"):
            cleaned = cleaned[4:].strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        cleaned = cleaned[start : end + 1]
    return json.loads(cleaned)


def analyze_report_photo(
    filename: str,
    content_type: str,
    data: bytes,
    language: str = "en",
) -> dict[str, Any]:
    """Multi-label Gemini Vision analysis for Karachi street & water hazards.

    Detects single or multiple simultaneous hazards (e.g. standing_water + pothole_khadda
    + road_construction) and returns structured fields to auto-fill the /report form.
    """
    settings = get_settings()
    if not settings.GEMINI_API_KEY:
        return {
            "is_road_scene": True,
            "primary_category": "standing_water",
            "categories": ["standing_water"],
            "issue_type": "standing_water",
            "suggested_title": "Standing water reported on road",
            "suggested_description": "Visual estimate pending manual confirmation (GEMINI_API_KEY not configured).",
            "severity": "medium",
            "passability": "slow_single_lane",
            "visual_water_level": "unknown_gemini_not_configured",
            "likely_cause": "Unverified (Gemini API key not configured in backend environment).",
            "suggested_action": "Review photo manually and verify location before dispatching crew.",
            "confidence": 0.4,
            "source": "fallback_rule_based",
            "filename": filename,
        }

    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        model_name = (settings.GEMINI_MODEL or "gemini-2.5-flash").strip()
        lang_hint = (
            "Write suggested_title and suggested_description in clear Roman Urdu."
            if language.lower().startswith("ur")
            else "Write suggested_title and suggested_description in concise English."
        )
        prompt = (
            "You are RaaheMehfooz Vision AI analyzing a street or civic-hazard photo from Karachi, Pakistan. "
            "A single photo can contain MULTIPLE hazards at the same time (for example: standing rainwater AND a deep pothole/khadda AND road construction/dug-up trench AND blocked drain). "
            "Inspect carefully and return ONLY valid JSON with these exact keys:\n"
            "- is_road_scene (boolean: false if selfie/indoor/unrelated non-road photo)\n"
            f"- primary_category (one of: {', '.join(VALID_CATEGORIES)})\n"
            f"- categories (non-empty array of ALL applicable labels from: {', '.join(VALID_CATEGORIES)})\n"
            "- suggested_title (string, 5-90 chars, factual)\n"
            "- suggested_description (string, 15-240 chars, factual visible evidence only)\n"
            "- severity (one of: low, medium, high, critical)\n"
            "- passability (one of: all_vehicles, cars_only_bikes_risk, slow_single_lane, impassable_estimate)\n"
            "- visual_water_level (one of: none, shallow_estimate, ankle_estimate, knee_estimate, impassable_estimate, unknown)\n"
            "- likely_cause (short factual string)\n"
            "- suggested_action (short practical string)\n"
            "- confidence (float between 0.0 and 1.0)\n"
            f"{lang_hint} Never invent exact centimeter measurements or GPS coordinates."
        )
        resp = client.models.generate_content(
            model=model_name,
            contents=[
                types.Part.from_bytes(data=data, mime_type=content_type or "image/jpeg"),
                prompt,
            ],
        )
        parsed = _extract_json_block(resp.text or "{}")
        raw_cats = parsed.get("categories") or []
        cats = [c for c in raw_cats if c in VALID_CATEGORIES]
        primary = parsed.get("primary_category")
        if primary not in VALID_CATEGORIES:
            primary = cats[0] if cats else "standing_water"
        if primary not in cats:
            cats.insert(0, primary)

        return {
            "is_road_scene": parsed.get("is_road_scene") is True and bool(raw_cats),
            "primary_category": primary,
            "categories": cats,
            "issue_type": primary,
            "suggested_title": str(parsed.get("suggested_title") or f"{primary.replace('_', ' ').title()} reported")[:140],
            "suggested_description": str(parsed.get("suggested_description") or "")[:500],
            "severity": parsed.get("severity") if parsed.get("severity") in ("low", "medium", "high", "critical") else "medium",
            "passability": parsed.get("passability")
            if parsed.get("passability") in ("all_vehicles", "cars_only_bikes_risk", "slow_single_lane", "impassable_estimate")
            else "slow_single_lane",
            "visual_water_level": str(parsed.get("visual_water_level") or "unknown"),
            "likely_cause": str(parsed.get("likely_cause") or "Visual inspection estimate"),
            "suggested_action": str(parsed.get("suggested_action") or "Proceed cautiously and verify on site."),
            "confidence": round(min(1.0, max(0.0, float(parsed.get("confidence", 0.75)))), 2),
            "source": f"gemini:{model_name}",
            "filename": filename,
        }
    except Exception as exc:
        return {
            "is_road_scene": True,
            "primary_category": "standing_water",
            "categories": ["standing_water"],
            "issue_type": "standing_water",
            "suggested_title": "Road hazard reported (manual check recommended)",
            "suggested_description": f"Gemini Vision unavailable ({type(exc).__name__}); please select hazard types manually.",
            "severity": "medium",
            "passability": "slow_single_lane",
            "visual_water_level": "unknown",
            "likely_cause": f"Gemini analysis unavailable ({type(exc).__name__}).",
            "suggested_action": "Submit report for community/responder verification.",
            "confidence": 0.0,
            "source": "fallback_on_error",
            "filename": filename,
        }


def answer_assistant(question: str, context: dict[str, Any]) -> dict[str, Any]:
    """Fallback Gemini conversational assistant grounded in bounded context."""
    settings = get_settings()
    if not settings.GEMINI_API_KEY:
        top_zones = context.get("zones", [])[:3]
        summary_lines = [
            f"- {z['name']}: rain {z['rain_next_24h_mm']} mm, susceptibility {z['post_rain_susceptibility']}/100 ({z['susceptibility_label']}), safety risk {z['street_safety_risk']}/100 ({z['street_safety_label']})"
            + (" [Active water report]" if z.get("already_water_reported") else "")
            for z in top_zones
        ]
        reply = (
            "RaaheMehfooz deterministic summary (AI keys not configured):\n"
            + "\n".join(summary_lines)
            + "\n\nNote: Scores are relative 0-100 planning indicators, not safety guarantees."
        )
        return {"answer": reply, "provider": "deterministic_fallback", "source": "deterministic_fallback", "map_actions": []}

    try:
        from google import genai

        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        model_name = (settings.GEMINI_MODEL or "gemini-2.5-flash").strip()
        prompt = (
            "You are RaaheMehfooz, a concise Karachi flood, road-hazard (khaddas, construction, blocked drains), and safer-routing assistant. "
            "Reply in the same language as the user (English or Roman Urdu). "
            "Ground EVERY number, hazard, and route advice strictly in the provided bounded JSON context. "
            "Never invent depths, coordinates, timestamps, or claim a route is 100% safe.\n\n"
            f"CONTEXT:\n{json.dumps(context)[:6500]}\n\n"
            f"USER QUESTION:\n{question}"
        )
        resp = client.models.generate_content(model=model_name, contents=prompt)
        return {
            "answer": (resp.text or "").strip(),
            "provider": f"gemini:{model_name}",
            "source": f"gemini:{model_name}",
            "map_actions": [],
        }
    except Exception as exc:
        return {
            "answer": f"AI assistant unavailable ({type(exc).__name__}). Please inspect the live map layers directly.",
            "provider": "fallback_on_error",
            "source": "fallback_on_error",
            "map_actions": [],
        }
