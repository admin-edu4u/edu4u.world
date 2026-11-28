"""Parse scholarship amount / grade tiers from Awards eligibility text."""
from __future__ import annotations

import re
from dataclasses import dataclass

IMPORT_MAX_DESC = "workbook-award-max"
IMPORT_TIER_DESC = "workbook-tier"
LEVEL_LABELS = {
    1: "SPM",
    2: "IGCSE / O-Level",
    3: "STPM",
    4: "UEC",
    5: "Foundation",
    6: "Diploma",
}

AMOUNT_RE = re.compile(
    r"(?:RM|MYR)\s*([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]+)?|[0-9]+(?:\.[0-9]+)?)",
    re.I,
)
PERCENT_RE = re.compile(r"(?<![A-Za-z0-9])(\d{1,3}(?:\.\d+)?)\s*%")
# OSSC / ATAR thresholds look like "95% and above", not award rates.
PERCENT_THRESHOLD_RE = re.compile(
    r"(?<![A-Za-z0-9])(\d{1,3}(?:\.\d+)?)\s*%\s*(?:and|&)\s+above",
    re.I,
)
# Merit / talent interview waivers should not become published max caps.
WAIVER_PERCENT_RE = re.compile(
    r"(?:full\s+scholarship|(?:100|70|50)\s*%\s*tuition\s+fee\s+waiver)",
    re.I,
)
UPTO_AMOUNT_RE = re.compile(
    r"Up to\s*(?:RM|MYR)\s*(?P<amt>[0-9]{1,3}(?:,[0-9]{3})*|[0-9]+)",
    re.I,
)
# Grade band rows used in Taylor-style quantum tables (amounts often listed above).
PAREN_GRADE_ROW_RE = re.compile(
    r"(?:(?P<a_plus>\d{1,2})\s*A\+\s*/\s*)?(?P<count>\d{1,2})\s*\(\s*A\+?\s*,\s*A\s*,\s*A-\s*\)"
    r"(?:\s*(?:and|&)\s+above)?",
    re.I,
)
# Top band: 8A+ / 9 (A+, A, A-) and above ... Up to RM 15,000
OR_BAND_AS_AMOUNT_RE = re.compile(
    r"(?P<a_plus>\d{1,2})\s*A\+\s*/\s*(?P<count>\d{1,2})\s*\(\s*A\+?\s*,\s*A\s*,\s*A-\s*\)"
    r"(?:\s*(?:and|&)\s+above)?"
    r"(?:(?![0-9]{1,2}\s*A\+?\s*/\s*[0-9]|\bUp to\s*RM).){0,140}?"
    r"Up to\s*(?:RM|MYR)\s*(?P<amt>[0-9]{1,3}(?:,[0-9]{3})*|[0-9]+)",
    re.I,
)

# Keep grade↔award pairs tight so fee-table OCR noise does not invent tiers.
_AS_GAP = r"[^\d%]{0,28}?"
_AS_GAP_AMT = r"(?:(?!semester|per\s+semester|total\s+tuition).){0,40}?"

