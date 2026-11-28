"use client";

import { useMemo, useState } from "react";
import CourseApplicationForm from "@/app/(site)/course-application/[url]/CourseApplicationForm";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { useT } from "@/components/LocaleProvider";

type CourseOption = {
  id: number;
  name: string;
  level: number | null;
  subCat: number | null;
};

type Qualification = { q_id: number; q_level: string };

export default function ScholarshipApplicationClient({
  scholarshipName,
  universityId,
  universityName,
  courses,
  qualifications,
  preferredLevels,
  preferredFields,
}: {
  scholarshipName: string;
  universityId: number;
  universityName: string;
  courses: CourseOption[];
  qualifications: Qualification[];
  preferredLevels: string[];
  preferredFields: string[];
}) {
  const t = useT();
  const ranked = useMemo(() => {
    const levelSet = new Set(preferredLevels);
    const fieldSet = new Set(preferredFields);
    return [...courses].sort((a, b) => {
      const score = (course: CourseOption) => {
        let value = 0;
        if (course.level != null && levelSet.has(String(course.level))) value += 2;
        if (course.subCat != null && fieldSet.has(String(course.subCat))) value += 3;
        return value;
      };
      return score(b) - score(a) || a.name.localeCompare(b.name);
    });
  }, [courses, preferredFields, preferredLevels]);

  const defaultCourseId = ranked[0] ? String(ranked[0].id) : "";
  const [courseId, setCourseId] = useState(defaultCourseId);
  const selected = ranked.find((course) => String(course.id) === courseId) || ranked[0];

  if (!selected) {
    return (
      <div className="submission-form edu-application">
        <h1 className="visit-campus-text">{t("scholarshipApplication")}</h1>
        <p className="uni-name">{t("noCoursesFound")}</p>
      </div>
    );
  }

  return (
    <div className="edu-form-flow">
      <div className="submission-form edu-application" style={{ width: "100%" }}>
        <h1 className="visit-campus-text">{t("scholarshipApplication")}</h1>
        <p className="uni-name">{t("scholarshipApplicationIntro")}</p>
      </div>
      <div className="edu-form-course-picker">
        <label className="form-label" htmlFor="scholarship-course-select">{t("selectCourse")}</label>
        <SearchableSelect
          id="scholarship-course-select"
          name="scholarship_course"
          placeholder={t("selectCourse")}
          value={courseId || String(selected.id)}
          onChange={(value) => setCourseId(Array.isArray(value) ? value[0] || "" : value)}
          options={ranked.map((course) => ({
            value: String(course.id),
            label: course.name,
          }))}
          required
          inputClassName="form-control form-control-solid"
        />
        <p className="edu-form-hint">{t("chooseCourseForScholarship")}</p>
      </div>
      <CourseApplicationForm
        key={selected.id}
        courseId={selected.id}
        courseName={selected.name}
        universityId={universityId}
        universityName={universityName}
        qualifications={qualifications}
        scholarshipName={scholarshipName}
        suppressHeader
      />
    </div>
  );
}
