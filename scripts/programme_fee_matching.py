"""Reconcile the workbook's course options with its published fee schedules."""
from collections import Counter, defaultdict
import re

AMOUNTS = {
    "total": "Published programme total (RM)",
    "tuition": "Programme tuition (RM)",
    "annualTuition": "Annual tuition (RM)",
    "application": "Application fee (RM)",
    "registration": "Registration fee (RM)",
    "resource": "Resource fee (RM)",
    "conditionalNet": "Conditional net payable (RM)",
}
ITEMISED_FEES = {"application": "Application fee", "registration": "Registration fee", "resource": "Resource fee"}
# These rows contain source-specific title truncations, duration variants or called-out options.
# Keep the institution and exact workbook labels in the mapping so an ID alone cannot match a fee.
ALIASES = {
    "C00301": ("INTI", "BA (Hons) Graphic Design 3+0 in collaboration with Sheffield Hallam University, UK", ("3+0 BA (Hons) Graphic Design, Sheffield Hallam University, UK",)),
    "C00308": ("INTI", "Bachelor of Art (Honours) Interior Architecture & Design 3.5+0 in collaboration with Sheffield Hallam University, UK", ("3.5+0 Bachelor of Art (Honours) Interior Architecture & Design, Sheffield Hallam University, UK",)),
    "C00321": ("INTI", "Bachelor of Business (3+0) in collaboration with Swinburne University of Technology, Australia", (
        "3+0 Bachelor of Business, Swinburne University of Technology, AUS",
        "Bachelor of Business 3+0 in Collaboration with Mar, Aug Swinburne University of Technology, AUS Media & Communication",
    )),
    "C00341": ("INTI", "Bachelor of Computer Science (3+0) in collaboration with Swinburne University of Technology, Australia", ("3+0 Bachelor of Computer Science, Swinburne University of Technology, AUS Mar, Aug",)),
    "C00342": ("INTI", "Bachelor of Computer Science (Honours) (Online Learning)", ("Bachelor of Computer Science (Hons) (Online Learning) Biotechnology",)),
    "C00356": ("INTI", "Bachelor of Media and Communication (3+0) in collaboration with Swinburne University of Technology, Australia", (
        "3+0 Bachelor of Media and Communication, Mar, Aug Swinburne University of Technology, AUS",
        "3+0 Bachelor of Media and Communication, Swinburne University of Technology, Mar, Aug AUS",
    )),
    "C00366": ("INTI", "Bachelor of Traditional Chinese Medicine (Hons)", ("Bachelor of Traditional Chinese Medicines (Hons) Jan, Jul",)),
    "C01103": ("Sunway KL", "Australian Matriculation (AUSMAT)", (
        "Australian Matriculation (AUSMAT, January/April)", "Australian Matriculation (AUSMAT, September)",
    )),
    "C01109": ("Sunway KL", "Canadian International Matriculation Programme (CIMP)", (
        "Canadian International Matriculation Programme (CIMP, January/July)",
        "Canadian International Matriculation Programme (CIMP, September)",
    )),
    "C01160": ("Taylor_s University", "Bachelor of Actuarial Studies (Honours)", ("Bachelor of Actuarial Studies (Honours) (3 Years)",)),
    "C01282": ("UCSI College", "Diploma in Real Estate (DRE)", ("Diploma in Real Estate Management",)),
    "C01477": ("University of Cyberjaya (UOC)", "Diploma in Early Childhood Education", ("Diploma in Early Childhood",)),
    "C01490": ("University of Cyberjaya (UOC)", "Foundation in Science (Medicine/Pharmacy)", (
        "Foundation in Science Leading to Medicine", "Foundation in Science Leading to Pharmacy",
    )),
}
SCOPED_OPTIONS = {"C01109"}
MODE = re.compile(r"\b(?:online(?: learning| mode)?|odl|distance learning|part[ -]?time|full[ -]?time|weekend)\b|(?:^|[- ])pt\b", re.I)
INTI_MONTHS = re.compile(r"\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:\s*,\s*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))+\s*$", re.I)
DURATION = re.compile(r"^(\d+(?:\.\d+)?)\s*(years?|months?)(?:\s*,?\s+(\d+(?:\.\d+)?)\s*months?)?[.]?$", re.I)


def words(text):
    return " ".join(re.findall(r"[a-z0-9]+", (text or "").casefold()))


