#!/usr/bin/env python3
"""Create scholarship_discount tiers from Awards sheet amount/percentage text."""
import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path

from prepare_programme_catalogue import SUPPORTING_AWARD, documents, read_workbook
from replace_programme_catalogue import CatalogueDatabase

AMOUNT_RE = re.compile(
    r"(?:RM|MYR)\s*([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]+)?|[0-9]+(?:\.[0-9]+)?)",
    re.I,
)
PERCENT_RE = re.compile(r"(?<![A-Za-z0-9])(\d{1,3}(?:\.\d+)?)\s*%")
IMPORT_DESC = "workbook-award-max"


def parse_award_caps(text: str) -> tuple[float, float]:
    amounts = [
        float(match.replace(",", ""))
        for match in AMOUNT_RE.findall(text or "")
        if 100 <= float(match.replace(",", "")) <= 200_000
    ]
    percentages = [
        float(match)
        for match in PERCENT_RE.findall(text or "")
        if 0 < float(match) <= 100
    ]
    return (max(amounts) if amounts else 0.0, max(percentages) if percentages else 0.0)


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
    existing_import = [
        row for row in discounts
        if row.get("sd_desc") == IMPORT_DESC and row.get("sd_status") == 1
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
        amount, percentage = parse_award_caps(award_text(parts))
        if amount <= 0 and percentage <= 0:
            skipped.append({"title": title, "reason": "no-amount-or-percentage", "scholarshipId": scholarship["s_id"]})
            continue
        planned.append({
            "scholarshipId": scholarship["s_id"],
            "title": scholarship["s_title"],
            "uni": parts[0]["Uni"],
            "amount": amount,
            "percentage": percentage,
        })

    print(json.dumps({
        "workbookAwardDocuments": len(grouped),
        "matchedScholarships": len(by_key),
        "planned": len(planned),
        "skipped": skipped,
        "sample": planned[:8],
        "existingImportRows": len(existing_import),
    }, indent=2))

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
                "sd_desc": IMPORT_DESC,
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
                "sd_desc": IMPORT_DESC,
                "sd_status": 1,
                "created_at": now,
                "updated_at": now,
            })
            next_id += 1

    database.upsert("scholarship_discount", rows)
    print(json.dumps({
        "inserted": len(rows),
        "scholarshipsUpdated": len(planned),
        "backup": str(backup),
    }, indent=2))


if __name__ == "__main__":
    main()
