"""Export every workbook fee row for the public institution fee schedule pages."""
import argparse
from collections import defaultdict
import json
from pathlib import Path

from prepare_programme_catalogue import key, read_workbook, safe_site
from programme_fee_matching import AMOUNTS


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    schedules = defaultdict(list)
    for row in read_workbook(args.workbook)["Fees"]:
        institution = key(row["Uni"]).replace(" ", "-")
        fee = {
            "row": row["_row"], "name": row["Programme as listed"], "campus": row["Campus"], "mode": row["Mode"],
            "year": row["Fee year"], "duration": row["Duration"], "basis": row["Fee basis"],
            "conditions": row["Other charges / conditions"], "document": row["Source document"],
            "sourceUrl": safe_site(row["_links"].get("Source")),
            **{name: row[column] for name, column in AMOUNTS.items()},
        }
        schedules[institution].append({name: value for name, value in fee.items() if value is not None})
    # Keep one record per line for review and use compact keys to limit the server bundle.
    lines = [
        f"  {json.dumps(institution)}: [\n" + ",\n".join(
            f"    {json.dumps(fee, ensure_ascii=False, separators=(',', ':'))}" for fee in rows
        ) + "\n  ]"
        for institution, rows in sorted(schedules.items())
    ]
    args.output.write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8")


if __name__ == "__main__":
    main()
