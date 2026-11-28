#!/usr/bin/env python3
"""Map the EDU4U Malaysia programme workbook into the existing catalogue tables."""
from collections import Counter, defaultdict
from hashlib import sha256
from html import escape
import json
import re
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from programme_fee_matching import ITEMISED_FEES, price, reconcile_fees, years
from programme_catalogue_facts import linked_quote, verified_curriculum, verified_facts
from award_study_scope import infer_award_scope
from award_content_parse import build_award_content, clean_title
from award_tier_parse import build_cgpa_bands

SHEETS = ("Institutions", "Programmes", "Curriculum", "Fees", "Awards", "Intakes",
          "Source comparison", "Documents", "Read me")
LEVELS = {"Foundation": 1, "Pre-U": 2, "Diploma": 3, "Bachelor's": 4, "Degree transfer": 4}
INSTITUTION_ALIASES = {
    "APU": "Asia Pacific University (APU)",
    "DASEIN": "DASEIN Academy of Art",
    "FCUC": "First City University College",
    "HELP Uni": "Help University (Kuala Lumpur)",
    "Heriot-Watt Malaysia": "Heriot-Watt University Malaysia",
    "Taylor_s University": "Taylor's University Lakeside Campus",
    "UCSI University": "UCSI University (Kuala Lumpur)",
    "University of Cyberjaya (UOC)": "University of Cyberjaya (UOC/CUCMS)",
    "UOW Malaysia": "University of Wollongong Malaysia (UOW)",
    "YTL": "YTL International College of Hotel Management",
}
MONTH_NAMES = (
    "Jan(?:uary)?", "Feb(?:ruary)?", "Mar(?:ch)?", "Apr(?:il)?", "May", "Jun(?:e)?",
    "Jul(?:y)?", "Aug(?:ust)?", "Sep(?:t(?:ember)?)?", "Oct(?:ober)?", "Nov(?:ember)?", "Dec(?:ember)?",
)
MONTH = re.compile(r"\b(?:" + "|".join(f"({name})" for name in MONTH_NAMES) + r")\b", re.I)
MONTH_CONTEXT = re.compile(
    r"^(?:(?:starts? in|available in|yearly:|is)\s+)?(?:\d{1,2}\s+)?(?:" + "|".join(MONTH_NAMES) + r")\b", re.I
)
SUPPORTING_AWARD = re.compile(r"\bagent\b|\bmarketing\b|\bform\b", re.I)
INTERNAL_CALENDAR = re.compile(r"\binternal\b", re.I)
LINK = re.compile(r'^HYPERLINK\("((?:[^"]|"")+)","(?:[^"]|"")*"\)$', re.I)
LOCATION_STATES = {
    "Johor": r"Johor|Iskandar Puteri", "Kedah": r"Kedah",
    "Melaka": r"Melaka", "Negeri Sembilan": r"Negeri Sembilan|Nilai",
    "Perak": r"Perak|Ipoh", "Pulau Pinang": r"Penang|Pulau Pinang",
    "Selangor": r"Selangor|Petaling Jaya|Bandar Sunway|Bandar Utama|Shah Alam|Cyberjaya",
    "Kuala Lumpur": r"Kuala Lumpur|Bukit Jalil", "Putrajaya": r"Putrajaya",
    "Sarawak": r"Sarawak|Miri|Kuching",
}


