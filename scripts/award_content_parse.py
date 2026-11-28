"""Build clean scholarship CMS fields from Awards OCR + parsed grade tiers."""
from __future__ import annotations

import re
from collections import defaultdict
from html import escape

from award_tier_parse import LEVEL_LABELS, ParsedTier, parse_award_tiers

CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]")
SPACE_RE = re.compile(r"[ \t\f\v]+")
BLANK_RE = re.compile(r"\n{3,}")
PDF_TITLE_RE = re.compile(r"\.(?:pdf|docx?)$", re.I)

GENERAL_CRITERIA_RE = re.compile(
    r"(?:General Criteria|Academic Criteria|ELIGIBILITY)\s*[:\-]?\s*(.+?)(?="
    r"\b(?:ASSESSMENT|QUANTUM|Notes?:|APPLICATION|PROGRAMME|TAYLOR|SUNWAY|INTI|Merit Scholarship)\b|$)",
    re.I | re.S,
)
BULLET_RE = re.compile(r"(?:^|\n)\s*[•●▪\-]\s*(.+?)(?=(?:\n\s*[•●▪\-])|\n\n|$)", re.S)
APPLICATION_RE = re.compile(
    r"(?:SCHOLARSHIP\s+APPLICATION\s+PROCESS|How to apply|Application process)"
    r"\s*[:\-]?\s*(.+?)(?="
    r"\b(?:ASSESSMENT|QUANTUM|Notes?:|ELIGIBILITY|PROGRAMME|EXCELLENCE AWARD|MERIT SCHOLARSHIP)\b|$)",
    re.I | re.S,
)
FEE_NOISE_RE = re.compile(
    r"tuition fee|registration fee|hostel|bank transfer|account number|non-refundable|payment details|bursary is a form",
    re.I,
)
HEADING_ONLY_RE = re.compile(
    r"^(?:deadlines?(?:\s+and\s+outcome)?|notes?|important information|table of contents)\.?$",
    re.I,
)
NOTE_RE = re.compile(r"Notes?:\s*(.+?)(?=\b(?:PROGRAMME|TAYLOR|SUNWAY|INTI|APPLICATION|QUANTUM)\b|$)", re.I | re.S)


def clean_title(title: str) -> str:
    value = PDF_TITLE_RE.sub("", title or "")
    value = value.replace("_", " ")
    value = re.sub(r"\s*page\s*\(\d+\)", "", value, flags=re.I)
    value = re.sub(r"\s{2,}", " ", value).strip()
    return value


def clean_ocr(text: str, limit: int = 4000) -> str:
    value = CONTROL_RE.sub(" ", text or "")
    value = value.replace("\xa0", " ").replace("\u200b", "")
    value = SPACE_RE.sub(" ", value)
    value = BLANK_RE.sub("\n\n", value)
    value = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", value)
    value = re.sub(r"\s{2,}", " ", value).strip()
    if len(value) > limit:
        value = value[: limit - 1].rsplit(" ", 1)[0] + "…"
    return value


def _paragraph(text: str) -> str:
    text = clean_ocr(text, limit=6000)
    if not text:
        return ""
    return f"<p>{escape(text).replace(chr(10), '<br>')}</p>"


def _tier_label(row: dict) -> str:
    desc = str(row.get("sd_desc") or "")
    if "|" in desc:
        desc = desc.split("|", 1)[1].strip()
    # "SPM: 8 As and above (RM 8,000)" -> "8 As and above"
    if ":" in desc:
        desc = desc.split(":", 1)[1].strip()
    desc = re.sub(r"\s*\((?:RM[^)]+|[\d.]+%)\)\s*$", "", desc).strip()
    return desc or f"{row.get('sd_count') or 0} As and above"


def _tier_award(row: dict) -> str:
    if row.get("sd_is_amt"):
        amt = float(row.get("sd_amt") or 0)
        return f"RM {amt:,.0f}"
    pct = float(row.get("sd_percentage") or 0)
    return f"{pct:g}%"


