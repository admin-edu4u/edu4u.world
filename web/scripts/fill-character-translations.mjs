/**
 * Fill characters.i18n (ch/bm) for c_name, c_major, c_desc.
 * Uses curated name maps + MyMemory for longer text (same provider as /api/admin/translate).
 *
 * From web/:
 *   node scripts/fill-character-translations.mjs
 *   node scripts/fill-character-translations.mjs --force
 *   node scripts/fill-character-translations.mjs --only=86,2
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

const NAME_CH = {
  "Health Science": "健康科学",
  Medicine: "医学",
  Dentistry: "牙医学",
  Veterinary: "兽医学",
  "Chinese Medicine": "中医学",
  Optometry: "视光学",
  Pharmacy: "药学",
  Nursing: "护理学",
  Physiotherapy: "物理治疗",
  Astronomers: "天文学",
  "Applied Science": "应用科学",
  Nutrition: "营养学",
  Biomedical: "生物医学",
  Biotechnology: "生物技术",
  "Food Science": "食品科学",
  "Sport Science": "运动科学",
  "Marine Biology": "海洋生物学",
  Geology: "地质学",
  "Environment Science": "环境科学",
  Engineering: "工程学",
  "Civil Engineering": "土木工程",
  "Mechanical Engineering": "机械工程",
  "Electrical and Electronic Engineering": "电气与电子工程",
  "Mechatronic Engineering": "机电一体化工程",
  "Chemical Engineering": "化学工程",
  "Aerospace Engineering": "航空航天工程",
  "Petroleum Engineering": "石油工程",
  "Environment Engineering": "环境工程",
  "Social Science": "社会科学",
  Counselling: "辅导咨询",
  Psychology: "心理学",
  "International Relations": "国际关系",
  English: "英语",
  Education: "教育学",
  "Chinese Studies": "中文研究",
  "Special Education": "特殊教育",
  "Early Childhood Education": "幼儿教育",
  "Information Technology": "信息技术",
  "Computer Science": "计算机科学",
  "Software Engineering": "软件工程",
  "Cyber Security": "网络安全",
  "Cloud Computing": "云计算",
  "Mobile Technology": "移动技术",
  "Artificial Intelligence": "人工智能",
  "Multimedia Technology": "多媒体技术",
  "Data Science & Analytics": "数据科学与分析",
  "Built Environment": "建筑环境",
  Architecture: "建筑学",
  "Quantity Surveying": "工料测量",
  "Real Estate Management": "房地产管理",
  "Mass Communications": "大众传播",
  "Mass Communication": "大众传播",
  Advertising: "广告学",
  Broadcasting: "广播学",
  Journalism: "新闻学",
  "Public Relations": "公共关系",
  Law: "法律",
  Business: "商科",
  "Actuarial Science": "精算学",
  Accounting: "会计学",
  Finance: "金融学",
  Economic: "经济学",
  Marketing: "市场营销",
  Logistic: "物流学",
  "International Business": "国际商务",
  "Business Psychology": "商业心理学",
  "E-commerce/E-Business": "电子商务",
  "Human Resource Management": "人力资源管理",
  "Business Management/ Administration": "工商管理",
  Design: "设计",
  "Fine Art": "纯艺术",
  Illustration: "插画",
  Animation: "动画",
  "Game Design": "游戏设计",
  "Graphic Design": "平面设计",
  "Fashion Design": "时装设计",
  "Multimedia Design": "多媒体设计",
  "Interior Design": "室内设计",
  Hospitality: "酒店与旅游",
  "Culinary Arts": "厨艺",
  Bakery: "烘焙",
  "Hotel Management": "酒店管理",
  "Tourism Management": "旅游管理",
  "Event Management": "活动管理",
  Music: "音乐",
};

const NAME_BM = {
  "Health Science": "Sains Kesihatan",
  Medicine: "Perubatan",
  Dentistry: "Pergigian",
  Veterinary: "Veterinar",
  "Chinese Medicine": "Perubatan Cina",
  Optometry: "Optometri",
  Pharmacy: "Farmasi",
  Nursing: "Kejururawatan",
  Physiotherapy: "Fisioterapi",
  Astronomers: "Astronomi",
  "Applied Science": "Sains Gunaan",
  Nutrition: "Pemakanan",
  Biomedical: "Bioperubatan",
  Biotechnology: "Bioteknologi",
  "Food Science": "Sains Makanan",
  "Sport Science": "Sains Sukan",
  "Marine Biology": "Biologi Marin",
  Geology: "Geologi",
  "Environment Science": "Sains Alam Sekitar",
  Engineering: "Kejuruteraan",
  "Civil Engineering": "Kejuruteraan Awam",
  "Mechanical Engineering": "Kejuruteraan Mekanikal",
  "Electrical and Electronic Engineering": "Kejuruteraan Elektrik dan Elektronik",
  "Mechatronic Engineering": "Kejuruteraan Mekatronik",
  "Chemical Engineering": "Kejuruteraan Kimia",
  "Aerospace Engineering": "Kejuruteraan Aeroangkasa",
  "Petroleum Engineering": "Kejuruteraan Petroleum",
  "Environment Engineering": "Kejuruteraan Alam Sekitar",
  "Social Science": "Sains Sosial",
  Counselling: "Kaunseling",
  Psychology: "Psikologi",
  "International Relations": "Hubungan Antarabangsa",
  English: "Bahasa Inggeris",
  Education: "Pendidikan",
  "Chinese Studies": "Pengajian Cina",
  "Special Education": "Pendidikan Khas",
  "Early Childhood Education": "Pendidikan Awal Kanak-kanak",
  "Information Technology": "Teknologi Maklumat",
  "Computer Science": "Sains Komputer",
  "Software Engineering": "Kejuruteraan Perisian",
  "Cyber Security": "Keselamatan Siber",
  "Cloud Computing": "Pengkomputeran Awan",
  "Mobile Technology": "Teknologi Mudah Alih",
  "Artificial Intelligence": "Kecerdasan Buatan",
  "Multimedia Technology": "Teknologi Multimedia",
  "Data Science & Analytics": "Sains Data dan Analitik",
  "Built Environment": "Persekitaran Binaan",
  Architecture: "Seni Bina",
  "Quantity Surveying": "Ukur Bahan",
  "Real Estate Management": "Pengurusan Hartanah",
  "Mass Communications": "Komunikasi Massa",
  "Mass Communication": "Komunikasi Massa",
  Advertising: "Pengiklanan",
  Broadcasting: "Penyiaran",
  Journalism: "Kewartawanan",
  "Public Relations": "Perhubungan Awam",
  Law: "Undang-undang",
  Business: "Perniagaan",
  "Actuarial Science": "Sains Aktuari",
  Accounting: "Perakaunan",
  Finance: "Kewangan",
  Economic: "Ekonomi",
  Marketing: "Pemasaran",
  Logistic: "Logistik",
  "International Business": "Perniagaan Antarabangsa",
  "Business Psychology": "Psikologi Perniagaan",
  "E-commerce/E-Business": "E-dagang / E-Perniagaan",
  "Human Resource Management": "Pengurusan Sumber Manusia",
  "Business Management/ Administration": "Pengurusan / Pentadbiran Perniagaan",
  Design: "Reka Bentuk",
  "Fine Art": "Seni Halus",
  Illustration: "Ilustrasi",
  Animation: "Animasi",
  "Game Design": "Reka Bentuk Permainan",
  "Graphic Design": "Reka Bentuk Grafik",
  "Fashion Design": "Reka Bentuk Fesyen",
  "Multimedia Design": "Reka Bentuk Multimedia",
  "Interior Design": "Reka Bentuk Dalaman",
  Hospitality: "Hospitaliti",
  "Culinary Arts": "Seni Kulinari",
  Bakery: "Bakeri",
  "Hotel Management": "Pengurusan Hotel",
  "Tourism Management": "Pengurusan Pelancongan",
  "Event Management": "Pengurusan Acara",
  Music: "Muzik",
};

const CHUNK_LIMIT = 450;
const DELAY_MS = 350;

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

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function stripHtml(value) {
  return String(value || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function chunkText(text) {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= CHUNK_LIMIT) return [trimmed];
  const chunks = [];
  let remaining = trimmed;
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

/** Unofficial Google translate endpoint used as fallback when MyMemory rate-limits. */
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
      if (attempt === 0) return await translateChunkMyMemory(text, to);
      // After first failure (often 429), prefer Google.
      return await translateChunkGoogle(text, to);
    } catch (err) {
      lastErr = err;
      await sleep(800 * (attempt + 1));
      try {
        return await translateChunkGoogle(text, to);
      } catch (err2) {
        lastErr = err2;
        await sleep(1200 * (attempt + 1));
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

function hasLocaleFields(i18n, locale) {
  const bag = i18n?.[locale] || {};
  return Boolean(bag.c_name && bag.c_desc);
}

async function main() {
  loadDotEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing Supabase env");

  const sb = createClient(url, key);
  let query = sb
    .from("characters")
    .select("c_id,c_name,c_major,c_desc,c_status,i18n")
    .order("c_id");
  if (ONLY.size) query = query.in("c_id", [...ONLY]);
  else query = query.neq("c_name", "test stream");

  const { data, error } = await query;
  if (error) throw error;

  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of data || []) {
    const prev =
      row.i18n && typeof row.i18n === "object" && !Array.isArray(row.i18n) ? row.i18n : {};
    if (!FORCE && hasLocaleFields(prev, "ch") && hasLocaleFields(prev, "bm")) {
      skipped++;
      continue;
    }

    const name = String(row.c_name || "").trim();
    const major = String(row.c_major || "").trim();
    const desc = stripHtml(row.c_desc || "");

    try {
      const ch = { ...(prev.ch || {}) };
      const bm = { ...(prev.bm || {}) };

      if (name) {
        if (FORCE || !ch.c_name) ch.c_name = NAME_CH[name] || (await translateText(name, "ch"));
        if (FORCE || !bm.c_name) bm.c_name = NAME_BM[name] || (await translateText(name, "bm"));
      }
      if (major) {
        if (FORCE || !ch.c_major) ch.c_major = await translateText(major, "ch");
        if (FORCE || !bm.c_major) bm.c_major = await translateText(major, "bm");
      }
      if (desc) {
        if (FORCE || !ch.c_desc) ch.c_desc = await translateText(desc, "ch");
        if (FORCE || !bm.c_desc) bm.c_desc = await translateText(desc, "bm");
      }

      const i18n = { ...prev, ch, bm };
      const { error: upErr } = await sb
        .from("characters")
        .update({ i18n, updated_at: new Date().toISOString() })
        .eq("c_id", row.c_id);
      if (upErr) throw new Error(upErr.message);

      updated++;
      console.log(`ok c_id=${row.c_id} ${name}`);
    } catch (err) {
      failed++;
      console.error(`fail c_id=${row.c_id} ${name}:`, err instanceof Error ? err.message : err);
    }
  }

  console.log(JSON.stringify({ total: data?.length || 0, updated, skipped, failed }, null, 2));
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
