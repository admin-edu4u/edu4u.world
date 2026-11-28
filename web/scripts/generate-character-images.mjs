/**
 * Generate Edu4u pathway character avatars in the shared 3D chibi style.
 *
 * Token-saving design:
 * - One shared style lock + tiny per-role outfit strings (roles.json)
 * - Skips files that already exist unless --force
 * - Optional --only=slug1,slug2 and --gender=male|female
 *
 * Usage (from web/):
 *   AI_GATEWAY_API_KEY=... node scripts/generate-character-images.mjs
 *   OPENAI_API_KEY=... node scripts/generate-character-images.mjs
 *   node scripts/generate-character-images.mjs --only=medicine,law --gender=female
 *   node scripts/generate-character-images.mjs --update-db
 *   node scripts/generate-character-images.mjs --dry-run
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(__dirname, "..");
const GEN_DIR = path.join(__dirname, "character-gen");
const ROLES_PATH = path.join(GEN_DIR, "roles.json");
const REF_PATH = path.join(GEN_DIR, "style-ref.png");
const OUT_DIR = path.join(WEB_ROOT, "public", "images", "characters");

const args = new Set(process.argv.slice(2));
const getArg = (name) => {
  const hit = process.argv.find((a) => a.startsWith(`${name}=`));
  return hit ? hit.slice(name.length + 1) : "";
};

const ONLY = new Set(
  getArg("--only")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);
const GENDER = getArg("--gender"); // male | female | ""
const FORCE = args.has("--force");
const DRY = args.has("--dry-run");
const UPDATE_DB = args.has("--update-db");
/** Default: only active DB characters (c_status=1). Pass --all-roles to use full roles.json. */
const ALL_ROLES = args.has("--all-roles");
const CONCURRENCY = Number(getArg("--concurrency") || "2");
const MODEL = getArg("--model") || "openai/gpt-image-2";
const QUALITY = getArg("--quality") || "medium";

