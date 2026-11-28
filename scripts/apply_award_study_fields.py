#!/usr/bin/env python3
"""Fill scholarship study fields and levels from Awards workbook eligibility text."""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

from award_study_scope import infer_award_scope
from prepare_programme_catalogue import SUPPORTING_AWARD, documents, read_workbook
from replace_programme_catalogue import CatalogueDatabase


def award_text(parts: list[dict]) -> str:
    return "\n".join(
        part.get("Detailed eligibility, amount and conditions") or ""
        for part in parts
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    workbook = read_workbook(args.workbook)
    grouped = documents(workbook["Awards"], "Award / offer document")
    database = CatalogueDatabase()
    scholarships = [
        row for row in database.read_all("scholarships", "s_id") if row.get("s_status") == 1
    ]
    by_key = {
        (row.get("i18n") or {}).get("catalogue", {}).get("key"): row
        for row in scholarships
        if (row.get("i18n") or {}).get("catalogue", {}).get("key")
    }
    subcategories = [
        row for row in database.read_all("sub_cats", "sc_id") if row.get("sc_status") == 1
    ]
    courses_by_uni: dict[int, list[dict]] = {}
    for course in database.read_all("courses", "c_id"):
        if course.get("c_status") != 1:
            continue
        courses_by_uni.setdefault(course["c_uni"], []).append(course)

    planned = []
    skipped = []
    for identifier, parts in grouped.items():
        title = parts[0]["Award / offer document"]
        if SUPPORTING_AWARD.search(title):
            skipped.append({"title": title, "reason": "supporting-document"})
            continue
        scholarship = by_key.get(identifier)
        if scholarship is None:
            skipped.append({"title": title, "reason": "no-active-scholarship"})
            continue
        scope = infer_award_scope(
            title,
            award_text(parts),
            subcategories,
            courses_by_uni.get(scholarship["s_uni_id"], []),
        )
        # Public only when fields are known or the award is clearly all-fields.
        publishable = bool(scope["s_study_field"]) or bool(scope["all_fields"])
        planned.append({
            "scholarshipId": scholarship["s_id"],
            "title": scholarship["s_title"],
            "uni": parts[0]["Uni"],
            "before": {
                "s_study_field": scholarship.get("s_study_field"),
                "s_level_id": scholarship.get("s_level_id"),
                "s_status": scholarship.get("s_status"),
            },
            "after": {
                "s_study_field": scope["s_study_field"],
                "s_level_id": scope["s_level_id"] or "",
                "all_fields": scope["all_fields"],
                "s_status": 1 if publishable else 98,
            },
        })

    print(json.dumps({
        "workbookAwardDocuments": len(grouped),
        "matchedScholarships": len(planned),
        "skipped": skipped,
        "withFields": sum(1 for item in planned if item["after"]["s_study_field"]),
        "allFields": sum(1 for item in planned if item["after"]["all_fields"]),
        "sample": planned[:12],
    }, indent=2))

    if not args.apply:
        return

    backup = Path("/tmp") / (
        f"edu4u-award-study-fields-before-"
        f"{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}.json"
    )
    backup.write_text(json.dumps(planned, ensure_ascii=False, indent=2))

    updated = []
    for item in planned:
        payload = {
            "s_study_field": item["after"]["s_study_field"],
            "s_level_id": item["after"]["s_level_id"],
            "s_status": item["after"]["s_status"],
        }
        # Persist all-fields as null study field; UI treats empty as unknown/all when flagged.
        i18n = next(
            (row.get("i18n") for row in scholarships if row["s_id"] == item["scholarshipId"]),
            {},
        ) or {}
        catalogue = dict((i18n.get("catalogue") or {}))
        catalogue["allFields"] = bool(item["after"]["all_fields"])
        catalogue["draftReason"] = None if item["after"]["s_status"] == 1 else "unclear-study-fields"
        i18n = {**i18n, "catalogue": catalogue}
        payload["i18n"] = i18n
        database.request(
            "scholarships",
            {"s_id": f"eq.{item['scholarshipId']}"},
            "PATCH",
            payload,
            "return=minimal",
        )
        updated.append(item["scholarshipId"])

    print(json.dumps({
        "updated": len(updated),
        "backup": str(backup),
    }, indent=2))


if __name__ == "__main__":
    main()
