"""Infer scholarship study fields and levels from Awards workbook text."""
from __future__ import annotations

import re

TITLE_FIELD_HINTS = (
    (re.compile(r"\bMBBS\b", re.I), ("Medicine",)),
    (re.compile(r"\bBDS\b", re.I), ("Dentistry",)),
    (re.compile(r"\bBPT\b", re.I), ("Physiotherapy",)),
    (re.compile(r"\bBPSY\b", re.I), ("Psychology",)),
    (re.compile(r"\bFIS\b", re.I), ("Foundation", "Science")),
    (re.compile(r"\bAHS\b|\ballied health\b", re.I), ("Physiotherapy", "Nursing", "Pharmacy")),
    (re.compile(r"\bengineering\b", re.I), (
        "Mechanical Engineering",
        "Electrical and Electronic Engineering",
        "Civil Engineering",
        "Mechatronic Engineering",
        "Chemical Engineering",
        "Aerospace Engineering",
    )),
    (re.compile(r"\bcomputer science\b", re.I), ("Computer Science",)),
    (re.compile(r"\bbusiness foundation\b", re.I), ("Business Management/ Administration", "Foundation")),
)

LEVEL_PATTERNS = (
    (1, re.compile(r"\bfoundation\b", re.I)),
    (2, re.compile(r"\b(?:pre[-\s]?u|a[-\s]?levels?|ausmat|uec|stpm|matriculation)\b", re.I)),
    (3, re.compile(r"\bdiploma\b", re.I)),
    (4, re.compile(r"\b(?:bachelor|undergraduate|\bdegree\b|\bug\b|postgraduate|\bpg\b)\b", re.I)),
)

NOISY_LABELS = {
    "arts", "design", "science", "business", "foundation", "english", "safety",
    "marine", "education", "marketing", "counselling", "psychology", "law",
    "music", "nursing", "finance", "accounting",
}

BROAD_FIELD_NAMES = 8
BROAD_MAIN_COUNT = 5


def key(text: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", (text or "").casefold()))


def _cats_by_name(subcategories: list[dict]) -> dict[str, list[dict]]:
    grouped: dict[str, list[dict]] = {}
    for cat in subcategories:
        grouped.setdefault(cat["sc_name"], []).append(cat)
    return grouped


def _pick_cat(name: str, grouped: dict[str, list[dict]], preferred_ids: set[int] | None = None) -> dict | None:
    options = grouped.get(name) or []
    if not options:
        return None
    if preferred_ids:
        for option in options:
            if option["sc_id"] in preferred_ids:
                return option
    return options[0]


def infer_levels(text: str) -> str:
    found: list[str] = []
    for level_id, pattern in LEVEL_PATTERNS:
        if pattern.search(text or ""):
            found.append(str(level_id))
    return ",".join(dict.fromkeys(found))


def infer_study_fields(
    title: str,
    text: str,
    subcategories: list[dict],
    uni_courses: list[dict] | None = None,
) -> tuple[str | None, bool]:
    """Return (comma-separated sub_cat ids or None, is_all_fields)."""
    uni_courses = uni_courses or []
    grouped = _cats_by_name(subcategories)
    preferred_ids = {course["c_sub_cat"] for course in uni_courses if course.get("c_sub_cat")}
    hits: dict[int, dict] = {}

    combined = f"{title}\n{text or ''}"
    title_only = title or ""

    for pattern, names in TITLE_FIELD_HINTS:
        if not pattern.search(title_only):
            continue
        for name in names:
            cat = _pick_cat(name, grouped, preferred_ids)
            if cat:
                hits[cat["sc_id"]] = cat

    # Title-specific flyers should stay narrow.
    if hits and re.search(r"\b(?:MBBS|BDS|BPT|BPSY|BOT|FIS)\b", title_only, re.I):
        return ",".join(str(item) for item in sorted(hits)), False

    haystack = f" {key(combined)} "
    for course in uni_courses:
        name = course.get("c_name") or ""
        token = key(name)
        if len(token) < 12 or not course.get("c_sub_cat"):
            continue
        if f" {token} " not in haystack:
            continue
        cat = next((row for row in subcategories if row["sc_id"] == course["c_sub_cat"]), None)
        if cat:
            hits[cat["sc_id"]] = cat

    for cat in subcategories:
        label = key(cat["sc_name"])
        if label in NOISY_LABELS or len(label) < 8:
            continue
        if f" {label} " in haystack:
            hits[cat["sc_id"]] = cat

    if not hits:
        return None, False

    unique_names = {cat["sc_name"] for cat in hits.values()}
    unique_mains = {cat["sc_main"] for cat in hits.values()}
    if len(unique_names) >= BROAD_FIELD_NAMES or len(unique_mains) >= BROAD_MAIN_COUNT:
        return None, True

    return ",".join(str(item) for item in sorted(hits)), False


def infer_award_scope(
    title: str,
    text: str,
    subcategories: list[dict],
    uni_courses: list[dict] | None = None,
) -> dict:
    study_field, all_fields = infer_study_fields(title, text, subcategories, uni_courses)
    levels = infer_levels(f"{title}\n{text or ''}")
    # If workbook text never mentions a level, leave blank (unknown), not every level.
    return {
        "s_study_field": study_field,
        "s_level_id": levels,
        "all_fields": all_fields,
    }