def read_workbook(path):
    """Read cached Excel values and literal hyperlink destinations without evaluating formulas."""
    result = {}
    with ZipFile(path) as book:
        workbook = ET.fromstring(book.read("xl/workbook.xml"))
        links = {rel.get("Id"): rel.get("Target") for rel in ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
        strings = [
            "".join(node.text or "" for node in item.iterfind(".//{*}t"))
            for item in ET.fromstring(book.read("xl/sharedStrings.xml"))
        ]
        for sheet in workbook.iterfind(".//{*}sheet"):
            name = sheet.get("name")
            if name not in SHEETS:
                continue
            rel = next(value for key, value in sheet.attrib.items() if key.endswith("}id"))
            target = links[rel]
            worksheet = ET.fromstring(book.read(target.lstrip("/") if target.startswith("/") else "xl/" + target))
            headers = {}
            rows = []
            for row in worksheet.iterfind(".//{*}sheetData/{*}row"):
                number = int(row.get("r"))
                if number < 6:
                    continue
                values = {}
                urls = {}
                for item in row.iterfind("{*}c"):
                    col = re.match(r"[A-Z]+", item.get("r"))[0]
                    cached = item.findtext("{*}v")
                    cell_type = item.get("t")
                    value = cached
                    if cached is not None and cell_type == "s":
                        value = strings[int(cached)]
                    elif cell_type == "inlineStr":
                        value = "".join(part.text or "" for part in item.iterfind(".//{*}t"))
                    elif cached is not None and cell_type in ("n", None):
                        value = float(cached)
                        value = int(value) if value.is_integer() else value
                    if cell_type == "e":
                        raise ValueError(f"Excel error in {name}!{item.get('r')}: {value}")
                    formula = LINK.fullmatch(item.findtext("{*}f") or "")
                    if formula:
                        urls[col] = formula[1].replace('""', '"')
                    if value not in (None, ""):
                        values[col] = value
                if number == 6:
                    headers = values
                elif values:
                    rows.append({
                        **{header: values.get(col) for col, header in headers.items()},
                        "_links": {headers[col]: url for col, url in urls.items() if col in headers},
                        "_row": number,
                    })
            result[name] = rows
    if set(result) != set(SHEETS) or any(not rows for rows in result.values()):
        raise ValueError("The workbook is missing expected catalogue data.")
    return result


def key(text):
    return " ".join(re.findall(r"[a-z0-9]+", text.casefold()))


def safe_site(url):
    if not url:
        return None
    parts = urlsplit(url)
    if parts.scheme == "https" and parts.hostname and not parts.username and not parts.password:
        if parts.hostname not in {"docs.google.com", "drive.google.com", "forms.gle"}:
            return url
    return None


def paragraph(value):
    return f"<p>{escape(value).replace(chr(10), '<br>')}</p>" if value else ""


def source_key(row, title_field):
    reference = row["_links"].get("Source") or row[title_field]
    return sha256(f"{row['Uni']}\n{reference}".encode()).hexdigest()[:24]


def documents(rows, title_field):
    result = defaultdict(list)
    for row in rows:
        result[source_key(row, title_field)].append(row)
    return {
        identifier: sorted(parts, key=lambda row: row["Part"])
        for identifier, parts in result.items()
    }


def intake_months(raw):
    if not MONTH_CONTEXT.match(raw) or re.search(r"\b(?:eligible|scholarship|bursary|students)\b", raw, re.I):
        return ""
    # Source exceptions and duration notes do not add intake months.
    headline = re.split(r"[;|]", raw, maxsplit=1)[0]
    headline = re.split(r"\b(?:selected courses|course exceptions)\b", headline, maxsplit=1, flags=re.I)[0]
    return ",".join(dict.fromkeys(str(match.lastindex) for match in MONTH.finditer(headline)))


def classify(name, previous, subcategories):
    if previous and previous["c_main_cat"] and previous["c_sub_cat"]:
        return previous["c_main_cat"], previous["c_sub_cat"]
    aliases = {
        "business administration": "Business Management/ Administration",
        "business management": "Business Management/ Administration",
        "business and management": "Business Management/ Administration",
        "actuarial studies": "Actuarial Science",
        "biomedical sciences": "Biomedical",
        "visual effects": "Animation",
        "digital animation": "Animation",
        "cybersecurity": "Cyber Security",
        "electronics engineering": "Electrical and Electronic Engineering",
        "electrical engineering": "Electrical and Electronic Engineering",
        "economics": "Economic",
        "logistics": "Logistic",
        "a levels": "A-Levels",
        "a level": "A-Levels",
        "ausmat": "AUSMAT",
        "australian matriculation": "AUSMAT",
        "mbbs": "Medicine",
        "dental surgery": "Dentistry",
    }
    title = f" {key(name)} "
    ignored = {"arts", "design", "science", "business", "foundation", "english", "safety", "marine"}
    matches = []
    for cat in subcategories:
        label = key(cat["sc_name"])
        candidates = [alias for alias, target in aliases.items() if target == cat["sc_name"]]
        if label not in ignored:
            candidates.append(label)
        for candidate in candidates:
            if f" {candidate} " in title:
                matches.append((len(candidate), cat["sc_main"], cat["sc_id"]))
    matches.sort(reverse=True)
    if not matches or (len(matches) > 1 and matches[0][0] == matches[1][0] and matches[0][1] != matches[1][1]):
        return 0, 0
    return matches[0][1:]


def build_catalogue(book, existing):
    programmes = book["Programmes"]
    institution_names = {row["Institution / folder"] for row in book["Institutions"]}
    programme_ids = {row["Course ID"] for row in programmes}
    if len(institution_names) != len(book["Institutions"]) or len(programme_ids) != len(programmes):
        raise ValueError("Duplicate institution names or workbook course IDs.")
    if any(
        row["Uni"] not in institution_names
        for sheet in SHEETS[1:-1] for row in book[sheet]
    ):
        raise ValueError("A workbook row references an unknown institution.")
    if any(row["Course ID"] not in programme_ids for row in book["Curriculum"] + book["Source comparison"]):
        raise ValueError("An orphan curriculum or fee comparison row was found.")
    if Counter(row["Uni"] for row in programmes) != {
        row["Institution / folder"]: row["Programme / option records"] for row in book["Institutions"]
    }:
        raise ValueError("The programme counts do not match the Institutions sheet.")

    def allocator(records, id_field):
        # Reserve an ID range away from the existing admin sequences.
        next_id = max((202700000, *(row[id_field] for row in records)))
        def allocate():
            nonlocal next_id
            next_id += 1
            return next_id
        return allocate

    def imported(rows):
        return {row["i18n"]["catalogue"]["key"]: row for row in rows if row.get("i18n", {}).get("catalogue", {}).get("key")}

    universities = []
    institution_ids = {}
    old_universities = existing["universities"]
    university_id = allocator(old_universities, "u_id")
    old_uni_by_name = {key(row["u_name"]): row for row in old_universities}
    imported_unis = imported(old_universities)
    malaysia_states = {row["state_name"]: row["state_id"] for row in existing["states"] if row["state_country_id"] == 129}
    for row in book["Institutions"]:
        name = row["Institution / folder"]
        handle = key(name).replace(" ", "-")
        previous = imported_unis.get(handle) or old_uni_by_name.get(key(INSTITUTION_ALIASES.get(name, name)))
        institution_id = previous["u_id"] if previous else university_id()
        institution_ids[name] = institution_id
        locations = [state for state, places in LOCATION_STATES.items() if re.search(rf"\b(?:{places})\b", row["About"], re.I)]
        state = malaysia_states.get(locations[0], 0) if len(locations) == 1 else 0
        # A brand name is not itself a campus location.
        if name == "Raffles" or name == "MCKL / Pykett Campus":
            state = 0
        universities.append({
            "u_id": institution_id, "u_name": name,
            "u_url_code": (previous or {}).get("u_url_code") or handle,
            "u_desc": row["About"], "u_addr": (previous or {}).get("u_addr", ""),
            "u_logo": (previous or {}).get("u_logo"), "u_img": (previous or {}).get("u_img"),
            "u_state": state if locations else (previous or {}).get("u_state", 0), "u_country": 129,
            "u_student": 0, "u_staff": 0, "u_year": "", "u_hours": "",
            "u_has_rank": 0, "u_ranking": None, "u_has_branch": 0, "u_branch": None,
            "u_type": (previous or {}).get("u_type", 0), "u_status": 1,
            "i18n": {"catalogue": {"key": handle, "website": safe_site(row["_links"].get("Official website"))}},
        })

    curriculum = defaultdict(lambda: defaultdict(list))
    for row in book["Curriculum"]:
        curriculum[row["Course ID"]][row["Year / semester / section"]].append(row["Published modules / subjects"])

    old_courses = existing["courses"]
    fee_resolutions, fee_audit = reconcile_fees(programmes, book["Fees"], book["Source comparison"])
    old_by_title = defaultdict(list)
    for row in old_courses:
        old_by_title[row["c_uni"], key(row["c_name"]), row["c_level"]].append(row)
    def programme_key(row):
        return institution_ids[row["Uni"]], key(row["Name"]), LEVELS[row["Level"]]
    title_counts = Counter(map(programme_key, programmes))
    course_id = allocator(old_courses, "c_id")
    imported_courses = imported(old_courses)
    fees = []
    courses = []
    fee_id = allocator(existing["course_fees"], "cf_id")
    existing_fee_ids = {
        (row["cf_c_id"], row["cf_name"]): row["cf_id"] for row in existing["course_fees"] if row["cf_type"] == 2027
    }
    active_subcategories = [cat for cat in existing["sub_cats"] if cat["sc_status"] == 1]
    for row in programmes:
        identifier = row["Course ID"]
        match_key = programme_key(row)
        matches = old_by_title[match_key]
        previous = imported_courses.get(identifier)
        if not previous and len(matches) == 1 and title_counts[match_key] == 1:
            previous = matches[0]
        pk = previous["c_id"] if previous else course_id()
        c_main, c_sub = classify(row["Name"], previous, active_subcategories)
        course_modules = verified_curriculum(row, curriculum[identifier])
        curriculum_html = "".join(
            f"<h3>{escape(section)}</h3><ul>"
            + "".join(f"<li>{escape(line.strip())}</li>" for part in parts for line in part.splitlines() if line.strip())
            + "</ul>" for section, parts in course_modules.items()
        )
        facts = verified_facts(row, course_modules)
        resolved = fee_resolutions[identifier]
        options = [{**option, "sourceUrl": safe_site(option["sourceUrl"])} for option in resolved["options"]]
        quote = resolved["primary"] if options else linked_quote(row, resolved["primary"])
        price_value, price_kind = price(quote)
        if facts["years"] is None and years(quote.get("duration")):
            facts["duration"], facts["years"] = quote["duration"], years(quote["duration"])
        raw_intake = facts["intake"]
        months = intake_months(raw_intake)
        if "Intakes sheet" in raw_intake:
            intake = raw_intake.replace("; see Intakes sheet.", ".")
        else:
            intake = raw_intake if months else "Not confirmed"
        gaps = (row["Missing / conflicting details"] or "").split("; ")
        resolved_gaps = {
            "Full fee amount unavailable": price_kind in {"total", "estimate"} or bool(options),
            "Duration needs confirmation": facts["years"] is not None or bool(facts.get("durationSource")),
            "Intakes need confirmation": bool(facts.get("intakeSource")),
            "Registration not separately itemised": quote.get("registration") is not None,
            "Resource charge not separately itemised": quote.get("resource") is not None,
            "No matched Drive fee schedule": quote.get("document") is not None or bool(options),
            "2027 fee year not established": quote["year"] == 2027 or any(option["year"] == 2027 for option in options),
        }
        details = {
            "key": identifier, "level": row["Level"], "duration": facts["duration"], "intakes": intake,
            "hasIntakeCalendar": "Intakes sheet" in raw_intake,
            "internship": facts["internship"], "campus": facts.get("campus") or row["Campus / location"], "studentCategory": row["Student category"],
            "feeKind": price_kind, "feeYear": quote["year"], "feeBasis": quote["basis"], "tuition": quote["tuition"],
            "annualTuition": quote["annualTuition"],
            "feePartial": quote.get("partial"), "feeBreakdown": quote.get("breakdown"),
            "resourceFeeBasis": row["Resource fee basis"] if quote.get("row") is None or quote["resource"] is not None else None,
            "feeConditions": quote["conditions"], "conditionalNet": quote["conditionalNet"],
            "feeCampus": quote.get("campus"), "feeMode": quote.get("mode"),
            "feeDocument": quote.get("document"), "feeSourceRow": quote.get("row"),
            "feeSource": safe_site(quote.get("sourceUrl")), "feeOptions": options,
            "deals": row["Deals"], "scholarships": row["Scholarships"], "matchingStatus": row["Matching status"],
            "gaps": "; ".join(gap for gap in gaps if gap and not resolved_gaps.get(gap)),
            "outline": row["Programme outline by year"],
            "officialProgramme": safe_site(row["_links"].get("Official programme")),
            "curriculumSource": safe_site(row["_links"].get("Curriculum source")),
            "feeComparison": quote.get("comparison"),
        }
        if identifier == "C00163" and row["Uni"] == "DASEIN":
            details["outline"] = None
            details["matchingStatus"] = "Programme and fees checked against Dasein’s published sources."
        for field in ("intakeSource", "durationSource", "qualificationNote", "qualificationSource"):
            if field in facts:
                details[field] = facts[field]
        if quote.get("annualLabel"):
            details["annualFeeLabel"] = quote["annualLabel"]
        if title_counts[match_key] > 1:
            details["variant"] = " · ".join(filter(None, (row["Campus / location"], identifier)))
        courses.append({
            "c_id": pk, "c_url_code": (previous or {}).get("c_url_code") or identifier.lower(),
            "c_name": row["Name"], "c_uni": match_key[0], "c_level": match_key[2], "c_stream": 0,
            "c_intake": months, "c_duration": round((facts["years"] or 0) * 12, 8),
            "c_award": facts["award"], "c_has_internship": int(not facts["internship"].startswith(("Not listed", "Unlisted"))),
            "c_internship_duration": 0, "c_outline": paragraph(
                "The diploma covers painting, drawing, printmaking, sculpture and art history, and culminates in a final portfolio."
                if identifier == "C00163" and row["Uni"] == "DASEIN" else row["Course description"]),
            "c_is_malaysian": 1, "c_represent_sport": 0, "c_represent_level": 0, "c_talent": 0,
            "c_talent_level": 0, "c_leadership": 0, "c_leadership_level": 0, "c_is_bumiputra": 0,
            "c_amount": (price_value or 0) if price_kind in {"total", "estimate", "tuition"} else 0,
            "c_amount_bumi": 0, "c_amount_international": 0,
            "c_main_cat": c_main, "c_sub_cat": c_sub, "c_core": curriculum_html or None,
            "c_elective": None, "c_other": None, "c_english_required": 0,
            "c_entry_req": paragraph(row["Entry requirements"]), "c_status": 1, "i18n": {"catalogue": details},
        })
        for field, name in ITEMISED_FEES.items():
            if quote[field] is None:
                continue
            fees.append({
                "cf_id": existing_fee_ids.get((pk, name)) or fee_id(), "cf_c_id": pk,
                "cf_type": 2027, "cf_name": name, "cf_amount": quote[field], "cf_amount_bumi": 0,
                "cf_amount_international": 0, "cf_payment_frequency": 0, "cf_status": 1,
            })

    old_awards = imported(existing["scholarships"])
    award_id = allocator(existing["scholarships"], "s_id")
    awards = []
    omitted = []
    courses_by_uni = defaultdict(list)
    for course in courses:
        courses_by_uni[course["c_uni"]].append(course)
    cgpa_bands = build_cgpa_bands([
        row for row in existing.get("subject_grades", [])
        if str(row.get("sg_status")) == "1"
    ])
    for identifier, parts in documents(book["Awards"], "Award / offer document").items():
        row = parts[0]
        title = row["Award / offer document"]
        if SUPPORTING_AWARD.search(title):
            omitted.append(title)
            continue
        previous = old_awards.get(identifier)
        uni_id = institution_ids[row["Uni"]]
        details_text = "\n".join(
            part.get("Detailed eligibility, amount and conditions") or "" for part in parts
        )
        scope = infer_award_scope(title, details_text, active_subcategories, courses_by_uni.get(uni_id, []))
        publishable = bool(scope["s_study_field"]) or bool(scope["all_fields"])
        content = build_award_content(
            details_text,
            row.get("Year / intake limitation") or "",
            cgpa_bands,
        )
        awards.append({
            "s_id": previous["s_id"] if previous else award_id(),
            "s_url_code": "award-" + identifier,
            "s_title": clean_title(title),
            "s_uni_id": uni_id, "s_type": "0", "s_coverage": "0",
            "s_is_corporate": 0, "s_c_name": None, "s_c_logo": None, "s_has_interview": 0,
            "s_level_id": scope["s_level_id"] or "",
            "s_study_field": scope["s_study_field"],
            "s_criteria": content["s_criteria"] or None,
            "s_award": content["s_award"] or None,
            "s_application": content["s_application"] or None,
            "s_requirement": row["Year / intake limitation"],
            "s_highlights": content["s_highlights"] or None,
            "s_details": content["s_details"] or None,
            # Keep unclear awards inactive (draft) until study fields are confirmed.
            "s_status": 1 if publishable else 98,
            "i18n": {
                "catalogue": {
                    "key": identifier,
                    "year": row["Source year"],
                    "allFields": bool(scope["all_fields"]),
                    "draftReason": None if publishable else "unclear-study-fields",
                },
            },
        })

    old_intakes = {}
    for row in existing["university_intakes"]:
        if row["ui_level_id"] != 0 or not (row["ui_month"] or "").startswith("{"):
            continue
        document = json.loads(row["ui_month"])
        if document.get("key"):
            old_intakes[document["key"]] = row["ui_id"]
    intake_id = allocator(existing["university_intakes"], "ui_id")
    intakes = []
    internal_calendars = 0
    for identifier, parts in documents(book["Intakes"], "Calendar / intake document").items():
        row = parts[0]
        if INTERNAL_CALENDAR.search(row["Calendar / intake document"]):
            internal_calendars += 1
            continue
        payload = {
            "key": identifier, "title": row["Calendar / intake document"], "year": row["Source year"],
            "text": "\n\n".join(part["Published calendar text"] for part in parts),
        }
        intakes.append({
            "ui_id": old_intakes.get(identifier) or intake_id(), "ui_uni_id": institution_ids[row["Uni"]],
            "ui_level_id": 0, "ui_month": json.dumps(payload, ensure_ascii=False), "ui_status": 1,
        })

    # Related legacy rows without an equivalent verified record are archived by the caller.
    active = {"universities": universities, "courses": courses, "course_fees": fees,
              "scholarships": awards, "university_intakes": intakes}
    return active, {"source_rows": {name: len(rows) for name, rows in book.items()},
                    "published_rows": {name: len(rows) for name, rows in active.items()},
                    "fee_reconciliation": fee_audit,
                    "supporting_award_documents": len(omitted), "internal_intake_calendars": internal_calendars,
                    "unclassified_programmes": sum(not row["c_main_cat"] for row in courses)}