# SPM / IGCSE style: 8As and above ... 50%  OR  8 A's ... RM5,000
# Do not treat 8A+ / 8A* as a plain "8A" band.
AS_PERCENT_RE = re.compile(
    r"(?P<count>\d{1,2})\s*A['’]?s?(?![+*A-Za-z])(?:\s*(?:and|&|or)\s+above)?"
    rf"{_AS_GAP}(?P<pct>\d{{1,3}}(?:\.\d+)?)\s*%",
    re.I,
)
AS_AMOUNT_RE = re.compile(
    r"(?P<count>\d{1,2})\s*A['’]?s?(?![+*A-Za-z])(?:\s*(?:and|&|or)\s+above)?"
    rf"{_AS_GAP_AMT}(?:Up to\s*)?(?:RM|MYR)\s*(?P<amt>[0-9]{{1,3}}(?:,[0-9]{{3}})*|[0-9]+)",
    re.I,
)
# Taylor-style: 8 (A+, A, A-) ... Up to RM 8,000
PAREN_AS_AMOUNT_RE = re.compile(
    r"(?P<count>\d{1,2})\s*\(\s*A\+?\s*,\s*A\s*,\s*A-\s*\)"
    rf"(?:\s*(?:and|&)\s+above)?"
    rf"{_AS_GAP_AMT}(?:Up to\s*)?(?:RM|MYR)\s*(?P<amt>[0-9]{{1,3}}(?:,[0-9]{{3}})*|[0-9]+)",
    re.I,
)
PAREN_AS_PERCENT_RE = re.compile(
    r"(?P<count>\d{1,2})\s*\(\s*A\+?\s*,\s*A\s*,\s*A-\s*\)"
    rf"{_AS_GAP}(?P<pct>\d{{1,3}}(?:\.\d+)?)\s*%",
    re.I,
)
# 8A+/A (Min 6A+) ... 75%
APLUS_AS_PERCENT_RE = re.compile(
    r"(?P<count>\d{1,2})\s*A\+?\s*/\s*A(?:\s*\([^)]*\))?"
    rf"{_AS_GAP}(?P<pct>\d{{1,3}}(?:\.\d+)?)\s*%",
    re.I,
)
APLUS_AS_AMOUNT_RE = re.compile(
    r"(?P<count>\d{1,2})\s*A\+?\s*/\s*A(?:\s*\([^)]*\))?"
    rf"{_AS_GAP_AMT}(?:Up to\s*)?(?:RM|MYR)\s*(?P<amt>[0-9]{{1,3}}(?:,[0-9]{{3}})*|[0-9]+)",
    re.I,
)
# Compact: 3A’s to 5A’s (25%) | 6A’s & 7A’s (35%)
RANGE_AS_PERCENT_RE = re.compile(
    r"(?P<low>\d{1,2})\s*A['’]?s?\s*(?:to|-|–|&)\s*(?P<high>\d{1,2})\s*A['’]?s?"
    r"\s*\(\s*(?P<pct>\d{1,3}(?:\.\d+)?)\s*%\s*\)",
    re.I,
)
SINGLE_AS_PERCENT_RE = re.compile(
    r"(?P<count>\d{1,2})\s*A['’]?s?\s*\(\s*(?P<pct>\d{1,3}(?:\.\d+)?)\s*%\s*\)",
    re.I,
)

CGPA_PERCENT_RE = re.compile(
    r"(?:≥\s*)?CGPA\s*(?P<cgpa>\d(?:\.\d{1,2})?)\s*(?:[–\-:/]|and\s+above|or\s+above|&\s*above)?"
    r"\s*(?P<pct>\d{1,3}(?:\.\d+)?)\s*%",
    re.I,
)
CGPA_AMOUNT_RE = re.compile(
    r"(?:≥\s*)?CGPA\s*(?P<cgpa>\d(?:\.\d{1,2})?)\s*(?:[–\-]|and\s+above|or\s+above|&\s*above)?"
    rf"{_AS_GAP_AMT}(?:RM|MYR)\s*(?P<amt>[0-9]{{1,3}}(?:,[0-9]{{3}})*|[0-9]+)",
    re.I,
)
CGPA_UPTO_AMOUNT_RE = re.compile(
    r"≥\s*CGPA\s*(?P<cgpa>\d(?:\.\d{1,2})?)\s*[^\dR]{0,24}?Up to\s*(?:RM|MYR)\s*(?P<amt>[0-9]{1,3}(?:,[0-9]{3})*|[0-9]+)",
    re.I,
)

# Infer qualification context near a match.
SPM_HINT = re.compile(r"\b(?:SPM|SPMV|Sijil\s+Pelajaran)\b", re.I)
IGCSE_HINT = re.compile(r"\b(?:IGCSE|O[-\s]?Level|GCE\s*O)\b", re.I)
STPM_HINT = re.compile(r"\b(?:STPM|Matriculation|A[-\s]?Level)\b", re.I)
UEC_HINT = re.compile(r"\bUEC\b", re.I)
FOUNDATION_HINT = re.compile(r"\bFoundation\b", re.I)
DIPLOMA_HINT = re.compile(r"\bDiploma\b", re.I)
CGPA_HINT = re.compile(r"\bCGPA\b", re.I)

# 5 - 6 As 30%  (range without repeating the A letter on the left side)
RANGE_NUM_AS_PERCENT_RE = re.compile(
    r"(?P<low>\d{1,2})\s*[-–]\s*(?P<high>\d{1,2})\s*A['’]?s?"
    r"\s*(?P<pct>\d{1,3}(?:\.\d+)?)\s*%",
    re.I,
)


@dataclass(frozen=True)
class ParsedTier:
    amount_cap: float
    percentage_cap: float
    tiers: tuple[dict, ...]


def _money(value: str) -> float:
    return float(value.replace(",", ""))


def _window(text: str, start: int, end: int, radius: int = 160) -> str:
    return text[max(0, start - radius): min(len(text), end + radius)]


