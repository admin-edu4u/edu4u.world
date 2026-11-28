#!/usr/bin/env python3
"""Refresh workbook-backed scholarship details while preserving each Awards cell."""
import argparse
import json
from datetime import datetime, timezone
from html import escape
from pathlib import Path

from prepare_programme_catalogue import documents, paragraph, read_workbook, source_key
from replace_programme_catalogue import CatalogueDatabase


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    workbook = read_workbook(args.workbook)
    grouped = documents(workbook["Awards"], "Award / offer document")
    database = CatalogueDatabase()
    rows = database.read_all("scholarships", "s_id")
    by_key = {
        (row.get("i18n") or {}).get("catalogue", {}).get("key"): row
        for row in rows
        if row.get("s_status") == 1
    }
    updates = []
    for identifier, parts in grouped.items():
        row = by_key.get(identifier)
        if row is None:
            continue
        details = "".join(
            f"<h3>Part {int(part['Part'])}</h3>" + paragraph(part["Detailed eligibility, amount and conditions"])
            for part in parts
        )
        limitation = next((part["Year / intake limitation"] for part in parts if part["Year / intake limitation"]), "")
        i18n = row.get("i18n") or {}
        catalogue = i18n.get("catalogue") or {}
        next_i18n = {**i18n, "catalogue": {**catalogue, "limitation": limitation}}
        if details != row.get("s_details") or next_i18n != i18n:
            updates.append({"id": row["s_id"], "title": row["s_title"], "details": details, "i18n": next_i18n})
    print(json.dumps({"workbookAwardDocuments": len(grouped), "matchedScholarships": len(by_key), "updates": len(updates)}, indent=2))
    if not args.apply:
        return
    backup = Path("/tmp") / f"edu4u-award-details-before-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}.json"
    backup.write_text(json.dumps([{"id": row["s_id"], "details": row.get("s_details"), "i18n": row.get("i18n")} for identifier in grouped if (row := by_key.get(identifier))], ensure_ascii=False, indent=2))
    for item in updates:
        result = database.request("scholarships", {"s_id": f"eq.{item['id']}", "s_status": "eq.1"}, "PATCH", {"s_details": item["details"], "i18n": item["i18n"]}, "return=representation")
        if len(result) != 1 or result[0]["s_details"] != item["details"]:
            raise RuntimeError(f"Scholarship readback failed for {item['id']}")
    print(f"Updated {len(updates)} scholarships from their Awards cells. Backup: {backup}")


if __name__ == "__main__":
    main()