def build_criteria_html(tiers: tuple[dict, ...]) -> str:
    if not tiers:
        return ""
    by_level: dict[int, list[dict]] = defaultdict(list)
    for row in tiers:
        by_level[int(row.get("sd_level_id") or 0)].append(row)
    lines: list[str] = []
    for level_id in sorted(by_level):
        label = LEVEL_LABELS.get(level_id, "Entry")
        parts = []
        seen: set[str] = set()
        for row in by_level[level_id]:
            piece = f"{_tier_label(row)} = {_tier_award(row)}"
            if piece in seen:
                continue
            seen.add(piece)
            parts.append(piece)
        if parts:
            lines.append(f"<strong>{escape(label)}</strong> " + " ".join(escape(p) for p in parts))
    return "<br>".join(lines)


def build_award_html(amount_cap: float, percentage_cap: float, tiers: tuple[dict, ...]) -> str:
    bits: list[str] = []
    if amount_cap > 0:
        bits.append(f"Up to RM {amount_cap:,.0f}")
    if percentage_cap > 0:
        bits.append(f"Up to {percentage_cap:g}% tuition fee waiver")
    if not bits and tiers:
        top = max(
            (float(row["sd_amt"]) if row.get("sd_is_amt") else 0) for row in tiers
        )
        top_pct = max(
            (float(row["sd_percentage"]) if not row.get("sd_is_amt") else 0) for row in tiers
        )
        if top > 0:
            bits.append(f"Up to RM {top:,.0f}")
        if top_pct > 0:
            bits.append(f"Up to {top_pct:g}%")
    if not bits:
        return ""
    return _paragraph(" · ".join(bits))


def build_highlights_html(limitation: str, text: str) -> str:
    limitation = clean_ocr(limitation or "", limit=240)
    if limitation and not re.search(r"eligibility not established", limitation, re.I):
        return _paragraph(limitation)
    # Prefer a short brochure-year note over the raw limitation dump.
    year = None
    match = re.search(r"\b(20\d{2})\b", text or "")
    if match:
        year = match.group(1)
    if year:
        return _paragraph(f"Based on the {year} scholarship brochure.")
    if limitation:
        return _paragraph(limitation)
    return ""


def _extract_bullets(block: str, limit: int = 8) -> list[str]:
    items: list[str] = []
    for match in BULLET_RE.finditer(block or ""):
        item = clean_ocr(match.group(1), limit=220)
        if len(item) < 12:
            continue
        if re.search(r"table of contents|what our scholars say|page\s*\d+", item, re.I):
            continue
        items.append(item)
        if len(items) >= limit:
            break
    return items


