#!/usr/bin/env python3
"""Attach the workbook's source fields to Edu4u's existing catalogue records."""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import gzip
from hashlib import sha256
import json
from pathlib import Path
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

from prepare_programme_catalogue import key, read_workbook, safe_site, source_key
from programme_fee_matching import AMOUNTS
from replace_programme_catalogue import TABLES, CatalogueDatabase, apply

BUCKET = "catalogue-record-sources"


def slug(value):
    return key(value).replace(" ", "-")


def json_bytes(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()


def present(fields):
    return {field: value for field, value in fields.items() if value is not None}


def prepare_sources(book):
    institutions = {}
    for row in book["Institutions"]:
        institutions[slug(row["Institution / folder"])] = {"Institution": [row]}
    for sheet in ("Programmes", "Curriculum", "Fees", "Awards", "Intakes", "Source comparison", "Documents"):
        for row in book[sheet]:
            institutions[slug(row["Uni"])].setdefault(sheet, []).append(row)

    fees = defaultdict(list)
    for row in book["Fees"]:
        fees[slug(row["Uni"])].append(present({
            "row": row["_row"], "name": row["Programme as listed"], "campus": row["Campus"], "mode": row["Mode"],
            "year": row["Fee year"], "duration": row["Duration"], "basis": row["Fee basis"],
            "conditions": row["Other charges / conditions"], "document": row["Source document"],
            "sourceUrl": safe_site(row["_links"].get("Source")),
            **{name: row[column] for name, column in AMOUNTS.items()},
        }))
    comparisons = defaultdict(list)
    for row in book["Source comparison"]:
        comparisons[row["Course ID"]].append(present({
            "driveAmount": row["Drive amount (RM)"], "driveYear": row["Drive year"], "driveBasis": row["Drive fee basis"],
            "officialAmount": row["Official amount (RM)"], "officialYear": row["Official fee year"],
            "officialBasis": row["Official fee basis"], "note": row["Selection / issue"],
            "officialUrl": safe_site(row["_links"].get("Official source")),
        }))
    programmes = {}
    for row in book["Programmes"]:
        identifier = row["Course ID"]
        links = {field: url for field in ("Official programme", "Curriculum source", "Selected fee source")
                 if (url := safe_site(row["_links"].get(field)))}
        programmes[identifier] = {
            "institutionKey": slug(row["Uni"]),
            "sourceDetails": present({
                "checkedOn": row["Checked on"], "descriptionBasis": row["Description basis"],
                "links": links, "feeComparisons": comparisons.get(identifier),
            }),
        }
    awards = {}
    for row in book["Awards"]:
        award_key = source_key(row, "Award / offer document")
        row["_awardKey"] = award_key
        entry = awards.setdefault(award_key, {"institutionKey": slug(row["Uni"]),
                                              "sourceTitle": row["Award / offer document"],
                                              "year": row["Source year"],
                                              "limitation": row["Year / intake limitation"],
                                              "sourceUrl": safe_site(row["_links"].get("Source"))})
        if not entry.get("limitation") and row["Year / intake limitation"]:
            entry["limitation"] = row["Year / intake limitation"]
    payloads = {
        institution: gzip.compress(json_bytes(sections), mtime=0)
        for institution, sections in institutions.items()
    }
    version = sha256(json_bytes({name: sha256(data).hexdigest() for name, data in payloads.items()})).hexdigest()
    return version, institutions, fees, programmes, awards, payloads


def plan_records(snapshot, version, institutions, fees, programmes, awards):
    def update_rows(table, additions):
        result = []
        for row in snapshot[table]:
            if row[TABLES[table][1]] != 1:
                continue
            i18n = row.get("i18n") or {}
            catalogue = i18n.get("catalogue") or {}
            identifier = catalogue.get("key")
            fields = additions.get(identifier)
            if fields is None:
                continue
            extra = {"catalogue_fee_schedules": fees[identifier]} if table == "universities" else {}
            merged = {**i18n, **extra, "catalogue": {**catalogue, **fields, "sourceVersion": version}}
            if merged != i18n:
                result.append({**row, "i18n": merged})
        return result

    university_fields = {
        identifier: {"institutionKey": identifier, "feeScheduleCount": len(fees[identifier])}
        for identifier in institutions
    }
    for table, authored in [("universities", university_fields), ("courses", programmes)]:
        matches = sum(row.get("i18n", {}).get("catalogue", {}).get("key") in authored
                      for row in snapshot[table] if row[TABLES[table][1]] == 1)
        if matches != len(authored):
            raise ValueError(f"{table} has {matches} selectable source identifiers for {len(authored)} workbook records.")
    return {"universities": update_rows("universities", university_fields),
            "courses": update_rows("courses", programmes), "scholarships": update_rows("scholarships", awards)}


class CatalogueSourceStorage:
    def __init__(self, database):
        self.base = database.origin + "/storage/v1"
        self.headers = database.headers

    def request(self, path, method="GET", data=None, mime=None, missing=False):
        headers = self.headers.copy()
        if mime:
            headers["Content-Type"] = mime
        if path.startswith("/object/") and method == "POST":
            headers["x-upsert"] = "true"
        for attempt in range(4):
            try:
                with urlopen(Request(self.base + path, data=data, headers=headers, method=method), timeout=25) as response:
                    return response.read()
            except HTTPError as error:
                payload = error.read(400)
                if missing and (error.code == 404 or (error.code == 400 and b"not found" in payload.lower())):
                    return None
                if error.code not in {429, 500, 502, 503, 504} or attempt == 3:
                    raise RuntimeError(f"Storage {method} {path} returned HTTP {error.code}.") from None
            except (URLError, TimeoutError):
                if attempt == 3:
                    raise
            sleep(2 ** attempt)

    def publish(self, version, payloads):
        buckets = json.loads(self.request("/bucket"))
        bucket = next((item for item in buckets if item["id"] == BUCKET), None)
        if bucket is None:
            self.request("/bucket", "POST", json_bytes({"id": BUCKET, "name": BUCKET, "public": False}), "application/json")
        elif bucket["public"]:
            raise RuntimeError(f"Source storage bucket {BUCKET} must be private.")

        def write_verified(item):
            institution, payload = item
            target = f"{BUCKET}/{version}/{quote(institution)}.json.gz"
            read_path = f"/object/authenticated/{target}"
            if self.request(read_path, missing=True) != payload:
                self.request(f"/object/{target}", "POST", payload, "application/gzip")
                if self.request(read_path) != payload:
                    raise RuntimeError(f"Source record readback failed for {institution}.")

        with ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(write_verified, payloads.items()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--apply", type=Path, metavar="BACKUP_PATH")
    args = parser.parse_args()
    book = read_workbook(args.workbook)
    version, institutions, fees, programmes, awards, payloads = prepare_sources(book)
    database = CatalogueDatabase()
    snapshot = database.snapshot()
    records = plan_records(snapshot, version, institutions, fees, programmes, awards)
    print(json.dumps({
        "source_records": sum(len(rows) for rows in book.values()) - len(book["Read me"]),
        "fee_schedules": sum(map(len, fees.values())), "records_to_update": {table: len(rows) for table, rows in records.items()},
        "institution_source_groups": len(payloads),
    }, indent=2), flush=True)
    if args.apply:
        CatalogueSourceStorage(database).publish(version, payloads)
        apply(database, snapshot, records, {table: [] for table in TABLES}, args.apply, complete=False)
        print("Verified source data and catalogue records.", flush=True)


if __name__ == "__main__":
    main()
