"use client";

import { Camera, PencilSimple, X } from "@phosphor-icons/react/dist/ssr";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useT } from "@/components/LocaleProvider";
import { PasswordInput } from "@/components/ui/PasswordInput";
import type { MemberProfilePayload } from "@/lib/member/profile";
import type { AccountSection } from "@/lib/member/accountSections";
import { accountSectionFromPath } from "@/lib/member/accountSections";
import {
  MemberAccountMobileNav,
  MemberAccountSidebar,
} from "@/components/member-account/MemberAccountSidebar";
import { MemberAccountDocumentsPanel } from "@/components/member-account/MemberAccountDocumentsPanel";
import { usePathname } from "next/navigation";

const CloseSvg = () => (
  <X weight="light" size={24} color="white" />
);

const SECTION_META: Record<
  AccountSection,
  { titleKey: "myAccount" | "studentProfile" | "myDocument"; leadKey: string; leadFallback: string }
> = {
  account: {
    titleKey: "myAccount",
    leadKey: "accountLead",
    leadFallback: "Update your photo, contact details, and password.",
  },
  "student-profile": {
    titleKey: "studentProfile",
    leadKey: "studentProfileLead",
    leadFallback: "Your academic results and Pathway360 character profile.",
  },
  documents: {
    titleKey: "myDocument",
    leadKey: "documentsLead",
    leadFallback: "Upload verification documents, transcripts, and your resume.",
  },
};

function translateText(t: (key: string) => string, key: string, fallback: string): string {
  const value = t(key);
  return value !== key ? value : fallback;
}

type Props = {
  /** @deprecated Section is derived from the URL when using account layout. */
  section?: AccountSection;
};