def build_details_html(text: str, tiers: tuple[dict, ...]) -> str:
    raw = clean_ocr(text or "", limit=12000)
    chunks: list[str] = []

    criteria_bits: list[str] = []
    for match in GENERAL_CRITERIA_RE.finditer(raw):
        bullets = _extract_bullets(match.group(1))
        criteria_bits.extend(bullets)
        if len(criteria_bits) >= 10:
            break
    # Deduplicate while preserving order.
    seen: set[str] = set()
    unique = []
    for item in criteria_bits:
        key = item.lower()
        if key in seen:
            continue
        seen.add(key)
        unique.append(item)
    if unique:
        lis = "".join(f"<li>{escape(item)}</li>" for item in unique[:10])
        chunks.append(f"<h3>Eligibility</h3><ul>{lis}</ul>")

    notes: list[str] = []
    for match in NOTE_RE.finditer(raw):
        block = clean_ocr(match.group(1), limit=800)
        for line in re.split(r"\n|(?<=\.)\s+(?=\d+\.)", block):
            line = clean_ocr(line, limit=260)
            if len(line) < 20 or HEADING_ONLY_RE.match(line):
                continue
            if re.search(r"table of contents|scholars say", line, re.I):
                continue
            notes.append(line)
            if len(notes) >= 6:
                break
        if len(notes) >= 6:
            break
    if notes:
        lis = "".join(f"<li>{escape(item)}</li>" for item in notes[:6])
        chunks.append(f"<h3>Notes</h3><ul>{lis}</ul>")

    if tiers:
        # Compact readable ladder for the details section.
        rows = []
        for row in tiers[:16]:
            level = LEVEL_LABELS.get(int(row.get("sd_level_id") or 0), "Entry")
            rows.append(
                f"<tr><td>{escape(level)}</td>"
                f"<td>{escape(_tier_label(row))}</td>"
                f"<td>{escape(_tier_award(row))}</td></tr>"
            )
        chunks.append(
            "<h3>Award bands</h3>"
            "<table><thead><tr><th>Level</th><th>Requirement</th><th>Award</th></tr></thead>"
            f"<tbody>{''.join(rows)}</tbody></table>"
        )

    if not chunks:
        # Last resort: a short cleaned excerpt instead of the full OCR dump.
        excerpt = clean_ocr(raw, limit=700)
        if excerpt:
            chunks.append(_paragraph(excerpt))
    return "".join(chunks)


def build_application_html(text: str) -> str:
    raw = clean_ocr(text or "", limit=10000)
    for match in APPLICATION_RE.finditer(raw):
        block = match.group(1)
        bullets = [
            item for item in _extract_bullets(block, limit=8)
            if not FEE_NOISE_RE.search(item) and not HEADING_ONLY_RE.match(item)
        ]
        if bullets:
            lis = "".join(f"<li>{escape(item)}</li>" for item in bullets)
            return f"<ul>{lis}</ul>"
        # Numbered process steps: "1 DISCOVER ... 2 APPLICATION ..."
        steps = re.findall(
            r"(?:^|\s)([1-7])\s+([A-Z][A-Z /-]{3,40})\b",
            block,
        )
        if len(steps) >= 3:
            lis = "".join(
                f"<li>{escape(num)}. {escape(label.title())}</li>"
                for num, label in steps[:7]
            )
            return f"<ul>{lis}</ul>"
        cleaned = clean_ocr(block, limit=700)
        if len(cleaned) >= 40 and not FEE_NOISE_RE.search(cleaned):
            return _paragraph(cleaned)
    # Common deadline phrasing even without a heading block.
    deadline = re.search(
        r"Application Deadline\s*[:\-]?\s*(.+?)(?:\n|$)",
        raw,
        re.I,
    )
    if deadline:
        value = clean_ocr(deadline.group(1), limit=200)
        if value and not FEE_NOISE_RE.search(value) and not HEADING_ONLY_RE.match(value):
            return _paragraph("Application deadline: " + value)
    return ""


def build_award_content(
    text: str,
    limitation: str,
    cgpa_bands: dict[int, list[tuple[int, float]]],
) -> dict[str, str]:
    parsed: ParsedTier = parse_award_tiers(text, cgpa_bands)
    # Prefer the strongest parsed grade-tier amount over brochure fee-table noise.
    tier_amount = max(
        (float(row["sd_amt"]) for row in parsed.tiers if row.get("sd_is_amt") and row.get("sd_amt")),
        default=0.0,
    )
    tier_pct = max(
        (float(row["sd_percentage"]) for row in parsed.tiers if not row.get("sd_is_amt") and row.get("sd_percentage")),
        default=0.0,
    )
    amount_cap = tier_amount or parsed.amount_cap
    percentage_cap = tier_pct or parsed.percentage_cap
    return {
        "s_criteria": build_criteria_html(parsed.tiers),
        "s_award": build_award_html(amount_cap, percentage_cap, parsed.tiers),
        "s_highlights": build_highlights_html(limitation, text),
        "s_details": build_details_html(text, parsed.tiers),
        "s_application": build_application_html(text),
    }