function loadDotEnvLocal() {
  const envPath = path.join(WEB_ROOT, ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq);
    let val = trimmed.slice(eq + 1);
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadDotEnvLocal();

function filenameFor(gender, slug) {
  return `character-${gender}-${slug}.png`;
}

function buildPrompt(style, gender, role) {
  const hair =
    gender === "male"
      ? "short neat brown hair"
      : "mid-length voluminous brown hair with side fringe";
  return [
    style,
    `${gender === "male" ? "Male" : "Female"} ${role.name} character.`,
    hair + ".",
    `Outfit and prop: ${role.outfit}.`,
    "Same joyful expression and proportions as the reference.",
  ].join(" ");
}

function resolveApi() {
  const gateway = process.env.AI_GATEWAY_API_KEY;
  const openai = process.env.OPENAI_API_KEY;
  if (gateway) {
    return {
      key: gateway,
      base: "https://ai-gateway.vercel.sh/v1",
      model: MODEL.startsWith("openai/") ? MODEL : `openai/${MODEL}`,
    };
  }
  if (openai) {
    return {
      key: openai,
      base: "https://api.openai.com/v1",
      model: MODEL.replace(/^openai\//, "") || "gpt-image-2",
    };
  }
  return null;
}

async function generateOne(api, prompt, outPath) {
  // Prefer edits with reference for style lock when available.
  if (fs.existsSync(REF_PATH)) {
    const form = new FormData();
    form.append("model", api.model);
    form.append("prompt", prompt);
    form.append("size", "1024x1024");
    form.append("quality", QUALITY);
    form.append("n", "1");
    const blob = new Blob([fs.readFileSync(REF_PATH)], { type: "image/png" });
    form.append("image", blob, "style-ref.png");

    const res = await fetch(`${api.base}/images/edits`, {
      method: "POST",
      headers: { Authorization: `Bearer ${api.key}` },
      body: form,
    });
    if (res.ok) {
      const json = await res.json();
      const b64 = json.data?.[0]?.b64_json;
      if (!b64) throw new Error("edits returned no image");
      fs.writeFileSync(outPath, Buffer.from(b64, "base64"));
      return "edits";
    }
    // Fall through to generations if edits unsupported.
    const errText = await res.text();
    if (![400, 404, 422].includes(res.status)) {
      throw new Error(`edits ${res.status}: ${errText.slice(0, 400)}`);
    }
  }

  const res = await fetch(`${api.base}/images/generations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${api.key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: api.model,
      prompt,
      size: "1024x1024",
      quality: QUALITY,
      n: 1,
    }),
  });
  if (!res.ok) {
    throw new Error(`generations ${res.status}: ${(await res.text()).slice(0, 400)}`);
  }
  const json = await res.json();
  const b64 = json.data?.[0]?.b64_json;
  if (!b64) throw new Error("generations returned no image");
  fs.writeFileSync(outPath, Buffer.from(b64, "base64"));
  return "generations";
}

async function mapPool(items, limit, fn) {
  const ret = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      ret[idx] = await fn(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return ret;
}

async function updateDb(jobs) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing Supabase env for --update-db");
  const sb = createClient(url, key);
  const byId = new Map();
  for (const job of jobs) {
    const row = byId.get(job.id) || { c_id: job.id };
    if (job.gender === "male") row.c_img_male = job.filename;
    else row.c_img_female = job.filename;
    byId.set(job.id, row);
  }
  for (const row of byId.values()) {
    const { c_id, ...patch } = row;
    patch.updated_at = new Date().toISOString();
    const { error } = await sb.from("characters").update(patch).eq("c_id", c_id);
    if (error) throw new Error(`DB update ${c_id}: ${error.message}`);
    console.log(`db ok c_id=${c_id}`, patch);
  }
}

async function loadActiveRoleIds() {
  if (ALL_ROLES) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    console.warn("No Supabase env; generating all roles.json entries. Pass nothing once DB is available to limit to active.");
    return null;
  }
  const sb = createClient(url, key);
  const { data, error } = await sb.from("characters").select("c_id").eq("c_status", 1);
  if (error) throw new Error(error.message);
  return new Set((data || []).map((r) => r.c_id));
}

async function main() {
  const catalog = JSON.parse(fs.readFileSync(ROLES_PATH, "utf8"));
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const activeIds = await loadActiveRoleIds();

  const genders = GENDER === "male" || GENDER === "female" ? [GENDER] : ["male", "female"];
  /** @type {{id:number,slug:string,name:string,gender:string,filename:string,prompt:string,outPath:string}[]} */
  const jobs = [];
  for (const role of catalog.roles) {
    if (activeIds && !activeIds.has(role.id)) continue;
    if (ONLY.size && !ONLY.has(role.slug)) continue;
    for (const gender of genders) {
      const filename = filenameFor(gender, role.slug);
      const outPath = path.join(OUT_DIR, filename);
      jobs.push({
        id: role.id,
        slug: role.slug,
        name: role.name,
        gender,
        filename,
        outPath,
        prompt: buildPrompt(catalog.style, gender, role),
      });
    }
  }

  console.log(`jobs=${jobs.length} out=${OUT_DIR}`);
  if (DRY) {
    for (const j of jobs) console.log(`[dry] ${j.filename} :: ${j.prompt.slice(0, 120)}...`);
    return;
  }

  const api = resolveApi();
  if (!api) {
    console.error(
      "No AI_GATEWAY_API_KEY or OPENAI_API_KEY. Wrote job list only.\n" +
        "Add a key to web/.env.local, then re-run.",
    );
    fs.writeFileSync(
      path.join(GEN_DIR, "jobs.json"),
      JSON.stringify(
        jobs.map(({ id, slug, name, gender, filename, prompt }) => ({
          id,
          slug,
          name,
          gender,
          filename,
          prompt,
        })),
        null,
        2,
      ),
    );
    console.log(`wrote ${path.join(GEN_DIR, "jobs.json")}`);
    if (UPDATE_DB) {
      const existing = jobs.filter((j) => fs.existsSync(j.outPath));
      if (!existing.length) throw new Error("No generated files to update DB with");
      await updateDb(existing);
    }
    process.exitCode = 1;
    return;
  }

  let ok = 0;
  let skipped = 0;
  let failed = 0;
  await mapPool(jobs, CONCURRENCY, async (job) => {
    if (!FORCE && fs.existsSync(job.outPath)) {
      skipped++;
      console.log(`skip ${job.filename}`);
      return;
    }
    try {
      const mode = await generateOne(api, job.prompt, job.outPath);
      ok++;
      console.log(`ok (${mode}) ${job.filename}`);
    } catch (err) {
      failed++;
      console.error(`fail ${job.filename}:`, err instanceof Error ? err.message : err);
    }
  });

  console.log(`done ok=${ok} skipped=${skipped} failed=${failed}`);
  if (UPDATE_DB) {
    const existing = jobs.filter((j) => fs.existsSync(j.outPath));
    await updateDb(existing);
  }
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