def _context_level(text: str, start: int, end: int) -> int:
    window = _window(text, start, end)
    if SPM_HINT.search(window) and not IGCSE_HINT.search(window):
        return 1
    if IGCSE_HINT.search(window) and not SPM_HINT.search(window):
        return 2
    if UEC_HINT.search(window):
        return 4
    if FOUNDATION_HINT.search(window) and not DIPLOMA_HINT.search(window):
        return 5
    if DIPLOMA_HINT.search(window):
        return 6
    if STPM_HINT.search(window):
        return 3
    # Default SPM/IGCSE As to SPM; CGPA defaults handled by caller.
    return 1


def _as_match_allowed(text: str, start: int, end: int) -> bool:
    """Skip As↔% pairs that sit inside CGPA ladder tables."""
    window = _window(text, start, end, 80)
    if CGPA_HINT.search(window) and not SPM_HINT.search(window) and not IGCSE_HINT.search(window):
        return False
    return True


def _spm_grade_id(inclusive_a_minus: bool = True) -> int:
    # A- (3) with is_above counts A+, A, A-. A (2) counts A+ and A only.
    return 3 if inclusive_a_minus else 2


def _igcse_grade_id() -> int:
    # A (22) with is_above counts A* and A.
    return 22


def _uec_grade_id() -> int:
    # A2 (62) with is_above counts A1 and A2 as "As".
    return 62


def _cgpa_band(level_id: int, cgpa: float, bands: dict[int, list[tuple[int, float]]]) -> int | None:
    options = bands.get(level_id) or bands.get(5) or []
    eligible = [(sg_id, threshold) for sg_id, threshold in options if cgpa + 1e-9 >= threshold]
    if not eligible:
        return None
    # Tightest band the student meets (highest threshold).
    eligible.sort(key=lambda item: (-item[1], item[0]))
    return eligible[0][0]


def build_cgpa_bands(subject_grades: list[dict]) -> dict[int, list[tuple[int, float]]]:
    bands: dict[int, list[tuple[int, float]]] = {}
    for row in subject_grades:
        level = int(row.get("sg_s_id") or 0)
        label = str(row.get("sg_grade") or "").strip().lower()
        if not label or level <= 0:
            continue
        match = re.search(r"(\d+(?:\.\d+)?)", label)
        if not match:
            continue
        threshold = float(match.group(1))
        if threshold > 4.0:
            continue
        bands.setdefault(level, []).append((int(row["sg_id"]), threshold))
    for level, values in bands.items():
        values.sort(key=lambda item: (-item[1], item[0]))
    return bands


def parse_award_caps(text: str) -> tuple[float, float]:
    raw = text or ""
    # Prefer explicit "Up to RM" award quantums over every RM mention in the brochure.
    upto = [
        _money(match.group("amt"))
        for match in UPTO_AMOUNT_RE.finditer(raw)
        if 500 <= _money(match.group("amt")) <= 200_000
    ]
    amounts = upto or [
        _money(match)
        for match in AMOUNT_RE.findall(raw)
        if 500 <= _money(match) <= 200_000
    ]
    # Strip interview / merit waiver copy and grade thresholds like "95% and above".
    scrubbed = WAIVER_PERCENT_RE.sub(" ", raw)
    scrubbed = PERCENT_THRESHOLD_RE.sub(" ", scrubbed)
    percentages = [
        float(match)
        for match in PERCENT_RE.findall(scrubbed)
        if 0 < float(match) < 100
    ]
    return (max(amounts) if amounts else 0.0, max(percentages) if percentages else 0.0)


def _cluster_spans(spans: list[tuple[int, int, object]], gap: int = 120) -> list[list[tuple[int, int, object]]]:
    if not spans:
        return []
    spans = sorted(spans, key=lambda item: item[0])
    clusters: list[list[tuple[int, int, object]]] = [[spans[0]]]
    for span in spans[1:]:
        prev = clusters[-1][-1]
        if span[0] - prev[1] <= gap:
            clusters[-1].append(span)
        else:
            clusters.append([span])
    return clusters


