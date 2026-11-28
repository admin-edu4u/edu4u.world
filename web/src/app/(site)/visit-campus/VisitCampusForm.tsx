"use client";

import { CheckCircle, Minus, Plus } from "@phosphor-icons/react/dist/ssr";
import { useMemo, useState } from "react";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { MalaysianPhoneInput } from "@/components/ui/MalaysianPhoneInput";
import { useT } from "@/components/LocaleProvider";
import { malaysianPhoneError } from "@/lib/phone";

type University = { u_id: number; u_name: string };

const YEAR = new Date().getFullYear();

export default function VisitCampusForm({ universities }: { universities: University[] }) {
  const t = useT();
  const [pax, setPax] = useState(1);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [formData, setFormData] = useState<Record<string, string>>({});

  const monthKeys = useMemo(
    () =>
      [
        "january",
        "february",
        "march",
        "april",
        "may",
        "june",
        "july",
        "august",
        "september",
        "october",
        "november",
        "december",
      ] as const,
    [],
  );

  const months = useMemo(() => monthKeys.map((key) => t(key)), [monthKeys, t]);

  const timeOptions = useMemo(
    () => ({
      "1": t("timeSlot1"),
      "2": t("timeSlot2"),
      "3": t("timeSlot3"),
      "4": t("timeSlot4"),
    }),
    [t],
  );

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const fd = new FormData(e.currentTarget);
    const contactNo = String(fd.get("contact_no") || "");
    const phoneErr = malaysianPhoneError(contactNo, { label: t("contactNumber") });
    if (phoneErr) {
      setError(phoneErr);
      return;
    }
    setLoading(true);
    const body = {
      vc_uni_id: fd.getAll("university[]").join(","),
      vc_salutation: fd.get("salutation"),
      vc_name: fd.get("full_name"),
      vc_ic_num: fd.get("ic_num"),
      vc_contact_no: contactNo,
      vc_pax: pax,
      vc_date: Number(fd.get("date") || 0),
      vc_month: Number(fd.get("month") || 0),
      vc_year: Number(fd.get("year") || 0),
      vc_time: Number(fd.get("time") || 0),
      vc_remarks: fd.get("remarks"),
    };
    setFormData({
      uni_name: universities
        .filter((u) => body.vc_uni_id.split(",").includes(String(u.u_id)))
        .map((u) => u.u_name)
        .join(", "),
      full_name: String(body.vc_name),
      ic_num: String(body.vc_ic_num),
      contact_num: String(body.vc_contact_no),
      preferred_date: `${body.vc_date} ${months[(body.vc_month as number) - 1] || ""} ${body.vc_year}`,
      preferred_time: timeOptions[String(body.vc_time) as keyof typeof timeOptions] || String(body.vc_time),
    });
    try {
      const res = await fetch("/api/visit-campus", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Submission failed");
      setSubmitted(true);
    } catch {
      setError(t("somethingWentWrong"));
    } finally {
      setLoading(false);
    }
  }

  if (submitted) {
    return (
      <div className="sucess-submission">
        <div className="success-icon-wrap">
          <CheckCircle weight="fill" size={24} color="#29DC50" />
        </div>
        <h1 className="visit-campus-text" style={{ marginTop: 12 }}>{t("submitSuccess")}</h1>
        <p className="uni-name">{t("submitWhatsapp")}</p>
        <p className="submission-details-text">{t("submitDetails")}</p>
        <div className="submission-div">
          {[
            [t("uniPreference"), formData.uni_name],
            [t("fullName"), formData.full_name],
            [t("icNumber"), formData.ic_num],
            [t("contactNumber"), formData.contact_num],
            [t("preferredDate"), formData.preferred_date],
            [t("preferredTime"), formData.preferred_time],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <span className="submission-user-label">{label}</span>
              <span className="submission-user-details">{value}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="submission-form visit-campus-form">
      <h1 className="visit-campus-text">{t("visitCampusTitle")}</h1>
      <p className="uni-name">{t("visitFormDesc")}</p>
      <form id="visit_campus_form" onSubmit={handleSubmit}>
        <div className="visit-form-fields">

          <div className="mt-10 mb-5">
            <label className="form-label" htmlFor="visit-university">{t("uniPreference")}</label>
            <SearchableSelect
              id="visit-university" name="university[]"
              multiple
              required
              placeholder={t("searchUni")}
              inputClassName="form-control form-control-solid"
              options={universities.map((u) => ({ value: String(u.u_id), label: u.u_name }))}
            />
            <span className="uni-location d-block mt-2" style={{ fontSize: 12 }}>
              {t("searchSelectUnis")}
            </span>
          </div>

          <div className="mb-5">
            <label className="form-label" htmlFor="visit-salutation">{t("salutation")}</label>
            <SearchableSelect
              id="visit-salutation" name="salutation"
              required
              placeholder={t("selectSalutation")}
              inputClassName="form-control form-control-solid"
              options={[
                { value: "Mr", label: t("mr") },
                { value: "Ms", label: t("ms") },
                { value: "Mrs", label: t("mrs") },
              ]}
            />
          </div>

          <div className="mb-5">
            <label className="form-label" htmlFor="visit-full_name">{t("fullName")}</label>
            <input type="text" id="visit-full_name" autoComplete="name" name="full_name" className="form-control form-control-solid" placeholder={t("enterFullname")} required />
          </div>

          <div className="mb-5">
            <label className="form-label" htmlFor="visit-ic_num">{t("icNumber")}</label>
            <input type="text" id="visit-ic_num" name="ic_num" className="form-control form-control-solid" placeholder={t("enterICNum")} required />
          </div>

          <div className="mb-5">
            <label className="form-label" htmlFor="visit-contact_no">{t("contactNumber")}</label>
            <MalaysianPhoneInput id="visit-contact_no" name="contact_no" className="form-control form-control-solid" required />
          </div>

          <div className="mb-5">
            <label className="form-label" htmlFor="visit-pax">{t("numberOfPax")}</label>
            <div className="visit-pax d-flex align-items-center gap-4">
              <button
                type="button"
                className="btn btn-icon btn-outline"
                aria-label={t("visitFewerPeople")}
                disabled={pax === 1}
                onClick={() => setPax((p) => Math.max(1, p - 1))}
              >
                <Minus weight="light" size={18} color="#21194d" />
              </button>
              <input type="text" id="visit-pax" name="pax" className="form-control text-center" readOnly value={pax} />
              <button
                type="button"
                className="btn btn-icon btn-outline"
                aria-label={t("visitMorePeople")}
                onClick={() => setPax((p) => p + 1)}
              >
                <Plus weight="light" size={18} color="white" />
              </button>
            </div>
          </div>

          <div className="mb-5">
            <span className="form-label" id="visit-date-label">{t("preferredDate")}</span>
            <span className="d-block uni-location pb-5" style={{ fontSize: 12 }}>
              {t("preferredDateHint")}
            </span>
            <div className="visit-date-fields" role="group" aria-labelledby="visit-date-label">
              <div className="visit-date-field">
                <SearchableSelect
                  aria-label={t("day")} id="visit-date" name="date"
                  required
                  placeholder={t("day")}
                  inputClassName="form-control form-control-solid"
                  options={Array.from({ length: 31 }, (_, i) => ({
                    value: String(i + 1),
                    label: String(i + 1),
                  }))}
                />
              </div>
              <div className="visit-date-field">
                <SearchableSelect
                  aria-label={t("month")} id="visit-month" name="month"
                  required
                  placeholder={t("month")}
                  inputClassName="form-control form-control-solid"
                  options={months.map((m, i) => ({ value: String(i + 1), label: m }))}
                />
              </div>
              <div className="visit-date-field">
                <SearchableSelect
                  aria-label={t("vcyear")} id="visit-year" name="year"
                  required
                  placeholder={t("vcyear")}
                  inputClassName="form-control form-control-solid"
                  options={[
                    { value: String(YEAR), label: String(YEAR) },
                    { value: String(YEAR + 1), label: String(YEAR + 1) },
                  ]}
                />
              </div>
            </div>
          </div>

          <div className="mb-5">
            <label className="form-label" htmlFor="visit-time">{t("preferredTime")}</label>
            <span className="d-block uni-location pb-5" style={{ fontSize: 12 }}>
              {t("preferredTimeHint")}
            </span>
            <SearchableSelect
              id="visit-time" name="time"
              required
              placeholder={t("searchTime")}
              inputClassName="form-control form-control-solid"
              options={Object.entries(timeOptions).map(([val, label]) => ({
                value: val,
                label,
              }))}
            />
          </div>

          <div className="mb-5">
            <label className="form-label" htmlFor="visit-remarks">{t("remarks")}</label>
            <textarea className="form-control form-control-solid" id="visit-remarks" name="remarks" rows={3} placeholder={t("enterRemarks")} />
          </div>

          {error && <p className="edu-form-error" role="alert">{error}</p>}

          <button type="submit" className="btn-submit-visit-form" disabled={loading}>
            {loading ? t("submitting") : t("submit")}
          </button>
        </div>
      </form>
    </div>
  );
}
