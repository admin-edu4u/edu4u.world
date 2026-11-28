/**
 * Fill scholarships.i18n (ch/bm) for CMS scholarship fields.
 * Uses MyMemory with Google Translate fallback (same as character translations).
 *
 * From web/:
 *   node scripts/fill-scholarship-translations.mjs
 *   node scripts/fill-scholarship-translations.mjs --force
 *   node scripts/fill-scholarship-translations.mjs --only=202700028
 *   node scripts/fill-scholarship-translations.mjs --status=1
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(__dirname, "..");

const args = new Set(process.argv.slice(2));
const FORCE = args.has("--force");
const ONLY = new Set(
  (process.argv.find((a) => a.startsWith("--only=")) || "")
    .slice(7)
    .split(",")
    .map((s) => Number(s.trim()))
    .filter(Boolean),
);
const STATUS = Number(
  (process.argv.find((a) => a.startsWith("--status=")) || "--status=1").slice(9),
) || 1;

const FIELDS = [
  "s_title",
  "s_c_name",
  "s_criteria",
  "s_details",
  "s_application",
  "s_highlights",
  "s_award",
];

const DELAY_MS = 40;
const CHUNK_LIMIT = 900;
const CONCURRENCY = 6;

function loadDotEnvLocal() {
  const envPath = path.join(WEB_ROOT, ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i <= 0) continue;
    const key = line.slice(0, i).trim();
    let value = line.slice(i + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"'))
      || (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\s+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function wrapHtml(text) {
  const clean = String(text || "").trim();
  if (!clean) return "";
  if (/^</.test(clean)) return clean;
  return `<p>${clean
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br>")}</p>`;
}

function chunkText(text) {
  const clean = String(text || "").trim();
  if (!clean) return [];
  if (clean.length <= CHUNK_LIMIT) return [clean];
  const chunks = [];
  let remaining = clean;
  while (remaining.length > CHUNK_LIMIT) {
    const window = remaining.slice(0, CHUNK_LIMIT);
    const breakAt = Math.max(
      window.lastIndexOf("\n"),
      window.lastIndexOf(". "),
      window.lastIndexOf("! "),
      window.lastIndexOf("? "),
      window.lastIndexOf(" "),
    );
    const splitAt = breakAt > 40 ? breakAt + 1 : CHUNK_LIMIT;
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function translateChunkMyMemory(text, to) {
  const langpair = to === "ch" ? "en|zh-CN" : "en|ms";
  const params = new URLSearchParams({ q: text, langpair });
  const res = await fetch(`https://api.mymemory.translated.net/get?${params.toString()}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const payload = await res.json();
  const translated = String(payload.responseData?.translatedText || "").trim();
  const status = Number(payload.responseStatus || 0);
  if (status !== 200 || !translated) {
    throw new Error(payload.responseDetails || "empty translation");
  }
  if (/^QUERY LENGTH LIMIT EXCEEDED/i.test(translated) || /^MYMEMORY WARNING/i.test(translated)) {
    throw new Error(translated);
  }
  return translated;
}

async function translateChunkGoogle(text, to) {
  const tl = to === "ch" ? "zh-CN" : "ms";
  const params = new URLSearchParams({
    client: "gtx",
    sl: "en",
    tl,
    dt: "t",
    q: text,
  });
  const res = await fetch(`https://translate.googleapis.com/translate_a/single?${params}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Google HTTP ${res.status}`);
  const payload = await res.json();
  const translated = Array.isArray(payload?.[0])
    ? payload[0].map((part) => part?.[0] || "").join("").trim()
    : "";
  if (!translated) throw new Error("Google empty translation");
  return translated;
}

async function translateChunk(text, to) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      // Google first: much faster than MyMemory for bulk CMS fills.
      return await translateChunkGoogle(text, to);
    } catch (err) {
      lastErr = err;
      await sleep(200 * (attempt + 1));
      try {
        return await translateChunkMyMemory(text, to);
      } catch (err2) {
        lastErr = err2;
        await sleep(400 * (attempt + 1));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function translateText(text, to) {
  const clean = stripHtml(text);
  if (!clean) return "";
  const parts = chunkText(clean);
  const out = [];
  for (const part of parts) {
    await sleep(DELAY_MS);
    out.push(await translateChunk(part, to));
  }
  return out.join(" ").trim();
}

async function mapPool(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}

function needsField(bag, field, english) {
  if (!english) return false;
  if (FORCE) return true;
  return !String(bag?.[field] || "").trim();
}

async function main() {
  loadDotEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing Supabase env");

  const sb = createClient(url, key);
  let query = sb
    .from("scholarships")
    .select("s_id,s_title,s_c_name,s_criteria,s_details,s_application,s_highlights,s_award,i18n,s_status")
    .eq("s_status", STATUS)
    .order("s_id");
  if (ONLY.size) query = query.in("s_id", [...ONLY]);
  const { data, error } = await query;
  if (error) throw error;

  const jobs = [];
  for (const row of data || []) {
    const prev = row.i18n && typeof row.i18n === "object" && !Array.isArray(row.i18n)
      ? { ...row.i18n }
      : {};
    const ch = { ...(prev.ch || {}) };
    const bm = { ...(prev.bm || {}) };
    for (const field of FIELDS) {
      const english = row[field];
      const plain = stripHtml(english);
      if (!plain) continue;
      const isHtml = /<[a-z][\s\S]*>/i.test(String(english || ""));
      if (needsField(ch, field, plain)) {
        jobs.push({ row, locale: "ch", field, plain, isHtml, bag: ch, prev });
      }
      if (needsField(bm, field, plain)) {
        jobs.push({ row, locale: "bm", field, plain, isHtml, bag: bm, prev });
      }
    }
  }

  console.log(JSON.stringify({ queued: jobs.length, scholarships: data?.length || 0, force: FORCE }, null, 2));

  const byId = new Map();
  for (const row of data || []) {
    const prev = row.i18n && typeof row.i18n === "object" && !Array.isArray(row.i18n)
      ? { ...row.i18n }
      : {};
    byId.set(row.s_id, {
      prev,
      ch: { ...(prev.ch || {}) },
      bm: { ...(prev.bm || {}) },
      touched: false,
    });
  }

  await mapPool(jobs, CONCURRENCY, async (job) => {
    const translated = await translateText(job.plain, job.locale);
    const state = byId.get(job.row.s_id);
    const value = job.field === "s_title" || job.field === "s_c_name" || !job.isHtml
      ? translated
      : wrapHtml(translated);
    state[job.locale][job.field] = value;
    state.touched = true;
    process.stdout.write(`${job.locale} ${job.row.s_id} ${job.field}\n`);
  });

  let updated = 0;
  let skipped = 0;
  for (const row of data || []) {
    const state = byId.get(row.s_id);
    if (!state?.touched) {
      skipped += 1;
      continue;
    }
    const i18n = { ...state.prev, ch: state.ch, bm: state.bm };
    const { error: updateError } = await sb
      .from("scholarships")
      .update({ i18n })
      .eq("s_id", row.s_id);
    if (updateError) throw updateError;
    updated += 1;
  }

  console.log(JSON.stringify({ total: data?.length || 0, updated, skipped, force: FORCE, status: STATUS }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