export function MemberAccountPage({ section: sectionProp }: Props = {}) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const section =
    sectionProp ?? accountSectionFromPath(pathname ?? "") ?? "account";
  const meta = SECTION_META[section];
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<MemberProfilePayload | null>(null);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [saveMsg, setSaveMsg] = useState("");
  const [saveError, setSaveError] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwdError, setPwdError] = useState("");
  const [pwdSaving, setPwdSaving] = useState(false);
  const [docSaving, setDocSaving] = useState(false);
  const [docMsg, setDocMsg] = useState("");
  const [docError, setDocError] = useState(false);
  const [icFrontFile, setIcFrontFile] = useState<File | null>(null);
  const [icBackFile, setIcBackFile] = useState<File | null>(null);
  const [resultFiles, setResultFiles] = useState<File[]>([]);
  const [resumeFiles, setResumeFiles] = useState<File[]>([]);

  const loadProfile = useCallback(async () => {
    setSaveMsg("");
    setSaveError(false);
    try {
      const res = await fetch("/api/member/profile", { credentials: "include" });
      const json = (await res.json()) as MemberProfilePayload | { status: false };
      if (json.status && "details" in json) {
        setData(json);
        setName(json.details.name);
        setContact(json.details.contact_no);
        setPhotoPreview(json.details.profile_pic || "/assets/media/svg/avatars/blank_1.svg");
      }
    } catch {
      /* profile fetch failed; shell stays visible */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const onSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg("");
    setSaveError(false);
    try {
      const form = new FormData();
      form.set("name", name);
      form.set("contact_no", contact);
      if (photoFile) form.set("profile_pic", photoFile);
      const res = await fetch("/api/member/profile", {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const json = (await res.json()) as { status?: boolean; msg?: string };
      if (json.status) {
        setSaveMsg(t("saveSuccess") !== "saveSuccess" ? t("saveSuccess") : json.msg ?? "Saved");
        setPhotoFile(null);
        router.refresh();
        await loadProfile();
      } else {
        setSaveError(true);
        setSaveMsg(json.msg && t(json.msg) !== json.msg ? t(json.msg) : t("errSystem"));
      }
    } catch {
      setSaveError(true);
      setSaveMsg(t("networkError"));
    } finally {
      setSaving(false);
    }
  };

  const onChangePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPwdError("");
    const fd = new FormData(e.currentTarget);
    setPwdSaving(true);
    try {
      const res = await fetch("/api/member/change-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          curr_pass: fd.get("curr_pass"),
          pass: fd.get("pass"),
          confirm_pass: fd.get("confirm_pass"),
        }),
      });
      const json = (await res.json()) as { status?: boolean; msg?: string };
      if (json.status) {
        setPwdOpen(false);
        e.currentTarget.reset();
      } else {
        const msg = json.msg ?? "";
        setPwdError(msg && t(msg) !== msg ? t(msg) : msg || t("errSystem"));
      }
    } catch {
      setPwdError(t("networkError"));
    } finally {
      setPwdSaving(false);
    }
  };

  const documentStatusLabel = (status: number) => {
    if (status === 2) return t("documentApproved");
    if (status === 3) return t("documentRejectedUpload");
    return t("documentReviewing");
  };

  const onSaveDocuments = async (e: React.FormEvent) => {
    e.preventDefault();
    setDocSaving(true);
    setDocMsg("");
    setDocError(false);
    try {
      const form = new FormData();
      if (icFrontFile) form.set("ic_front", icFrontFile);
      if (icBackFile) form.set("ic_back", icBackFile);
      resultFiles.forEach((f) => form.append("result[]", f));
      resumeFiles.forEach((f) => form.append("resume[]", f));
      const res = await fetch("/api/member/documents", {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const json = (await res.json()) as { status?: boolean; msg?: string };
      if (json.status) {
        setDocMsg(t("documentSavedSuccess"));
        setIcFrontFile(null);
        setIcBackFile(null);
        setResultFiles([]);
        setResumeFiles([]);
        await loadProfile();
      } else {
        setDocError(true);
        const key = json.msg ?? "errSystem";
        setDocMsg(t(key) !== key ? t(key) : t("errSystem"));
      }
    } catch {
      setDocError(true);
      setDocMsg(t("networkError"));
    } finally {
      setDocSaving(false);
    }
  };

  const onRemoveDocument = async (id: number) => {
    setDocMsg("");
    setDocError(false);
    try {
      const res = await fetch(`/api/member/documents?id=${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const json = (await res.json()) as { status?: boolean };
      if (json.status) {
        await loadProfile();
      } else {
        setDocError(true);
        setDocMsg(t("errSystem"));
      }
    } catch {
      setDocError(true);
      setDocMsg(t("networkError"));
    }
  };

  const blankAvatar = "/assets/media/svg/avatars/blank_1.svg";

  return (
    <>
      <div className="edu-member-account-page">
        <div className="container edu-member-account-container">
          <header className="edu-member-account-header">
            <p className="edu-member-account-eyebrow">{t("account")}</p>
            <h1 className="edu-member-account-title">{t(meta.titleKey)}</h1>
            <p className="edu-member-account-lead">
              {translateText(t, meta.leadKey, meta.leadFallback)}
            </p>
          </header>

          <div className="edu-member-account-layout edu-profile-modal-layout">
            <MemberAccountMobileNav active={section} />
            <MemberAccountSidebar active={section} />
            <div className="edu-profile-main edu-member-account-main">
              {section === "account" && (
                <div className="edu-profile-panel edu-account-settings" id="my_account">
                  <form id="update_user_form" className="edu-account-settings-form" onSubmit={onSaveAccount}>
                    <section className="edu-account-settings-section">
                      <div className="edu-account-photo-row">
                        <div
                          className="edu-account-avatar"
                          style={{
                            backgroundImage: `url('${photoPreview || blankAvatar}')`,
                          }}
                          role="img"
                          aria-label={t("name")}
                        />
                        <div className="edu-account-photo-copy">
                          <span className="edu-account-section-title">
                            {translateText(t, "profilePhoto", "Profile photo")}
                          </span>
                          <p className="edu-account-section-desc">
                            {translateText(
                              t,
                              "profilePhotoHint",
                              "JPG or PNG, ideally square.",
                            )}
                          </p>
                          <label className="edu-account-secondary-btn">
                            <Camera size={16} weight="regular" aria-hidden />
                            <span>
                              {t("uploadPhoto") !== "uploadPhoto" ? t("uploadPhoto") : "Upload photo"}
                            </span>
                            <input
                              type="file"
                              name="profile_pic"
                              accept=".png,.jpg,.jpeg"
                              className="edu-account-docs-input-hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                setPhotoFile(f);
                                setPhotoPreview(URL.createObjectURL(f));
                              }}
                            />
                          </label>
                          {photoFile ? (
                            <span className="edu-account-file-chip">{photoFile.name}</span>
                          ) : null}
                        </div>
                      </div>
                    </section>

                    <section className="edu-account-settings-section">
                      <h2 className="edu-account-section-title">
                        {translateText(t, "accountYourDetails", "Your details")}
                      </h2>
                      <div className="edu-account-field">
                        <label className="edu-account-label" htmlFor="profile_name">
                          {t("name")}
                        </label>
                        <input
                          type="text"
                          id="profile_name"
                          className="edu-account-input"
                          name="name"
                          value={name}
                          placeholder={t("enterFullname")}
                          onChange={(e) => setName(e.target.value)}
                          autoComplete="name"
                        />
                      </div>
                      <div className="edu-account-field">
                        <label className="edu-account-label" htmlFor="profile_contact">
                          {t("phoneNumber")}
                        </label>
                        <input
                          type="tel"
                          id="profile_contact"
                          className="edu-account-input"
                          name="contact_no"
                          value={contact}
                          placeholder={t("enterPhoneNum")}
                          onChange={(e) => setContact(e.target.value)}
                          autoComplete="tel"
                        />
                      </div>
                    </section>

                    <section className="edu-account-settings-section">
                      <h2 className="edu-account-section-title">{t("emailPassword")}</h2>
                      <div className="edu-account-security-card">
                        <div className="edu-account-security-copy">
                          <span className="edu-account-security-label">
                            {translateText(t, "signInEmail", "Sign-in email")}
                          </span>
                          <span className="edu-account-security-value">
                            {data?.details.email ? (
                              <a href={`mailto:${data.details.email}`}>{data.details.email}</a>
                            ) : (
                              <span className="edu-account-muted">
                                {translateText(t, "notSet", "Not set")}
                              </span>
                            )}
                          </span>
                          <p className="edu-account-section-desc">
                            {translateText(
                              t,
                              "passwordSecurityHint",
                              "Use a strong password you do not reuse elsewhere.",
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="edu-account-secondary-btn"
                          onClick={() => setPwdOpen(true)}
                        >
                          {t("changePassword")}
                        </button>
                      </div>
                    </section>

                    <div className="edu-account-form-footer">
                      {saveMsg ? (
                        <p
                          className={`edu-account-feedback${saveError ? " edu-account-feedback--error" : " edu-account-feedback--success"}`}
                          role="status"
                        >
                          {saveMsg}
                        </p>
                      ) : (
                        <span className="edu-account-footer-spacer" aria-hidden />
                      )}
                      <button
                        type="submit"
                        className="btn-submit-contact-us edu-account-save"
                        disabled={saving}
                      >
                        {saving ? t("loading") : t("save")}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {section === "student-profile" && (
                <div className="edu-profile-panel edu-account-student" id="student_profile">
                  {loading ? (
                    <div className="edu-account-skeleton" aria-busy="true" aria-label={t("loading")}>
                      <div className="edu-account-skeleton-line" />
                      <div className="edu-account-skeleton-line edu-account-skeleton-line--short" />
                      <div className="edu-account-skeleton-block" />
                    </div>
                  ) : !data ? (
                    <p className="edu-account-empty" role="alert">
                      {translateText(t, "profileLoadError", "Could not load your profile. Please refresh.")}
                    </p>
                  ) : (
                    <>
                      <section className="edu-account-settings-section">
                        <h2 className="edu-account-section-title">{t("myAcademicResult")}</h2>
                        <div id="academic_result_list" className="edu-account-result-list">
                          {data.result.length === 0 ? (
                            <p className="edu-account-empty">
                              {t("noData") !== "noData" ? t("noData") : "No academic results yet."}
                            </p>
                          ) : (
                            <ul className="edu-account-result-ul">
                              {data.result.map((r) => (
                                <li key={r.id} className="edu-account-result-row">
                                  <span className="edu-account-result-name">{r.name}</span>
                                  <span className="edu-account-result-grade">{r.grade}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </section>

                      <section className="edu-account-settings-section">
                        <div className="edu-account-section-head">
                          <div>
                            <h2 className="edu-account-section-title">{t("top3Characters")}</h2>
                            <p className="edu-account-section-desc">{t("selectCharacter")}</p>
                          </div>
                          <Link className="edu-account-text-link" href="/characters">
                            <PencilSimple size={14} weight="bold" aria-hidden />
                            {t("editProfile")}
                          </Link>
                        </div>
                        {data.character.length === 0 ? (
                          <p className="edu-account-empty">
                            {translateText(
                              t,
                              "noCharactersYet",
                              "Take Pathway360 to discover your top characters.",
                            )}
                          </p>
                        ) : (
                          <div className="edu-account-character-grid">
                            {data.character.map((c) => (
                              <div key={c.id} className="edu-account-character-card">
                                {c.img ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={c.img} alt="" className="edu-account-character-img" />
                                ) : (
                                  <div className="edu-account-character-img edu-account-character-img--empty" />
                                )}
                                <span className="edu-account-character-name">{c.name}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                    </>
                  )}
                </div>
              )}

              {section === "documents" &&
                (loading ? (
                  <div className="edu-profile-panel" aria-busy="true" aria-label={t("loading")}>
                    <div className="edu-account-skeleton">
                      <div className="edu-account-skeleton-line" />
                      <div className="edu-account-skeleton-line edu-account-skeleton-line--short" />
                      <div className="edu-account-skeleton-block" />
                      <div className="edu-account-skeleton-block" />
                    </div>
                  </div>
                ) : !data ? (
                  <div className="edu-profile-panel">
                    <p className="edu-account-empty" role="alert">
                      {translateText(t, "profileLoadError", "Could not load your profile. Please refresh.")}
                    </p>
                  </div>
                ) : (
                  <MemberAccountDocumentsPanel
                    data={data}
                    t={t}
                    documentStatusLabel={documentStatusLabel}
                    icFrontFile={icFrontFile}
                    icBackFile={icBackFile}
                    resultFiles={resultFiles}
                    resumeFiles={resumeFiles}
                    onIcFrontChange={setIcFrontFile}
                    onIcBackChange={setIcBackFile}
                    onResultChange={setResultFiles}
                    onResumeChange={setResumeFiles}
                    onRemoveDocument={(id) => void onRemoveDocument(id)}
                    onSubmit={onSaveDocuments}
                    docMsg={docMsg}
                    docError={docError}
                    docSaving={docSaving}
                  />
                ))}
            </div>
          </div>
        </div>
      </div>

      {pwdOpen ? (
        <div
          className="modal fade edu-site-modal show"
          tabIndex={-1}
          id="profile_change_pwd_modal"
          role="dialog"
          aria-modal
          style={{ background: "rgba(0, 0, 0, 0.50)", display: "flex", zIndex: 1060 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPwdOpen(false);
          }}
        >
          <div className="modal-dialog modal-dialog-centered edu-modal-dialog">
            <div className="modal-content edu-modal-content" style={{ padding: 24 }}>
              <div className="modal-header p-0">
                <h3 className="modal-title">{t("changePassword")}</h3>
                <div
                  className="btn btn-icon btn-sm ms-2 btn-close-modal"
                  onClick={() => setPwdOpen(false)}
                  role="button"
                  tabIndex={0}
                  aria-label="Close"
                >
                  <CloseSvg />
                </div>
              </div>
              <div className="separator-top mt-4" />
              <div className="modal-body p-0 mt-8">
                <form id="forget_password_form" onSubmit={onChangePassword}>
                  {pwdError ? (
                    <p className="text-danger small mb-3" role="alert">
                      {pwdError}
                    </p>
                  ) : null}
                  <div className="mb-8">
                    <label className="form-label modal-profile-title">{t("currentPassword")}</label>
                    <PasswordInput
                      name="curr_pass"
                      placeholder={t("currentPassword")}
                      autoComplete="current-password"
                    />
                  </div>
                  <div className="mb-8">
                    <label className="form-label modal-profile-title">{t("newPassword")}</label>
                    <PasswordInput
                      name="pass"
                      placeholder={t("newPassword")}
                      autoComplete="new-password"
                    />
                    <div className="ms-3 mt-3">
                      <span className="pwd-guide">{t("newPasswordReq")}</span>
                    </div>
                  </div>
                  <div className="mb-8">
                    <label className="form-label modal-profile-title">{t("repeatNewPassword")}</label>
                    <PasswordInput
                      name="confirm_pass"
                      placeholder={t("repeatNewPassword")}
                      autoComplete="new-password"
                    />
                  </div>
                  <button type="submit" className="w-100 apply-scholarship-btn" disabled={pwdSaving}>
                    {pwdSaving ? t("loading") : t("confirm")}
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
