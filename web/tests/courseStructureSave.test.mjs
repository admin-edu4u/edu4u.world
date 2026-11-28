import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { parseCourseStructure } from "../src/lib/courseStructure.ts";

const structure = { version: 1, enabled: true, years: [
  { id: "y1", title: { en: "Year 1" }, modules: [
    { id: "m1", name: { en: "Biology" }, code: "", credits: null, type: "core" },
  ], terms: [] },
] };
const source = readFileSync(new URL("../src/app/admin/course/actions.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
function harness(authorized = true) {
  const writes = [], paths = [];
  const previous = { i18n: { ch: { c_name: "旧课程" }, verification_marker: "preserved", course_structure: structure }, c_url_code: "biology" };
  const db = { from: () => ({
    select: () => ({ eq: () => ({ single: async () => ({ data: previous, error: null }) }) }),
    update: (row) => ({ eq: async (_, id) => { writes.push({ row, id }); return { error: null }; } }),
    insert: async (row) => { writes.push({ row }); return { error: null }; },
  }) };
  const stubs = {
    "@/lib/courseStructure": { parseCourseStructure },
    "@/lib/admin/cmsFields": { CMS_I18N_FIELDS: { course: ["c_name", "c_core"] } },
    "@/lib/i18n/cms": { parseI18nForm: (form) => form.get("c_name__ch") ? { ch: { c_name: form.get("c_name__ch") } } : {} },
    "next/cache": { revalidatePath: (path) => paths.push(path) },
    "next/navigation": { redirect: () => { throw new Error("REDIRECT"); } },
    "@/lib/admin/auth": { requireAdmin: async () => { if (!authorized) throw new Error("UNAUTHORIZED"); } },
    "@/lib/supabase/server": { createServiceClient: () => db },
    "@/lib/nextSerialId": { nextSerialId: async () => 123 },
    "@/lib/admin/constants": { joinCsvIds: (form, field) => form.getAll(field).join(",") },
    "@/lib/admin/actions": { deleteById: async () => {} },
    "@/lib/admin/status": { STATUS: { ACTIVE: 1 } },
  };
  const testModule = { exports: {} };
  vm.runInNewContext(compiled, { exports: testModule.exports, module: testModule, require: (name) => {
    if (!(name in stubs)) throw new Error("Unexpected dependency: " + name);
    return stubs[name];
  }, Date, JSON, Number, String, Object, Array, Error });
  return { save: testModule.exports.saveCourse, writes, paths };
}
function form(value = structure) {
  const data = new FormData();
  data.set("c_id", "72"); data.set("c_name", "Biology"); data.set("c_uni", "2");
  data.set("c_core", "<p>Legacy modules</p>"); data.set("c_name__ch", "生物学");
  if (value !== null) data.set("course_structure", JSON.stringify(value));
  return data;
}
test("saving preserves metadata, translations, legacy curriculum and structured ordering", async () => {
  const h = harness();
  await assert.rejects(h.save(form()), /REDIRECT/);
  assert.equal(h.writes.length, 1);
  const row = h.writes[0].row;
  assert.equal(row.i18n.verification_marker, "preserved");
  assert.equal(row.i18n.ch.c_name, "生物学");
  assert.equal(row.c_core, "<p>Legacy modules</p>");
  assert.equal(JSON.stringify(row.i18n.course_structure), JSON.stringify(structure));
  assert.ok(h.paths.includes("/course-details/biology"));
  assert.ok(h.paths.includes("/course-details/72"));
});
test("older forms preserve the saved structure", async () => {
  const h = harness();
  await assert.rejects(h.save(form(null)), /REDIRECT/);
  assert.equal(JSON.stringify(h.writes[0].row.i18n.course_structure), JSON.stringify(structure));
});
test("disabled drafts can be saved and new courses retain their structure", async () => {
  const h = harness();
  const data = form({ ...structure, enabled: false }); data.delete("c_id");
  await assert.rejects(h.save(data), /REDIRECT/);
  assert.equal(h.writes[0].row.c_id, 123);
  assert.equal(h.writes[0].row.i18n.course_structure.enabled, false);
});
test("invalid data and unauthorized saves never write", async () => {
  const invalid = harness(); const data = form(); data.set("course_structure", "{broken");
  await assert.rejects(invalid.save(data), /Invalid course structure/);
  assert.equal(invalid.writes.length, 0);
  const unauthorized = harness(false);
  await assert.rejects(unauthorized.save(form()), /UNAUTHORIZED/);
  assert.equal(unauthorized.writes.length, 0);
});
