#!/usr/bin/env python3
"""Refresh scholarship CMS fields from Awards OCR into clean structured HTML."""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

from award_content_parse import build_award_content, clean_title
from award_tier_parse import build_cgpa_bands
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
        row for row in database.read_all("scholarships", "s_id")
        if row.get("s_status") == 1
    ]
    by_key = {
        (row.get("i18n") or {}).get("catalogue", {}).get("key"): row
        for row in scholarships
        if (row.get("i18n") or {}).get("catalogue", {}).get("key")
    }
    subject_grades = [
        row for row in database.read_all("subject_grades", "sg_id")
        if str(row.get("sg_status")) == "1"
    ]
    cgpa_bands = build_cgpa_bands(subject_grades)

    updates = []
    skipped = []
    for identifier, parts in grouped.items():
        title = parts[0]["Award / offer document"]
        if SUPPORTING_AWARD.search(title):
            skipped.append({"title": title, "reason": "supporting-document"})
            continue
        row = by_key.get(identifier)
        if row is None:
            skipped.append({"title": title, "reason": "no-active-scholarship"})
            continue
        limitation = next(
            (part.get("Year / intake limitation") or "" for part in parts if part.get("Year / intake limitation")),
            "",
        )
        content = build_award_content(award_text(parts), limitation, cgpa_bands)
        payload = {
            "s_title": clean_title(row.get("s_title") or title),
            **content,
        }
        changed = {
            key: value
            for key, value in payload.items()
            if value != (row.get(key) or "")
        }
        if not changed:
            continue
        updates.append({
            "id": row["s_id"],
            "title": payload["s_title"],
            "changed": sorted(changed),
            "payload": payload,
            "preview": {
                "criteria": (payload["s_criteria"] or "")[:180],
                "award": (payload["s_award"] or "")[:120],
                "highlights": (payload["s_highlights"] or "")[:120],
                "application": (payload["s_application"] or "")[:120],
                "details": (payload["s_details"] or "")[:180],
            },
        })

    print(json.dumps({
        "workbookAwardDocuments": len(grouped),
        "matchedScholarships": len(by_key),
        "updates": len(updates),
        "skipped": skipped[:12],
        "sample": updates[:5],
    }, indent=2, ensure_ascii=False))

    if not args.apply:
        return

    backup = Path("/tmp") / (
        f"edu4u-award-content-before-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}.json"
    )
    backup.write_text(json.dumps([
        {
            "id": row["s_id"],
            "s_title": row.get("s_title"),
            "s_criteria": row.get("s_criteria"),
            "s_highlights": row.get("s_highlights"),
            "s_award": row.get("s_award"),
            "s_details": row.get("s_details"),
            "s_application": row.get("s_application"),
        }
        for item in updates
        for row in [next(s for s in scholarships if s["s_id"] == item["id"])]
    ], ensure_ascii=False, indent=2))

    for item in updates:
        result = database.request(
            "scholarships",
            {"s_id": f"eq.{item['id']}", "s_status": "eq.1"},
            "PATCH",
            item["payload"],
            "return=representation",
        )
        if len(result) != 1:
            raise RuntimeError(f"Scholarship update failed for {item['id']}")

    print(json.dumps({
        "updated": len(updates),
        "backup": str(backup),
    }, indent=2))


if __name__ == "__main__":
    main()
