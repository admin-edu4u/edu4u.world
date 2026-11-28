"""Corrections backed by a named workbook row or a verified institution source."""
import json
from pathlib import Path
import re

from programme_fee_matching import price, years

DASEIN_INTAKES = "https://www.dasein.edu.my/admissions/important-dates"
DASEIN_FAQ = "https://www.dasein.edu.my/admissions/faq"
FINE_ART_MQA = "https://www2.mqa.gov.my/mqr/english/epapar.cfm?IdAkrKP=3794&NoRujA=A6145"
DASEIN_ART_DIPLOMAS = {
    "C00160": "Diploma in Animation",
    "C00162": "Diploma in Digital Media",
    "C00163": "Diploma in Fine Art",
    "C00164": "Diploma in Graphic Design",
    "C00165": "Diploma in Illustration",
}
# These amounts appear in the workbook-linked Diploma Tuition Fee 2026.pdf and on the
# official programme pages. The schedule covers the May and September 2026 intakes.
DASEIN_WEB_TUITION = {"C00163": 45800, "C00164": 53700, "C00165": 52900}
PLACEMENT = re.compile(
    r"^(?:[A-Z]{2,6}\s*\d{3,5}\s*[:-]?\s*)?"
    r"(?:industrial training|internship|clinical placement|work placement|professional placement)"
    r"(?:\s+\d+|\s*[:(]|\s*$)", re.I,
)
PROGRAMME_YEAR = re.compile(r"^(?:year\s+\d|semester\s+\d|trimester\s+\d|core|compulsory|programme structure)", re.I)
SCRAPED_DURATION = re.compile(r"\bRM\s*\d|\byears?(?:career|fees?)\b", re.I)
LINKED_FACTS = json.loads(Path(__file__).with_name("programme_verified_sources.json").read_text())


def dasein_diploma(row):
    award = DASEIN_ART_DIPLOMAS.get(row["Course ID"])
    return row["Uni"] == "DASEIN" and award and award.casefold() == row["Name"].casefold()


def programme_source(row):
    source = LINKED_FACTS.get(row["Course ID"])
    return source if source and source["url"] == row["_links"].get("Official programme") else {}


def verified_facts(row, curriculum):
    identifier = row["Course ID"]
    raw_duration = row["Duration"] or ""
    facts = {
        "duration": "Not confirmed" if SCRAPED_DURATION.search(raw_duration) else raw_duration,
        "years": None if SCRAPED_DURATION.search(raw_duration) else row["Duration (years)"],
        "intake": row["Intakes"],
        "internship": row["Internship"],
        "award": row["Level"],
    }
    if facts["internship"].startswith("Not listed"):
        module = next((entry.strip() for section, parts in curriculum.items() if PROGRAMME_YEAR.match(section)
                       for part in parts for entry in part.splitlines() if PLACEMENT.match(entry.strip())
                       and not re.search(r"optional|elective", entry, re.I)), None)
        if module:
            facts["internship"] = module
    if dasein_diploma(row):
        facts.update(duration="2 years 8 months", years=32 / 12, award=DASEIN_ART_DIPLOMAS[identifier],
                     intake="January, May and September (published 2026 schedule)",
                     intakeSource=DASEIN_INTAKES, durationSource=DASEIN_FAQ)
    if dasein_diploma(row) and identifier == "C00163":
        facts.update(internship="Unlisted in the published curriculum",
                     qualificationNote="Dasein publishes a teaching duration of 2 years 8 months. The Malaysian Qualifications Register records 3 years.",
                     qualificationSource=FINE_ART_MQA)
    if row["Uni"] == "DASEIN" and "Creative Screen Media" in row["Name"]:
        facts["internship"] = "Industrial training in Year 3"
    source = programme_source(row)
    if source.get("duration") and (not facts["years"] or source.get("courseYears")):
        facts.update(duration=source["duration"], years=source.get("courseYears") or years(source["duration"]), durationSource=source["url"])
    if source.get("intake"):
        facts.update(intake=source["intake"], intakeSource=source["url"])
    for field in ("campus", "internship"):
        if source.get(field):
            facts[field] = source[field]
    return facts


def linked_quote(row, primary):
    amount = DASEIN_WEB_TUITION.get(row["Course ID"])
    if amount and dasein_diploma(row) and primary.get("tuition") is None and primary.get("total") is None:
        return {
            **primary, "year": 2026, "tuition": amount, "registration": 500,
            "basis": "Tuition for the May and September 2026 intakes. Registration and miscellaneous fees are separate.",
            "conditions": "The RM300 tuition deposit is credited towards tuition. Miscellaneous, outreach and graduation charges are separate. Confirm the 2027 fees with Dasein.",
            "document": "Diploma Tuition Fee 2026.pdf",
            "sourceUrl": row["_links"]["Official programme"],
        }
    source = programme_source(row)
    if source.get("extraAnnualTuition") and primary.get("year") == 2026:
        return {**primary, "annualTuition": source["extraAnnualTuition"], "annualLabel": "Estimated annual course fee", "sourceUrl": source["url"],
                "conditions": " ".join(filter(None, (primary["conditions"],
                    "Sunway also publishes a separate estimate of annual fees for Malaysian students in 2026.")))}
    if price(primary)[0] is None and source.get("total"):
        return {**primary, "total": source["total"], "basis": "Indicative Malaysian student fees, including application and tuition.",
                "sourceUrl": source["url"]}
    if price(primary)[0] is None and source.get("annualTuition"):
        return {**primary, "annualTuition": source["annualTuition"], "basis": "Published annual tuition for Malaysian students.",
                "sourceUrl": source["url"]}
    if price(primary)[0] is None and source.get("tuitionByYear"):
        breakdown = [{"label": label, "amount": amount} for label, amount in source["tuitionByYear"].items()]
        return {**primary, "partial": sum(line["amount"] for line in breakdown),
                "breakdown": [*breakdown, {"label": "Annual resource fee", "amount": source["resourcePerYear"]}],
                "basis": "Published Malaysian student tuition at BAC for the specified years.",
                "conditions": "The partner university sets tuition for the remaining years. Check the route and current charges with BAC.",
                "sourceUrl": source["url"]}
    return primary


def verified_curriculum(row, curriculum):
    if not dasein_diploma(row) or row["Course ID"] != "C00163":
        return curriculum
    # The linked programme page uses these headings for alumni and photos, after the module table.
    return {
        section: [re.split(r"\n(?:Programme duration & fees|Student Works|Featured Alumni)\s*(?:\n|$)", text, maxsplit=1)[0]
                  .replace("Penghayatan Etika\n& Peradaban", "Penghayatan Etika & Peradaban")
                  for text in parts]
        for section, parts in curriculum.items() if section.startswith("Year ")
    }
