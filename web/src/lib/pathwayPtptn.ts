export const PTPTN_RULES_URL = "https://www.ptptn.gov.my/pinjaman-pendidikan/";
export const MY_PTPTN_URL = "https://myptptn.ptptn.gov.my/";
export const MQA_ENTRY_URL = "https://www.mqa.gov.my/new/entryqualifications.cfm";

// Published annual amounts checked on 28 November 2026. PTPTN rounds the tiers and sets
// RM30,000 for private medicine at the 50% tier.
const FULL_TIME_RATES = {
  publicDiploma: [4750, 3560, 2380],
  publicScience: [6650, 4990, 3330],
  publicArts: [6180, 4630, 3090],
  publicMaster: [9500, 7130, 4750],
  publicPhd: [24700, 18530, 12350],
  publicProfessional: [5700, 4280, 2850],
  privateFoundation: [6800, 5100, 3400],
  privateDiploma: [6800, 5100, 3400],
  privateHealthDiploma: [12750, 9560, 6380],
  privateScience: [14030, 10520, 7010],
  privateArts: [13600, 10200, 6800],
  privateHealth: [17000, 12750, 8500],
  privateMedicine: [50000, 37500, 30000],
} as const;

type FullTimeRate = keyof typeof FULL_TIME_RATES;
type Institution = "private" | "university" | "polytechnic" | "communityCollege" | "unknown";
export type PtptnMode = "fullTime" | "partTime" | "distance";
export type PtptnCourse = {
  level: number;
  title: string;
  institution: Institution;
  institutionName: string;
  domestic: boolean | null;
  months: number;
};

// Imported catalogue keys for IPTS institutions identified in MQA's private institution directories.
// https://www2.mqa.gov.my/mqr/english/eakrbyipts.cfm
// https://www2.mqa.gov.my/mqr/english/eakrbyiptskolej.cfm
// Grouped brands with an unidentified campus or awarding institution still require confirmation.
const PRIVATE_CATALOGUE_INSTITUTIONS = new Set([
  "aimst-uni", "atc", "bac-iact-reliance", "claz-room-college", "curtin-malaysia", "equator",
  "hcuc", "imu", "inti", "le-cordon-bleu-malaysia", "manipal-uc", "mckl-pykett-campus",
  "mdis-malaysia", "mmu", "monash-malaysia", "mttc-college-tvet",
  "newcastle-university-medicine-malaysia", "nilai-university", "nottingham-malaysia",
  "peninsula-college", "raffles", "rosewood-international-college", "segi",
  "sunway-college-ipoh", "sunway-college-johor-bahru", "sunway-kl", "swinburne-sarawak",
  "the-one-academy", "the-one-academy-penang", "ucsi-college", "university-of-reading-malaysia",
  "university-of-southampton-malaysia", "xiamen-malaysia",
]);

// The catalog holds university_type IDs, including legacy and current categories.
export function ptptnInstitution(type: number, catalogueKey?: string): Institution {
  if ([1, 11, 15, 16, 17, 18].includes(type)) return "private";
  if ([2, 10, 14].includes(type)) return "university";
  if ([9, 13].includes(type)) return "polytechnic";
  if ([8, 12].includes(type)) return "communityCollege";
  if (type === 0 && catalogueKey && PRIVATE_CATALOGUE_INSTITUTIONS.has(catalogueKey)) return "private";
  return "unknown";
}

export function ptptnStudyMode(title: string, durationLabel = ""): PtptnMode {
  for (const label of [title, durationLabel]) {
    if (/\b(?:full[- ]time|sepenuh masa)\b/i.test(label)) return "fullTime";
    if (/\b(?:part[- ]time|separuh masa)\b/i.test(label)) return "partTime";
    if (/\b(?:pjj|epjj|odl|distance learning|pengajian jarak jauh)\b/i.test(label)) return "distance";
  }
  return "fullTime";
}

