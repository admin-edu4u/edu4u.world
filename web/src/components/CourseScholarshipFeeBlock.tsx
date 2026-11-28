"use client";

import { useEffect, useMemo, useState } from "react";
import { CatalogueProgrammeFees, CourseFeeBreakdown } from "@/components/CatalogueProgrammeFees";
import { useMemberAuth } from "@/components/MemberAuthProvider";
import { pathwayScholarshipAwardContext } from "@/lib/clientScholarshipAward";
import { catalogueMetadata } from "@/lib/programmeCatalogue";
import {
  resolveScholarshipAward,
  type ScholarshipAwardProfile,
  type ScholarshipDiscountTier,
} from "@/lib/scholarshipAward";

type FeeLine = { label: string; amount: number };

export function CourseScholarshipFeeBlock({
  catalogue,
  amount,
  totalFees,
  feeLines,
  discounts,
  hasAdditionalMmuCharges,
  children,
  t,
}: {
  catalogue: ReturnType<typeof catalogueMetadata>;
  amount: number;
  totalFees: number;
  feeLines: FeeLine[];
  discounts: ScholarshipDiscountTier[];
  hasAdditionalMmuCharges: boolean;
  children?: React.ReactNode;
  t: (key: string) => string;
}) {
  const { member } = useMemberAuth();
  const pathway = useMemo(() => pathwayScholarshipAwardContext(), []);
  const [memberProfile, setMemberProfile] = useState<ScholarshipAwardProfile | null>(null);

  useEffect(() => {
    if (!member?.userId) {
      setMemberProfile(null);
      return;
    }
    const request = new AbortController();
    void (async () => {
      try {
        const res = await fetch("/api/member/ptptn-profile", { signal: request.signal });
        const data = (await res.json()) as {
          status?: boolean;
          profile?: { levelId?: number; gradeIds?: number[]; cgpa?: number };
        };
        if (!request.signal.aborted && data.status && data.profile) {
          setMemberProfile({
            levelId: data.profile.levelId,
            gradeIds: data.profile.gradeIds,
            cgpa: data.profile.cgpa,
          });
        }
      } catch {
        if (!request.signal.aborted) setMemberProfile(null);
      }
    })();
    return () => request.abort();
  }, [member?.userId]);

  const personalized = Boolean(member?.userId || pathway.awardMode === "eligible");
  const profile = memberProfile || pathway.profile;
  const tuition = catalogue?.amount("tuition") ?? amount;
  const award = resolveScholarshipAward(tuition, discounts, {
    mode: personalized ? "eligible" : "max",
    profile,
    conditionalNet: catalogue?.amount("conditionalNet"),
    grossTotal: totalFees,
  });
  const discountLabel = award.eligible
    ? t("courseScholarshipDiscount")
    : t("courseScholarshipUpTo");

  if (catalogue) {
    return (
      <CatalogueProgrammeFees
        catalogue={catalogue}
        amount={amount}
        total={totalFees}
        fees={feeLines}
        discount={award.scholarshipDiscount}
        discountLabel={discountLabel}
        hasAdditionalMmuCharges={hasAdditionalMmuCharges}
        t={t}
      >
        {children}
      </CatalogueProgrammeFees>
    );
  }

  return (
    <>
      {amount > 0 ? (
        <CourseFeeBreakdown
          lines={[{ label: t("tuitionFees"), amount }, ...feeLines]}
          total={totalFees}
          discount={award.scholarshipDiscount}
          discountLabel={discountLabel}
          t={t}
        />
      ) : (
        <p>{t("contactForFees")}</p>
      )}
      {children}
    </>
  );
}
