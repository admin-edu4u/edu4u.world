"use client";

import { CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/LocaleProvider";
import {
  CounsellorRequestForm,
  type CounsellorFormSummary,
  type Qualification,
} from "@/components/counsellor/CounsellorRequestForm";

interface Props {
  courseId: number;
  courseName: string;
  universityName: string;
  qualifications: Qualification[];
}

export default function ConsultCounsellorForm({ courseId, courseName, universityName, qualifications }: Props) {
  const t = useT();
  const router = useRouter();
  const [submitted, setSubmitted] = useState(false);
  const [summary, setSummary] = useState<CounsellorFormSummary>({});

  if (submitted) {
    return (
      <div className="sucess-submission">
        <div className="success-icon-wrap">
          <CheckCircle weight="fill" size={24} color="#29DC50" />
        </div>
        <h1 className="visit-campus-text" style={{ marginTop: 12 }}>{t("submitSuccess")}</h1>
        <p className="uni-name">{t("counsellorWillContact")}</p>
        <p className="submission-details-text">{t("submitDetails")}</p>
        <div className="submission-div">
          {[
            [t("salutation"), summary.salutation],
            [t("fullName"), summary.name],
            [t("gender"), summary.gender],
            [t("dateOfBirth"), summary.dob],
            [t("secondarySchool"), summary.school_name],
            [t("mobileNumber"), summary.contact_no],
            [t("homePhoneNumber"), summary.home_contact_no],
            [t("prefCourse"), summary.preferred_course],
            [t("highestQ"), summary.qualification],
            [t("remarks"), summary.remarks],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <span className="submission-user-label">{label}</span>
              <span className="submission-user-details">{value || "-"}</span>
            </div>
          ))}
        </div>
        <button className="btn-submit-visit-form" style={{ marginTop: 24 }} onClick={() => router.push("/")}>
          {t("backToHome")}
        </button>
      </div>
    );
  }

  return (
    <div className="submission-form counsellor-form-shell">
      <h1 className="visit-campus-text">{t("consultOurCounsellor")}</h1>
      <p className="uni-name">
        {t("consultCounsellorLead")}{" "}
        <strong>{courseName}</strong> ({universityName}).
      </p>

      <CounsellorRequestForm
        courseId={courseId}
        qualifications={qualifications}
        onSuccess={(s) => {
          setSummary(s);
          setSubmitted(true);
          window.scrollTo(0, 0);
        }}
      />
    </div>
  );
}
