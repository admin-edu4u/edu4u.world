#!/usr/bin/env python3
"""Preview, apply or restore Edu4u's workbook-backed catalogue via Supabase."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import gzip
import json
import os
from pathlib import Path
import sys
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

from prepare_programme_catalogue import build_catalogue, read_workbook

TABLES = {
    "universities": ("u_id", "u_status", 0),
    "courses": ("c_id", "c_status", 0),
    "course_fees": ("cf_id", "cf_status", 0),
    "scholarships": ("s_id", "s_status", 0),
    "university_intakes": ("ui_id", "ui_status", 0),
    "scholarship_discount": ("sd_id", "sd_status", 0),
    "course_grades": ("cg_id", "cg_status", "0"),
    "course_level_desc": ("c_level_desc_id", "c_level_desc_status", "0"),
    "branches": ("b_id", "b_status", 0),
}
LEGACY_SCOPE = {"branches": ("b_uni_id", "universities"), "course_grades": ("cg_c_id", "courses"),
                "course_level_desc": ("c_id", "courses")}
BATCH_SIZE = 80


def batches(rows):
    for start in range(0, len(rows), BATCH_SIZE):
        yield rows[start:start + BATCH_SIZE]


class CatalogueDatabase:
    def __init__(self):
        env_file = Path(__file__).resolve().parents[1] / "web" / ".env.local"
        env = dict(
            line.strip().split("=", 1) for line in env_file.read_text().splitlines()
            if line.strip() and not line.lstrip().startswith("#") and "=" in line
        ) if env_file.is_file() else {}
        origin = os.environ.get("NEXT_PUBLIC_SUPABASE_URL", env.get("NEXT_PUBLIC_SUPABASE_URL", "")).rstrip("/")
        credential = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", env.get("SUPABASE_SERVICE_ROLE_KEY", ""))
        if urlsplit(origin).scheme != "https" or not credential:
            raise ValueError("Set the HTTPS Supabase URL and service-role key before connecting.")
        self.origin = origin
        self.headers = {"apikey": credential, "Authorization": f"Bearer {credential}"}

    def request(self, table, filters, method="GET", data=None, prefer=None):
        endpoint = f"{self.origin}/rest/v1/{table}?{urlencode(filters)}"
        headers = {**self.headers, "Accept": "application/json"}
        if prefer:
            headers["Prefer"] = prefer
        body = None
        if data is not None:
            headers["Content-Type"] = "application/json"
            body = json.dumps(data, ensure_ascii=False, allow_nan=False).encode()
        request = Request(endpoint, data=body, headers=headers, method=method)
        for attempt in range(4):
            try:
                with urlopen(request, timeout=30) as response:
                    result = response.read()
                return json.loads(result) if result else None
            except HTTPError as error:
                if error.code not in {429, 500, 502, 503, 504} or attempt == 3:
                    raise RuntimeError(f"{method} {table} returned {error.code}: {error.read(800).decode(errors='replace')}") from None
            except (TimeoutError, URLError):
                if attempt == 3:
                    raise
            sleep(2 ** attempt)

    def read_all(self, table, pk):
        rows = []
        while True:
            page = self.request(table, {"select": "*", "order": f"{pk}.asc", "limit": 250, "offset": len(rows)})
            rows.extend(page)
            if len(page) < 250:
                return rows

    def snapshot(self):
        keys = {table: spec[0] for table, spec in TABLES.items()}
        keys["sub_cats"] = "sc_id"
        keys["states"] = "state_id"
        with ThreadPoolExecutor(max_workers=5) as executor:
            return dict(zip(keys, executor.map(lambda item: self.read_all(*item), keys.items())))

    def upsert(self, table, rows):
        pk = TABLES[table][0]
        for batch in batches(rows):
            self.request(table, {"on_conflict": pk}, "POST", batch, "resolution=merge-duplicates,return=minimal")

    def set_status(self, table, ids, status):
        pk, status_field, _ = TABLES[table]
        for group in batches(ids):
            self.request(table, {pk: f"in.({','.join(map(str, group))})"}, "PATCH", {status_field: status}, "return=minimal")


def archive_ids(before, active):
    removed = {}
    for table, (pk, status, _) in TABLES.items():
        new_ids = {row[pk] for row in active.get(table, [])}
        rows = before[table]
        if table in LEGACY_SCOPE:
            parent_field, parent = LEGACY_SCOPE[table]
            parent_ids = {row[TABLES[parent][0]] for row in before[parent]}
            rows = [row for row in rows if row[parent_field] in parent_ids]
        removed[table] = [row[pk] for row in rows if row[pk] not in new_ids and str(row[status]) == "1"]
    return removed


def save_backup(path, backup):
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL
    fd = os.open(path, flags, 0o600)
    with os.fdopen(fd, "wb") as file, gzip.GzipFile(fileobj=file, mode="wb") as output:
        output.write(json.dumps(backup, ensure_ascii=False, allow_nan=False).encode())


def verify(database, active, removed, complete=True):
    now = database.snapshot()
    for table, (pk, status, archived) in TABLES.items():
        by_id = {row[pk]: row for row in now[table]}
        for identifier in removed[table]:
            if by_id[identifier][status] != archived:
                raise RuntimeError(f"Legacy record remained active: {table}/{identifier}")
        for row in active.get(table, []):
            for field, value in row.items():
                if by_id.get(row[pk], {}).get(field) != value:
                    raise RuntimeError(f"Import readback differed for {table}/{row[pk]}/{field}")
        if complete and table not in LEGACY_SCOPE:
            expected_ids = {row[pk] for row in active.get(table, [])}
            if {row[pk] for row in now[table] if str(row[status]) == "1"} != expected_ids:
                raise RuntimeError(f"Unexpected active records in {table}")


def restore(database, backup):
    for table, (pk, _, archived) in TABLES.items():
        before = {row[pk]: row for row in backup["before"][table]}
        imported = backup["planned_ids"].get(table, [])
        database.set_status(table, [identifier for identifier in imported if identifier not in before], archived)
        touched = (set(imported) & before.keys()) | set(backup["archive_ids"][table])
        database.upsert(table, [before[identifier] for identifier in sorted(touched)])


def apply(database, before, active, removed, backup_path, complete=True):
    backup = {
        "database": database.origin, "created_at": datetime.now(timezone.utc).isoformat(), "before": before,
        "planned_ids": {table: [row[TABLES[table][0]] for row in rows] for table, rows in active.items()},
        "archive_ids": removed,
    }
    save_backup(backup_path, backup)
    print(f"Saved pre-import backup to {backup_path}.", flush=True)
    activating = False
    try:
        # Keep the old catalogue live while staging new rows. Existing IDs and dependent
        # rows are only changed after the staged inserts have completed.
        for table, rows in active.items():
            pk, status, archived = TABLES[table]
            existing = {row[pk] for row in before[table]}
            database.upsert(table, [{**row, status: archived} for row in rows if row[pk] not in existing])

        now = database.snapshot()
        for table, (pk, _, _) in TABLES.items():
            prior = {row[pk]: row for row in before[table]}
            staged = set(backup["planned_ids"].get(table, [])) - prior.keys()
            if prior != {row[pk]: row for row in now[table] if row[pk] not in staged}:
                raise RuntimeError(f"Existing {table} changed during staging. Catalogue activation stopped.")

        activating = True
        for table in active:
            pk, _, _ = TABLES[table]
            existing = {row[pk] for row in before[table]}
            database.upsert(table, [row for row in active[table] if row[pk] in existing])
            database.set_status(table, [row[pk] for row in active[table] if row[pk] not in existing], 1)

        for table in reversed(TABLES):
            database.set_status(table, removed[table], TABLES[table][2])
        verify(database, active, removed, complete)
    except BaseException:
        if activating:
            print("Import did not complete. Restoring the previous catalogue from the backup.", file=sys.stderr, flush=True)
            restore(database, backup)
        else:
            print("Import stopped before activation. Staged records remain inactive.", file=sys.stderr, flush=True)
        raise


def course_corrections(before, catalogue):
    """Update workbook-managed fee and fact columns without overwriting other catalogue content."""
    current = {row["c_id"]: row for row in before["courses"]}
    courses = []
    for verified in catalogue["courses"]:
        previous = current.get(verified["c_id"])
        if not previous or previous.get("i18n", {}).get("catalogue", {}).get("key") != verified["i18n"]["catalogue"]["key"]:
            raise ValueError(f"Programme {verified['i18n']['catalogue']['key']} is missing from the workbook-managed catalogue.")
        facts = verified["i18n"]["catalogue"]
        metadata = {**previous["i18n"]["catalogue"], **facts}
        changed = {**previous, "i18n": {**previous["i18n"], "catalogue": metadata}}
        for column in ("c_amount", "c_award", "c_duration", "c_has_internship", "c_intake"):
            changed[column] = verified[column]
        if facts["key"] == "C00163":
            changed["c_core"] = verified["c_core"]
            changed["c_outline"] = verified["c_outline"]
        if changed != previous:
            courses.append(changed)
    current_fees = {row["cf_id"]: row for row in before["course_fees"]}
    fees = [{**current_fees.get(row["cf_id"], {}), **row} for row in catalogue["course_fees"]]
    to_update = [row for row in fees if row != current_fees.get(row["cf_id"])]
    managed_courses = {row["c_id"] for row in catalogue["courses"]}
    active_fee_ids = {row["cf_id"] for row in fees}
    removed = dict.fromkeys(TABLES, [])
    removed["course_fees"] = [row["cf_id"] for row in current_fees.values()
                             if row["cf_type"] == 2027 and row["cf_c_id"] in managed_courses
                             and row["cf_status"] == 1 and row["cf_id"] not in active_fee_ids]
    return {"courses": courses, "course_fees": to_update}, removed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", nargs="?", type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--apply", type=Path, metavar="NEW_BACKUP_PATH", help="apply the catalogue and save a rollback snapshot")
    mode.add_argument("--restore", type=Path, metavar="BACKUP_PATH", help="restore a previous catalogue snapshot")
    parser.add_argument("--course-corrections", action="store_true", help="limit writes to workbook-managed course fees and facts")
    args = parser.parse_args()
    if not args.restore and not args.workbook:
        parser.error("provide the programme workbook")
    database = CatalogueDatabase()
    if args.restore:
        with gzip.open(args.restore, "rt") as file:
            backup = json.load(file)
        if backup["database"] != database.origin:
            parser.error("the backup belongs to a different Supabase project")
        restore(database, backup)
        return
    before = database.snapshot()
    active, summary = build_catalogue(read_workbook(args.workbook), before)
    if args.course_corrections:
        active, removed = course_corrections(before, active)
        summary["course_corrections"] = {table: len(rows) for table, rows in active.items()}
    else:
        removed = archive_ids(before, active)
    print(json.dumps({**summary, "legacy_records_to_archive": {table: len(ids) for table, ids in removed.items()}}, indent=2), flush=True)
    if args.apply:
        apply(database, before, active, removed, args.apply, complete=not args.course_corrections)
        print("Catalogue writes and archived statuses verified against Supabase.", flush=True)


if __name__ == "__main__":
    main()