def title_key(name, institution):
    value = name.casefold().replace("&", " and ")
    value = re.sub(r"\s*(?:\(new\)|financial aid available)\s*$", "", value)
    if institution == "INTI":
        value = INTI_MONTHS.sub("", value)
    for short, full in (("sc", "science"), ("a", "arts"), ("eng", "engineering"), ("comm?", "commerce"), ("bus", "business")):
        value = re.sub(rf"\bb\.?\s*{short}\b", "bachelor of " + full, value)
    value = re.sub(r"\bwith\s+(?=honou?rs\b)", "", value)
    honour = bool(re.search(r"\b(?:honou?rs|hons)\b", value))
    value = re.sub(r"\b(?:honou?rs|hons|of|in|and)\b", " ", value)
    return words(value), honour


def campus_key(value):
    label = words(value)
    return "subang" if label == "subang jaya" else label


def study_mode(value):
    matches = {match.group().strip(" -").lower().replace("-", " ") for match in MODE.finditer(value or "")}
    if len(matches) != 1:
        return ""
    name = matches.pop()
    if name in {"odl", "distance learning"} or name.startswith("online"):
        return "online"
    if name in {"pt", "parttime"}:
        return "part time"
    return name


def years(value):
    match = DURATION.fullmatch((value or "").strip())
    if not match:
        return None
    amount, unit, months = match.groups()
    if unit.lower().startswith("month"):
        return float(amount) / 12
    return float(amount) + float(months or 0) / 12


def has_amount(quote):
    return any(quote.get(field) is not None for field in AMOUNTS)


def price(quote):
    """The headline amount and what it represents. Keep annual rates separate from a full-route figure."""
    for field, kind in (("total", "estimate" if quote.get("estimated") else "total"),
                        ("tuition", "tuition"), ("annualTuition", "annual"), ("partial", "partial"),
                        ("conditionalNet", "conditional")):
        if quote.get(field) is not None:
            return quote[field], kind
    return None, None


def programme_quote(row):
    quote = {field: row["Total fees (RM)" if field == "total" else column] for field, column in AMOUNTS.items()}
    basis = row["Fee basis"] or ""
    if quote["annualTuition"] is not None and quote["total"] is not None and "full-course figure =" in basis:
        quote["estimated"] = True
    if quote["total"] is not None and quote["total"] == quote["tuition"] and "amount shown is tuition only" in basis:
        quote["total"] = None
    return {**quote, "year": row["Fee year"], "basis": basis, "conditions": row["Other fees and conditions"]}


def schedule_quote(fee, programme, derive_total):
    quote = {field: fee[column] for field, column in AMOUNTS.items()}
    duration = years(fee["Duration"])
    if derive_total and not duration and not re.search(r"rm\s*[\d,]|year[a-z]", programme["Duration"] or "", re.I):
        duration = programme["Duration (years)"]
    if quote["total"] is None and quote["tuition"] is None and quote["annualTuition"] is not None and duration:
        quote["total"] = round(quote["annualTuition"] * duration, 2)
        quote["estimated"] = True
    return {
        **quote, "year": fee["Fee year"], "basis": fee["Fee basis"], "conditions": fee["Other charges / conditions"],
        "campus": fee["Campus"], "mode": fee["Mode"], "name": fee["Programme as listed"],
        "duration": fee["Duration"], "document": fee["Source document"], "row": fee["_row"],
        "sourceUrl": fee["_links"].get("Source"),
    }


def compatible(programme, fee):
    expected = campus_key(programme["Campus / location"])
    campus = campus_key(fee["Campus"])
    if expected and campus and expected != campus:
        return False
    duration = programme["Duration"] or ""
    requested = study_mode(programme["Name"]) or (study_mode(duration) if "RM" not in duration else "")
    offered = study_mode(fee["Mode"]) or study_mode(fee["Programme as listed"])
    if requested and offered and requested != offered:
        return False
    if requested and not offered and requested != "full time":
        return False
    return True


def same_values(programme, schedule):
    """At least one corresponding headline amount agrees, with no differing shared fee components."""
    comparable = [(programme[field], schedule[field]) for field in AMOUNTS
                  if programme[field] is not None and schedule[field] is not None]
    if not comparable or any(left != right for left, right in comparable):
        return False
    return any(programme[field] is not None and schedule[field] == programme[field]
               for field in ("total", "tuition", "annualTuition", "conditionalNet"))