def zip_upto_grade_columns(text: str) -> list[tuple[int, float]]:
    """Pair OCR tables where 'Up to RM' amounts sit above grade-count rows."""
    raw = text or ""
    amount_spans = [
        (match.start(), match.end(), _money(match.group("amt")))
        for match in UPTO_AMOUNT_RE.finditer(raw)
        if 500 <= _money(match.group("amt")) <= 200_000
    ]
    grade_spans = [
        (
            match.start(),
            match.end(),
            int(match.group("count")),
        )
        for match in PAREN_GRADE_ROW_RE.finditer(raw)
    ]
    pairs: list[tuple[int, float]] = []
    amount_clusters = _cluster_spans(amount_spans, gap=90)
    grade_clusters = _cluster_spans(grade_spans, gap=90)
    for grades in grade_clusters:
        if len(grades) < 3:
            continue
        g_start = grades[0][0]
        # Prefer an amount cluster that ends just before this grade ladder.
        candidates = [
            cluster for cluster in amount_clusters
            if cluster[-1][1] <= g_start + 40 and g_start - cluster[-1][1] <= 400
        ]
        if not candidates:
            continue
        amounts = min(candidates, key=lambda cluster: g_start - cluster[-1][1])
        if abs(len(amounts) - len(grades)) > 1:
            continue
        size = min(len(amounts), len(grades))
        for index in range(size):
            pairs.append((grades[index][2], amounts[index][2]))
    return pairs


