#!/usr/bin/env python3
"""Create scholarship_discount tiers from Awards sheet eligibility text."""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

from award_tier_parse import IMPORT_MAX_DESC, IMPORT_TIER_DESC, parse_award_tiers, build_cgpa_bands
from prepare_programme_catalogue import SUPPORTING_AWARD, documents, read_workbook
from replace_programme_catalogue import CatalogueDatabase


def award_text(parts: list[dict]) -> str:
    return "\n".join(
        part.get("Detailed eligibility, amount and conditions") or ""
        for part in parts
    )


def next_discount_id(rows: list[dict]) -> int:
    return max((row["sd_id"] for row in rows), default=0) + 1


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
    discounts = database.read_all("scholarship_discount", "sd_id")
    subject_grades = [
        row for row in database.read_all("subject_grades", "sg_id")
        if str(row.get("sg_status")) == "1"
    ]
    cgpa_bands = build_cgpa_bands(subject_grades)
    existing_import = [
        row for row in discounts
        if row.get("sd_status") == 1
        and (
            str(row.get("sd_desc") or "") == IMPORT_MAX_DESC
            or str(row.get("sd_desc") or "").startswith(f"{IMPORT_TIER_DESC}|")
            or str(row.get("sd_desc") or "").startswith(f"{IMPORT_TIER_DESC}:")
        )
    ]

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
        parsed = parse_award_tiers(award_text(parts), cgpa_bands)
        if parsed.amount_cap <= 0 and parsed.percentage_cap <= 0 and not parsed.tiers:
            skipped.append({
                "title": title,
                "reason": "no-amount-percentage-or-tier",
                "scholarshipId": scholarship["s_id"],
            })
            continue
        planned.append({
            "scholarshipId": scholarship["s_id"],
            "title": scholarship["s_title"],
            "uni": parts[0]["Uni"],
            "amount": parsed.amount_cap,
            "percentage": parsed.percentage_cap,
            "tiers": list(parsed.tiers),
        })

    print(json.dumps({
        "workbookAwardDocuments": len(grouped),
        "matchedScholarships": len(by_key),
        "planned": len(planned),
        "tierRows": sum(len(item["tiers"]) for item in planned),
        "skipped": skipped,
        "sample": [
            {
                "uni": item["uni"],
                "title": item["title"][:80],
                "amount": item["amount"],
                "percentage": item["percentage"],
                "tiers": item["tiers"][:5],
                "tierCount": len(item["tiers"]),
            }
            for item in planned[:8]
        ],
        "existingImportRows": len(existing_import),
    }, indent=2, ensure_ascii=False))

    if not args.apply:
        return

    now = datetime.now(timezone.utc).isoformat()
    backup = Path("/tmp") / f"edu4u-award-discounts-before-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}.json"
    backup.write_text(json.dumps({
        "existingImport": existing_import,
        "planned": planned,
    }, ensure_ascii=False, indent=2))

    if existing_import:
        database.set_status(
            "scholarship_discount",
            [row["sd_id"] for row in existing_import],
            0,
        )

    next_id = next_discount_id(discounts)
    rows = []
    for item in planned:
        if item["amount"] > 0:
            rows.append({
                "sd_id": next_id,
                "sd_s_id": item["scholarshipId"],
                "sd_level_id": 0,
                "sd_count": 0,
                "sd_grade": "",
                "sd_is_above": 0,
                "sd_amt": item["amount"],
                "sd_percentage": 0,
                "sd_is_amt": 1,
                "sd_is_manual": 0,
                "sd_desc": IMPORT_MAX_DESC,
                "sd_status": 1,
                "created_at": now,
                "updated_at": now,
            })
            next_id += 1
        if item["percentage"] > 0:
            rows.append({
                "sd_id": next_id,
                "sd_s_id": item["scholarshipId"],
                "sd_level_id": 0,
                "sd_count": 0,
                "sd_grade": "",
                "sd_is_above": 0,
                "sd_amt": 0,
                "sd_percentage": item["percentage"],
                "sd_is_amt": 0,
                "sd_is_manual": 0,
                "sd_desc": IMPORT_MAX_DESC,
                "sd_status": 1,
                "created_at": now,
                "updated_at": now,
            })
            next_id += 1
        for tier in item["tiers"]:
            rows.append({
                "sd_id": next_id,
                "sd_s_id": item["scholarshipId"],
                **tier,
                "sd_status": 1,
                "created_at": now,
                "updated_at": now,
            })
            next_id += 1

    database.upsert("scholarship_discount", rows)
    print(json.dumps({
        "inserted": len(rows),
        "scholarshipsUpdated": len(planned),
        "tierRows": sum(len(item["tiers"]) for item in planned),
        "backup": str(backup),
    }, indent=2))


if __name__ == "__main__":
    main()
