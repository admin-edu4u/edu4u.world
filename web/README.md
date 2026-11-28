# Edu4u (Next.js)

Next.js rewrite of the Edu4u Laravel app, backed by Supabase and deployable to Cloudflare.

## Stack

- Next.js App Router (`web/`)
- Supabase Postgres + Auth (project `fmlkrtshkvgatzpnymlo`)
- Existing Metronic CSS/assets under `public/assets`
- Cloudflare Pages via OpenNext (`wrangler.toml`)

## Local setup

```bash
cd web
cp .env.example .env.local   # fill Supabase keys
npm install
npm run dev
```

## Database

Core schema: `supabase/migrations/` (applied to project `fmlkrtshkvgatzpnymlo`).

Full MySQL dump data lives in `../database/database.sql`. To re-sync Supabase from that file (uses `web/.env.local` service role):

```bash
python3 ../scripts/import_database_sql_to_supabase.py
```

This parses the dump, refreshes `supabase/migrations/mysql_json/`, and upserts all application tables (skips Laravel `migrations`).

The current Malaysian tertiary catalogue comes from the EDU4U programme workbook.
Use the workbook importer to refresh it. The legacy dump importer can restore old
catalogue records and is intended for historical recovery.

```bash
python3 -B ../scripts/replace_programme_catalogue.py /path/to/programmes.xlsx
python3 -B ../scripts/replace_programme_catalogue.py /path/to/programmes.xlsx --apply /private/path/catalogue-backup.json.gz
```

The first command previews the import. The second stages new records, archives
superseded entries, and verifies the result. Keep the rollback file private.
The importer accepts `--restore /private/path/catalogue-backup.json.gz` to recover
the prior catalogue.

The course importer reconciles the **Programmes** and **Fees** tabs and keeps
campus, study mode, intake and source year attached to each quote. Verified facts
from linked programme pages live in `scripts/programme_verified_sources.json`.
Use `--course-corrections` to update existing course facts and fees only. Apply
the linked source records to refresh the existing university fee schedules,
programme sources, and scholarship source metadata. Staff can inspect the original
fields under **Imported source data** on the corresponding edit pages.

```bash
python3 -B ../scripts/apply_catalogue_source_records.py /path/to/programmes.xlsx --apply /private/path/source-import-backup.json.gz
python3 -B -m unittest discover -s ../scripts -p 'test_programme_fee_matching.py'
```

## Cloudflare

```bash
npm i -D @opennextjs/cloudflare wrangler
npx opennextjs-cloudflare build
npx wrangler pages deploy
```

Point `edu4u.world` DNS (Squarespace) at Cloudflare when ready.

## Course structure

Add or edit a course in **Admin → Courses → Course structure**. Add years/stages,
optional semesters/terms, and subjects. Subjects may also belong directly to a stage.
Each subject supports an optional code and credits plus Core/Elective/Other type.
Use **Paste subjects** for English names on separate lines. Move up/down and duplicate
work at every level; deleting populated groups asks for confirmation.

The language selector edits English, Chinese, or Malay names within the same hierarchy.
English is required and provides the fallback. Preview uses the same component as the
public page. Enable **Show this structure on the course page**, then save the course.
With the switch off, the existing Core/Elective/Other curriculum continues to display.

Storage uses the existing `courses.i18n` JSONB column under the versioned
`course_structure` key, alongside the existing `ch` and `bm` translations. No schema
migration is required. IDs and array order are persisted; duplication generates fresh
IDs for all descendants. Course saves validate and allow-list the structure on the
server, preserve unrelated metadata, and invalidate the affected public course routes.
Existing imported curriculum HTML is never automatically converted or overwritten.

Run the focused validation and isolated server-action tests with Node 24+:

```bash
node --test tests/courseStructure*.test.mjs
```

The save tests use an isolated database adapter and do not write shared database records.