def parse_award_tiers(text: str, cgpa_bands: dict[int, list[tuple[int, float]]]) -> ParsedTier:
    raw = text or ""
    amount_cap, percentage_cap = parse_award_caps(raw)
    found: dict[tuple, dict] = {}

    def _award_label(pct: float | None, amt: float | None) -> str:
        if pct is not None:
            return f"{pct:g}%"
        return f"RM {amt:,.0f}"

    def _as_desc(
        level_id: int,
        count: int,
        pct: float | None,
        amt: float | None,
        grade_id: int | None = None,
    ) -> str:
        level = LEVEL_LABELS.get(level_id, "Entry")
        band = "A+" if grade_id == 1 else "As"
        return f"{IMPORT_TIER_DESC}|{level}: {count} {band} and above ({_award_label(pct, amt)})"

    def _cgpa_desc(level_id: int, cgpa: float, pct: float | None, amt: float | None) -> str:
        level = LEVEL_LABELS.get(level_id, "Entry")
        return f"{IMPORT_TIER_DESC}|{level}: CGPA {cgpa:g} and above ({_award_label(pct, amt)})"

    def _score(row: dict) -> float:
        return float(row["sd_percentage"] if not row["sd_is_amt"] else row["sd_amt"])

    def add_as_tier(
        count: int,
        level_id: int,
        pct: float | None,
        amt: float | None,
        grade_id: int | None = None,
    ):
        if count < 1 or count > 20:
            return
        if pct is not None and not (0 < pct <= 100):
            return
        if amt is not None and not (500 <= amt <= 200_000):
            return
        if pct is None and amt is None:
            return
        if grade_id is None:
            if level_id == 2:
                grade_id = _igcse_grade_id()
            elif level_id == 4:
                grade_id = _uec_grade_id()
            else:
                level_id = 1
                grade_id = _spm_grade_id(True)
        # Collapse duplicate ladders: keep the strongest award per band.
        key = (level_id, count, grade_id, 1, 1 if pct else 0)
        row = {
            "sd_level_id": level_id,
            "sd_count": count,
            "sd_grade": str(grade_id),
            "sd_is_above": 1,
            "sd_percentage": pct or 0,
            "sd_amt": amt or 0,
            "sd_is_amt": 0 if pct else 1,
            "sd_is_manual": 0,
            "sd_desc": _as_desc(level_id, count, pct, amt, grade_id),
        }
        previous = found.get(key)
        if previous is None or _score(row) > _score(previous):
            found[key] = row

    def add_cgpa_tier(cgpa: float, level_id: int, pct: float | None, amt: float | None):
        if not (0 < cgpa <= 4):
            return
        if pct is not None and not (0 < pct <= 100):
            return
        if amt is not None and not (500 <= amt <= 200_000):
            return
        if pct is None and amt is None:
            return
        if level_id not in {3, 5, 6}:
            level_id = 5
        grade_id = _cgpa_band(level_id, cgpa, cgpa_bands)
        if grade_id is None:
            return
        key = (level_id, 1, grade_id, 1, 1 if pct else 0)
        row = {
            "sd_level_id": level_id,
            "sd_count": 1,
            "sd_grade": str(grade_id),
            "sd_is_above": 1,
            "sd_percentage": pct or 0,
            "sd_amt": amt or 0,
            "sd_is_amt": 0 if pct else 1,
            "sd_is_manual": 0,
            "sd_desc": _cgpa_desc(level_id, cgpa, pct, amt),
        }
        previous = found.get(key)
        if previous is None or _score(row) > _score(previous):
            found[key] = row

    for match in AS_PERCENT_RE.finditer(raw):
        if not _as_match_allowed(raw, match.start(), match.end()):
            continue
        add_as_tier(
            int(match.group("count")),
            _context_level(raw, match.start(), match.end()),
            float(match.group("pct")),
            None,
        )
    for match in AS_AMOUNT_RE.finditer(raw):
        if not _as_match_allowed(raw, match.start(), match.end()):
            continue
        add_as_tier(
            int(match.group("count")),
            _context_level(raw, match.start(), match.end()),
            None,
            _money(match.group("amt")),
        )
    for match in OR_BAND_AS_AMOUNT_RE.finditer(raw):
        if not _as_match_allowed(raw, match.start(), match.end()):
            continue
        amt = _money(match.group("amt"))
        # 8A+ / 9 (A+,A,A-): qualify with 9 As (A- and above) or 8 A+.
        add_as_tier(int(match.group("count")), 1, None, amt)
        add_as_tier(int(match.group("a_plus")), 1, None, amt, grade_id=1)
    for match in PAREN_AS_AMOUNT_RE.finditer(raw):
        if not _as_match_allowed(raw, match.start(), match.end()):
            continue
        add_as_tier(int(match.group("count")), 1, None, _money(match.group("amt")))
    for match in PAREN_AS_PERCENT_RE.finditer(raw):
        if not _as_match_allowed(raw, match.start(), match.end()):
            continue
        add_as_tier(int(match.group("count")), 1, float(match.group("pct")), None)
    for match in APLUS_AS_PERCENT_RE.finditer(raw):
        if not _as_match_allowed(raw, match.start(), match.end()):
            continue
        add_as_tier(int(match.group("count")), 1, float(match.group("pct")), None)
    for match in APLUS_AS_AMOUNT_RE.finditer(raw):
        if not _as_match_allowed(raw, match.start(), match.end()):
            continue
        add_as_tier(int(match.group("count")), 1, None, _money(match.group("amt")))
    for match in RANGE_AS_PERCENT_RE.finditer(raw):
        if not _as_match_allowed(raw, match.start(), match.end()):
            continue
        # Use the lower bound so more students qualify at that award rate.
        add_as_tier(int(match.group("low")), 1, float(match.group("pct")), None)
    for match in RANGE_NUM_AS_PERCENT_RE.finditer(raw):
        if not _as_match_allowed(raw, match.start(), match.end()):
            continue
        add_as_tier(int(match.group("low")), 1, float(match.group("pct")), None)
    for match in SINGLE_AS_PERCENT_RE.finditer(raw):
        if not _as_match_allowed(raw, match.start(), match.end()):
            continue
        add_as_tier(int(match.group("count")), 1, float(match.group("pct")), None)

    for count, amt in zip_upto_grade_columns(raw):
        add_as_tier(count, 1, None, amt)

    for match in CGPA_PERCENT_RE.finditer(raw):
        level = _context_level(raw, match.start(), match.end())
        if level not in {3, 5, 6}:
            level = 5 if FOUNDATION_HINT.search(raw[max(0, match.start() - 80): match.end() + 80]) else 3
        add_cgpa_tier(float(match.group("cgpa")), level, float(match.group("pct")), None)
    for match in list(CGPA_AMOUNT_RE.finditer(raw)) + list(CGPA_UPTO_AMOUNT_RE.finditer(raw)):
        level = _context_level(raw, match.start(), match.end())
        if level not in {3, 5, 6}:
            level = 5
        add_cgpa_tier(float(match.group("cgpa")), level, None, _money(match.group("amt")))
    tiers = tuple(sorted(
        found.values(),
        key=lambda row: (
            row["sd_level_id"],
            -row["sd_count"],
            -(row["sd_percentage"] if not row["sd_is_amt"] else 0),
            -(row["sd_amt"] if row["sd_is_amt"] else 0),
        ),
    ))
    tier_amount_cap = max(
        (float(row["sd_amt"]) for row in tiers if row.get("sd_is_amt") and row.get("sd_amt")),
        default=0.0,
    )
    tier_pct_cap = max(
        (float(row["sd_percentage"]) for row in tiers if not row.get("sd_is_amt") and row.get("sd_percentage")),
        default=0.0,
    )
    if tier_amount_cap > amount_cap:
        amount_cap = tier_amount_cap
    # If the brochure is amount-based (Taylor Excellence Award), ignore OCR % noise
    # from OSSC/ATAR columns. Keep % caps only when we also parsed % tiers.
    if tier_pct_cap > 0:
        percentage_cap = max(percentage_cap, tier_pct_cap)
    elif tier_amount_cap > 0:
        percentage_cap = 0.0
    return ParsedTier(amount_cap=amount_cap, percentage_cap=percentage_cap, tiers=tiers)