def unique_schedules(quotes):
    result = {}
    for quote in quotes:
        variant = (words(quote["name"]), campus_key(quote["campus"]), words(quote["mode"]), quote["year"],
                   quote["basis"], tuple(quote[field] for field in AMOUNTS))
        result.setdefault(variant, quote)
    return list(result.values())


def reconcile_fees(programmes, fees, comparisons):
    indexed = defaultdict(list)
    sources = defaultdict(list)
    for fee in fees:
        indexed[fee["Uni"], title_key(fee["Programme as listed"], fee["Uni"])].append(fee)
        sources[fee["Uni"], fee["_links"].get("Source")].append(fee)
    compared = {row["Course ID"]: row for row in comparisons}
    resolutions = {}
    linked = set()
    counts = Counter()

    for programme in programmes:
        identifier = programme["Course ID"]
        institution = programme["Uni"]
        original = programme_quote(programme)
        aliases = ALIASES.get(identifier)
        labels = [programme["Name"]]
        matched_alias = aliases and aliases[:2] == (institution, programme["Name"])
        if matched_alias:
            labels.extend(aliases[2])
        scoped_options = matched_alias and identifier in SCOPED_OPTIONS
        title_matches = list({fee["_row"]: fee for label in labels
                              for fee in indexed[institution, title_key(label, institution)]}.values())
        candidates = [fee for fee in title_matches if compatible(programme, fee)]
        selected_source = programme["_links"].get("Selected fee source")
        source_matches = [
            fee for fee in candidates
            if selected_source and fee["_links"].get("Source") == selected_source
            and (original["year"] is None or fee["Fee year"] == original["year"])
        ]

        # When the workbook selected an amount, require both its source and fee values to agree.
        matches = [schedule_quote(fee, programme, True) for fee in source_matches]
        corroborated = unique_schedules([quote for quote in matches if same_values(original, quote)])
        if not corroborated and not source_matches and selected_source and has_amount(original):
            # Verify an existing workbook selection even if the title in its source is abbreviated.
            # This fallback cannot assign a missing quote or choose between equally priced rows.
            corroborated = unique_schedules([
                quote for fee in sources[institution, selected_source]
                if compatible(programme, fee) and fee["Fee year"] == original["year"]
                and same_values(original, quote := schedule_quote(fee, programme, True))
            ])
        primary = original
        options = []
        status = "programme selection"
        if has_amount(original) and not scoped_options:
            if len(corroborated) == 1:
                schedule = corroborated[0]
                # The selected programme fee remains authoritative. Verified missing components can be filled.
                primary = {**schedule, **{field: value for field, value in original.items() if value not in (None, "")}}
                status = "checked against Fees"
                linked.add(schedule["row"])
            elif source_matches:
                status = "programme selection with differing or multiple Fees rows"
            if identifier in compared:
                primary["comparison"] = compared[identifier]["Selection / issue"]
        else:
            if scoped_options:
                primary = {**original, **dict.fromkeys(AMOUNTS)}
            schedules = [(fee, schedule_quote(fee, programme, len(candidates) == 1)) for fee in candidates]
            schedules = [(fee, quote) for fee, quote in schedules if has_amount(quote)]
            selected_rows = {fee["_row"] for fee in source_matches}
            chosen = unique_schedules([quote for _, quote in schedules if quote["row"] in selected_rows]) or unique_schedules([quote for _, quote in schedules])
            if len(chosen) == 1 and (
                bool(selected_source and chosen[0]["row"] in selected_rows)
                or not chosen[0]["campus"] or bool(programme["Campus / location"])
            ):
                primary = chosen[0]
                linked.add(primary["row"])
                status = "filled from Fees"
            elif chosen:
                # With no programme-specific selection, retain all named quotes instead of assuming a single price.
                options = sorted(chosen, key=lambda quote: (-(quote["year"] or 0), quote["campus"] or "", quote["name"], quote["row"]))
                linked.update(quote["row"] for quote in options)
                status = "published fee options"
            elif title_matches and not candidates:
                status = "campus or mode differs"
            else:
                status = "no matched price"

        counts[status] += 1
        resolutions[identifier] = {"primary": primary, "options": options, "status": status,
                                   "candidateRows": [fee["_row"] for fee in candidates]}

    comparable_rows = {row for resolution in resolutions.values() for row in resolution["candidateRows"]}
    return resolutions, {
        **counts,
        "fee_rows": len(fees),
        "fee_rows_linked_to_programme_titles": len(comparable_rows),
        "fee_rows_used_for_quotes": len(linked),
    }
