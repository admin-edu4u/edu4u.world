import assert from "node:assert/strict";
import test from "node:test";
import {
  parseCourseStructure, readCourseStructure, structureText, duplicateStructureNode, moveStructureItem,
} from "../src/lib/courseStructure.ts";

const fixture = () => ({
  version: 1, enabled: true,
  years: [
    { id: "y1", title: { en: "Year 1", ch: "第一年" }, modules: [], terms: [
      { id: "s1", title: { en: "Semester 1" }, modules: [
        { id: "m1", name: { en: "Academic English", bm: "Bahasa Inggeris Akademik" }, code: "ENG101", credits: 3, type: "core" },
        { id: "m2", name: { en: "Choose an elective" }, code: "", credits: null, type: "elective" },
      ] },
    ] },
    { id: "y2", title: { en: "Industrial training" }, terms: [], modules: [
      { id: "m3", name: { en: "Internship" }, code: "", credits: 0, type: "other" },
    ] },
  ],
});

test("round-trips nested and direct subjects, optional fields and translations", () => {
  const original = fixture();
  assert.deepEqual(parseCourseStructure(JSON.parse(JSON.stringify(original))), original);
  assert.equal(structureText(original.years[0].title, "ch"), "第一年");
  assert.equal(structureText(original.years[0].title, "bm"), "Year 1");
});
test("absent and corrupt metadata preserve the legacy display", () => {
  for (const value of [null, {}, { ch: {} }, { course_structure: { version: 99 } }]) {
    assert.deepEqual(readCourseStructure(value), { version: 1, enabled: false, years: [] });
  }
  assert.deepEqual(readCourseStructure({ ch: { c_name: "课程" }, course_structure: fixture() }), fixture());
});
test("cannot publish empty structures or empty containers", () => {
  assert.throws(() => parseCourseStructure({ version: 1, enabled: true, years: [] }), /at least one subject/);
  const data = fixture(); data.years[0].terms[0].modules = [];
  assert.throws(() => parseCourseStructure(data), /published year/);
  data.enabled = false;
  assert.doesNotThrow(() => parseCourseStructure(data));
});
test("rejects invalid names, credits, types, duplicate IDs, and excessive groups", () => {
  for (const change of [
    (d) => { d.years[0].terms[0].modules[0].credits = -1; },
    (d) => { d.years[0].terms[0].modules[0].credits = "3"; },
    (d) => { d.years[0].terms[0].modules[0].credits = NaN; },
    (d) => { d.years[0].terms[0].modules[0].type = "unknown"; },
    (d) => { d.years[0].terms[0].modules[0].name.en = " "; },
    (d) => { d.years[0].terms[0].modules[0].name.en = "a".repeat(301); },
    (d) => { d.years[1].id = d.years[0].id; },
    (d) => { d.years = Array(31).fill(d.years[0]); },
  ]) {
    const data = fixture(); change(data);
    assert.throws(() => parseCourseStructure(data));
  }
});
test("reordering preserves IDs and leaves the original array untouched", () => {
  const data = fixture(); const moved = moveStructureItem(data.years, 1, -1);
  assert.deepEqual(moved.map((year) => year.id), ["y2", "y1"]);
  assert.deepEqual(data.years.map((year) => year.id), ["y1", "y2"]);
  assert.deepEqual(moveStructureItem(data.years, 0, -1), data.years);
});
test("duplicate groups have unique IDs at every depth and independent content", () => {
  const data = fixture(); const copy = duplicateStructureNode(data.years[0]);
  assert.notEqual(copy.id, data.years[0].id);
  assert.notEqual(copy.terms[0].id, data.years[0].terms[0].id);
  assert.notEqual(copy.terms[0].modules[0].id, data.years[0].terms[0].modules[0].id);
  copy.terms[0].modules[0].name.en = "Changed";
  assert.equal(data.years[0].terms[0].modules[0].name.en, "Academic English");
  data.years.push(copy);
  assert.doesNotThrow(() => parseCourseStructure(data));
});
test("unknown properties are not persisted by the allow-list parser", () => {
  const data = fixture(); data.untrusted = "<script>alert(1)</script>";
  data.years[0].terms[0].modules[0].extra = true;
  const parsed = parseCourseStructure(data);
  assert.equal(parsed.untrusted, undefined);
  assert.equal(parsed.years[0].terms[0].modules[0].extra, undefined);
});