function institutionKey(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const UNITAR = ["unitar", "unitar international university", "universiti antarabangsa unitar"];
const UNIRAZAK = ["unirazak", "universiti tun abdul razak", "university tun abdul razak"];
const PRIVATE_PART_TIME = [
  ...UNITAR, ...UNIRAZAK,
  "universiti terbuka malaysia", "open university malaysia", "oum",
  "universiti terbuka wawasan", "wawasan open university", "wou",
  "asia e universiti", "asia e university", "aeu",
];

function institutionListed(name: string, names: string[]) {
  return names.includes(institutionKey(name)) || names.includes(institutionKey(name.replace(/(?:\s*\([^()]+\))+\s*$/, "")));
}

type RateOptions =
  | { status: "fullTime"; rates: FullTimeRate[]; suggested?: FullTimeRate }
  | { status: "ceiling"; amount: number }
  | { status: "awaitingRate" | "unsupportedCourse" | "unknownInstitution" | "overseas" };

export function ptptnRateOptions(course: PtptnCourse, mode: PtptnMode): RateOptions {
  if (course.domestic === false) return { status: "overseas" };
  if (course.domestic == null || course.institution === "unknown") return { status: "unknownInstitution" };
  const { institution, institutionName, level } = course;
  const isPrivate = institution === "private";
  const isUniversity = institution === "university";
  const isPolytechnic = institution === "polytechnic";
  const title = course.title.toLowerCase();

  // The catalog does not have a separate Advanced Diploma level. PTPTN lists it without a separate rate.
  if ([3, 10].includes(level) && /\b(?:advanced diploma|diploma lanjutan)\b/.test(title)) {
    return { status: isUniversity || isPolytechnic ? "awaitingRate" : "unsupportedCourse" };
  }

  if (mode === "distance") {
    // PTPTN lists PJJ and describes it alongside part-time study in its FAQ, without a distinct PJJ amount.
    const listed = (isUniversity && [3, 4, 5, 6, 13].includes(level)) ||
      (isPolytechnic && level === 3) ||
      (isPrivate && [3, 4].includes(level) && institutionListed(institutionName, PRIVATE_PART_TIME));
    return { status: listed ? "awaitingRate" : "unsupportedCourse" };
  }

  if (mode === "partTime") {
    if (isPrivate && institutionListed(institutionName, PRIVATE_PART_TIME)) {
      if (level === 3) return { status: "ceiling", amount: 5050 };
      if (level === 4) return { status: "ceiling", amount: 5470 };
    }
    if ((isUniversity || isPolytechnic) && level === 3) return { status: "ceiling", amount: 4750 };
    if (isUniversity) {
      const ceilings: Record<number, number> = { 4: 6180, 5: 9500, 6: 24700, 13: 5700 };
      if (ceilings[level]) return { status: "ceiling", amount: ceilings[level] };
    }
    return { status: "unsupportedCourse" };
  }

  if (isPrivate) {
    // Guest max uses the published private foundation band for IPTS foundation courses.
    if (level === 1) {
      return { status: "fullTime", rates: ["privateFoundation"] };
    }
    if (level === 3) {
      const health = /\b(?:pharmacy|farmasi|dentistry|pergigian|dental|health sciences?|sains kesihatan|nursing|kejururawatan|physiotherapy|fisioterapi|medical laboratory|medical imaging)\b/.test(title);
      return { status: "fullTime", rates: ["privateDiploma", "privateHealthDiploma"], suggested: health ? "privateHealthDiploma" : "privateDiploma" };
    }
    if (level === 4) {
      let suggested: FullTimeRate | undefined;
      if (/\b(?:mbbs|medicine and surgery|doctor of medicine|dentistry|dental surgery|veterinary medicine|perubatan veterinar|pergigian)\b/.test(title)) suggested = "privateMedicine";
      else if (/\b(?:pharmacy|farmasi|health sciences?|sains kesihatan|nursing|kejururawatan|physiotherapy|fisioterapi|medical laboratory|medical imaging)\b/.test(title)) suggested = "privateHealth";
      else if (/\b(?:bachelor of arts|sarjana muda sastera|ba\b|accounting|accountancy|business|finance|law)\b/.test(title)) suggested = "privateArts";
      else if (/\b(?:bachelor of science|sarjana muda sains|bsc|engineering|kejuruteraan|computer science|information technology)\b/.test(title)) suggested = "privateScience";
      return { status: "fullTime", rates: ["privateArts", "privateScience", "privateHealth", "privateMedicine"], suggested };
    }
  } else {
    if (level === 3 || (level === 1 && /\bintegrasi\b/.test(title))) {
      return { status: "fullTime", rates: ["publicDiploma"] };
    }
    if ((isUniversity || isPolytechnic) && level === 4) {
      let suggested: FullTimeRate | undefined;
      if (/\b(?:bachelor of arts|sarjana muda sastera|ba|accounting|accountancy|business|finance|law)\b/.test(title)) suggested = "publicArts";
      if (/\b(?:bachelor of science|sarjana muda sains|bsc|engineering|kejuruteraan|computer science|information technology)\b/.test(title)) suggested = "publicScience";
      return { status: "fullTime", rates: ["publicArts", "publicScience"], suggested };
    }
    if (isUniversity && level === 5) return { status: "fullTime", rates: ["publicMaster"] };
    if (isUniversity && level === 6) return { status: "fullTime", rates: ["publicPhd"] };
    if (isUniversity && level === 13) return { status: "fullTime", rates: ["publicProfessional"] };
  }
  return { status: "unsupportedCourse" };
}

export function ptptnCourseFeePreview(course: PtptnCourse, mode: PtptnMode) {
  const options = ptptnRateOptions(course, mode);
  if (options.status !== "fullTime") return options;

  // Before Pathway360, course details show the highest published annual ceiling for the matched band.
  const rate = options.suggested ?? (options.rates.length === 1 ? options.rates[0] : undefined);
  if (rate) return { status: "fullTime", annual: FULL_TIME_RATES[rate] } as const;

  // Unmatched bachelor titles: use the highest general (non-medicine) band as the guest maximum.
  const general = options.rates.filter((item) => item !== "privateMedicine" && item !== "publicPhd");
  const pool = general.length > 0 ? general : options.rates;
  const maximum = Math.max(...pool.map((item) => FULL_TIME_RATES[item][0]));
  return { status: "fullTime", annual: [maximum, maximum, maximum] as const };
}

export function ptptnFeeBalance(listedFees: number | undefined, months: number, minimumAnnual: number, maximumAnnual = minimumAnnual) {
  if (listedFees == null || !Number.isFinite(listedFees) || listedFees <= 0 || !Number.isFinite(months) || months <= 0) return;
  return {
    minimum: Math.max(0, listedFees - maximumAnnual * months / 12),
    maximum: Math.max(0, listedFees - minimumAnnual * months / 12),
  };
}

export type PtptnQuizProfile = {
  age?: number;
  levelId?: number;
  resultType?: number;
  grades?: string[];
  /** subject_grades.sg_id values from Pathway360 / member results */
  gradeIds?: number[];
  cgpa?: number;
};

export type PtptnStudentProfile = PtptnQuizProfile & {
  malaysian?: boolean;
  incomeAtMost8000?: boolean;
};

export function ptptnIncomeBand(income: number | undefined) {
  if (income === 1 || income === 2) return true;
  return income === 3 ? false : undefined;
}

/** Map Pathway360 preferred pathway ids to PTPTN course levels used for entry checks. */
export function ptptnCourseLevelFromPathway(studyLevel?: number) {
  if (studyLevel === 1) return 1;
  if (studyLevel === 3) return 3;
  if (studyLevel === 4) return 4;
  return null;
}

export type PtptnPathwayLoanBand = {
  id: string;
  sector: "private" | "public";
  labelKey: string;
  annual: readonly [number, number, number];
};

/** Published annual bands for the preferred pathway and university type preference. */
export function ptptnPathwayLoanBands(
  studyLevel?: number,
  uniType?: number,
): PtptnPathwayLoanBand[] {
  const wantPrivate = uniType == null || uniType === 1 || uniType === 3;
  const wantPublic = uniType == null || uniType === 2 || uniType === 3;
  const bands: PtptnPathwayLoanBand[] = [];

  if (studyLevel === 1) {
    if (wantPrivate) {
      bands.push({
        id: "private-foundation",
        sector: "private",
        labelKey: "pathwayPtptnLoanPrivateFoundation",
        annual: FULL_TIME_RATES.privateFoundation,
      });
    }
  } else if (studyLevel === 3) {
    if (wantPrivate) {
      bands.push({
        id: "private-diploma",
        sector: "private",
        labelKey: "pathwayPtptnLoanPrivateDiploma",
        annual: FULL_TIME_RATES.privateDiploma,
      });
    }
    if (wantPublic) {
      bands.push({
        id: "public-diploma",
        sector: "public",
        labelKey: "pathwayPtptnLoanPublicDiploma",
        annual: FULL_TIME_RATES.publicDiploma,
      });
    }
  } else if (studyLevel === 4) {
    if (wantPrivate) {
      bands.push({
        id: "private-degree-arts",
        sector: "private",
        labelKey: "pathwayPtptnLoanPrivateDegreeArts",
        annual: FULL_TIME_RATES.privateArts,
      });
      bands.push({
        id: "private-degree-science",
        sector: "private",
        labelKey: "pathwayPtptnLoanPrivateDegreeScience",
        annual: FULL_TIME_RATES.privateScience,
      });
    }
    if (wantPublic) {
      bands.push({
        id: "public-degree-arts",
        sector: "public",
        labelKey: "pathwayPtptnLoanPublicDegreeArts",
        annual: FULL_TIME_RATES.publicArts,
      });
      bands.push({
        id: "public-degree-science",
        sector: "public",
        labelKey: "pathwayPtptnLoanPublicDegreeScience",
        annual: FULL_TIME_RATES.publicScience,
      });
    }
  } else if (studyLevel === 5 && wantPublic) {
    bands.push({
      id: "public-master",
      sector: "public",
      labelKey: "pathwayPtptnLoanPublicMaster",
      annual: FULL_TIME_RATES.publicMaster,
    });
  } else if (studyLevel === 6 && wantPublic) {
    bands.push({
      id: "public-phd",
      sector: "public",
      labelKey: "pathwayPtptnLoanPublicPhd",
      annual: FULL_TIME_RATES.publicPhd,
    });
  }

  return bands;
}

/**
 * Income-band tier index into published [100%, 75%, 50%] annual amounts.
 * Pathway360 does not ask about STR, so the three household income options map 1:1:
 * below RM5,000 → maximum, RM5,000 to RM8,000 → 75%, above RM8,000 → 50%.
 */
export function ptptnIncomeTier(income?: number) {
  if (income === 1) return 0;
  if (income === 2) return 1;
  if (income === 3) return 2;
  return null;
}

export function ptptnEntryCheck(courseLevel: number, profile: PtptnQuizProfile | undefined) {
  const level = profile?.levelId;
  const grades = profile?.grades ?? [];
  let required: number;
  let qualifies: (grade: string) => boolean;
  if (courseLevel === 1 && level === 4) {
    required = 3;
    qualifies = (grade) => /^(?:A[1-3]|B[4-6])$/.test(grade);
  } else if ([1, 3].includes(courseLevel) && (level === 1 || level === 2)) {
    required = courseLevel === 1 ? 5 : 3;
    qualifies = (grade) => /^[ABC][+*\-]?$/.test(grade) || (level === 2 && /^[4-9]$/.test(grade));
  } else if ([3, 4].includes(courseLevel) && level === 3) {
    required = courseLevel === 3 ? 1 : 2;
    qualifies = (grade) => /^(?:[AB][+-]?|C\+?)$/.test(grade) || (/^[0-4](?:\.\d{1,2})?(?: & ABOVE)?$/.test(grade) && Number.parseFloat(grade) >= 2 && Number.parseFloat(grade) <= 4);
  } else if (courseLevel === 4 && level === 7) {
    required = 2;
    qualifies = (grade) => /^(?:A\*?|B|C|D)$/.test(grade);
  } else if (courseLevel === 4 && (level === 5 || level === 6) && profile?.cgpa != null) {
    return { met: profile.cgpa >= 2, provisional: profile.resultType !== 1, cgpa: profile.cgpa };
  } else {
    return null;
  }
  if (grades.length === 0) return null;
  const count = grades.filter((grade) => qualifies(grade.trim().toUpperCase())).length;
  return { met: count >= required, provisional: profile?.resultType !== 1, count, required };
}

export function estimatePtptn(input: {
  course: PtptnCourse;
  mode: PtptnMode;
  verifiedRate: string;
  malaysian?: boolean;
  age?: number;
  grossIncome?: number;
  guardianGrossIncome?: number | null;
  incomeAtMost8000?: boolean;
  dependants?: number;
  str?: boolean;
  hasAph?: boolean;
  hasSspn?: boolean;
  hasOffer?: boolean;
  registered?: boolean;
  hasSemesterRemaining?: boolean;
  priorLoan: "none" | "higher" | "sameOrLowerSettled" | "sameOrLowerOutstanding" | "unknown";
  localStudy: boolean;
}) {
  const options = ptptnRateOptions(input.course, input.mode);
  const grossForCap = input.guardianGrossIncome === undefined ? input.grossIncome : input.guardianGrossIncome;
  const adjusted = grossForCap == null || input.dependants == null
    ? undefined
    : Math.max(0, grossForCap - input.dependants * 250);
  const incomeEligible = (grossForCap != null && grossForCap <= 50000) ||
    (adjusted != null && adjusted <= 50000) ||
    (grossForCap === undefined && input.incomeAtMost8000 === true);
  const blockers = [
    input.malaysian === false && "citizenship",
    input.age != null && input.age > 45 && "age",
    adjusted != null && adjusted > 50000 && "income",
    input.hasAph === true && "aph",
    input.registered === false && "registration",
    input.hasSemesterRemaining === false && "remaining",
    input.priorLoan === "sameOrLowerOutstanding" && "priorLoan",
    (!input.localStudy || options.status === "overseas") && "overseas",
    options.status === "unsupportedCourse" && "course",
  ].filter((reason): reason is string => Boolean(reason));
  const incomeAtMost8000 = input.grossIncome == null ? input.incomeAtMost8000 : input.grossIncome <= 8000;
  const tier = input.str === true ? 0 : input.str === false && incomeAtMost8000 != null
    ? (incomeAtMost8000 ? 1 : 2) : undefined;
  const selected = options.status === "fullTime" && options.rates.find((rate) => rate === input.verifiedRate);
  const rate = options.status === "fullTime" ? selected || options.suggested || (options.rates.length === 1 ? options.rates[0] : undefined) : undefined;
  const rates = rate ? FULL_TIME_RATES[rate] : undefined;
  const annual = options.status === "ceiling" ? options.amount : tier != null ? rates?.[tier] : undefined;
  const possibleAnnual = rates && tier == null
    ? [rates[incomeAtMost8000 === true ? 1 : 2], rates[input.str === false ? 1 : 0]] as const
    : undefined;
  const pending = [
    input.malaysian == null && "citizenship",
    input.age == null && "age",
    !incomeEligible && "income",
    input.hasAph == null && "aph",
    input.hasSspn !== true && "sspn",
    input.hasOffer !== true && "offer",
    input.registered == null && "registration",
    input.hasSemesterRemaining == null && "remaining",
    ["sameOrLowerSettled", "unknown"].includes(input.priorLoan) && "priorLoan",
    options.status === "fullTime" && tier == null && "tier",
    options.status === "fullTime" && options.rates.length > 1 && !selected && "rate",
    ["awaitingRate", "unknownInstitution"].includes(options.status) && "course",
  ].filter((reason): reason is string => Boolean(reason));
  return {
    options, adjusted, blockers, pending, tier,
    annual: blockers.length ? undefined : annual,
    possibleAnnual: blockers.length ? undefined : possibleAnnual,
  };
}

export function ptptnSemesterStatus(status: string, gpa?: number) {
  if (status === "deferred" || status === "suspended") return "held";
  if (status === "inactive") return "stopped";
  if (status === "first") return "agreement";
  if (status !== "continuing" || gpa == null || gpa < 0 || gpa > 4) return "unknown";
  return gpa >= 2 ? "gradeMet" : "held";
}
