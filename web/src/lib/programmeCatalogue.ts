import { formatMoney, formatMoneyRange } from "@/lib/money";

const PAGE_SIZE = 500;

export async function readCataloguePages<T>(
  read: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const rows: T[] = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await read(start, start + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data?.length) return rows;
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

export function catalogueMetadata(i18n: unknown) {
  if (!i18n || typeof i18n !== "object" || !("catalogue" in i18n)) return null;
  const entry = i18n.catalogue;
  if (!entry || typeof entry !== "object" || !("key" in entry) || typeof entry.key !== "string") return null;
  const fields = entry as Record<string, unknown>;

  return {
    key: entry.key,
    breakdown: () => Array.isArray(fields.feeBreakdown)
      ? fields.feeBreakdown.filter((line): line is { label: string; amount: number } =>
        Boolean(line && typeof line.label === "string" && typeof line.amount === "number" && Number.isFinite(line.amount)))
      : [],
    options: () => readProgrammeFeeOptions(fields.feeOptions),
    text: (field: string) => typeof fields[field] === "string" ? fields[field] : "",
    amount: (field: string) => typeof fields[field] === "number" && Number.isFinite(fields[field]) ? fields[field] : null,
    link: (field: string) => typeof fields[field] === "string" && /^https:\/\//i.test(fields[field]) ? fields[field] : "",
  };
}

export function readIntakeCalendar(value: string) {
  try {
    const calendar: unknown = JSON.parse(value);
    if (!calendar || typeof calendar !== "object" ||
        !("title" in calendar) || typeof calendar.title !== "string" ||
        !("year" in calendar) || typeof calendar.year !== "number" ||
        !("text" in calendar) || typeof calendar.text !== "string") return null;
    return { title: calendar.title, year: calendar.year, text: calendar.text };
  } catch {
    return null;
  }
}

const feeLabelKeys: Record<string, string> = {
  total: "programmeFeeTotal",
  estimate: "programmeFeeEstimate",
  tuition: "programmeFeeTuition",
  annual: "programmeFeeAnnual",
  conditional: "programmeFeeConditional",
  partial: "programmeFeePartial",
};

const feeLabelFallback: Record<string, string> = {
  total: "Published programme fees",
  estimate: "Estimated programme tuition",
  tuition: "Programme tuition",
  annual: "Annual tuition",
  conditional: "Estimated fee after applicable offers",
  partial: "Published tuition for listed years",
};

export function programmeFeeLabelKey(kind: string) {
  return feeLabelKeys[kind] || feeLabelKeys.total;
}

export function programmeFeeLabel(kind: string, t?: (key: string) => string) {
  const key = programmeFeeLabelKey(kind);
  return t ? t(key) : feeLabelFallback[kind] || feeLabelFallback.total;
}

export type ProgrammeFeeOption = {
  row: number;
  name: string;
  campus?: string;
  mode?: string;
  year?: number;
  duration?: string;
  document?: string;
  sourceUrl?: string;
  basis?: string;
  conditions?: string;
  estimated?: boolean;
  total?: number;
  tuition?: number;
  annualTuition?: number;
  application?: number;
  registration?: number;
  resource?: number;
  conditionalNet?: number;
};

export function readProgrammeFeeOptions(value: unknown): ProgrammeFeeOption[] {
  if (!Array.isArray(value)) return [];
  return value.filter((option): option is ProgrammeFeeOption =>
    Boolean(option && typeof option === "object" && typeof option.row === "number" && typeof option.name === "string"),
  );
}

type CatalogueMetadata = ReturnType<typeof catalogueMetadata>;

export function feeOptionAmount(option: ProgrammeFeeOption) {
  if (option.total != null) return { amount: option.total, kind: option.estimated ? "estimate" : "total" };
  if (option.tuition != null) return { amount: option.tuition, kind: "tuition" };
  if (option.annualTuition != null) return { amount: option.annualTuition, kind: "annual" };
  if (option.conditionalNet != null) return { amount: option.conditionalNet, kind: "conditional" };
  return null;
}

export function catalogueFeeSummary(
  catalogue: CatalogueMetadata,
  amount: number,
  t?: (key: string) => string,
) {
  const label = (key: string, fallback: string) => (t ? t(key) : fallback);
  const quotes = catalogue?.options() || [];
  if (quotes.length) {
    const prices = quotes.flatMap((quote) => feeOptionAmount(quote) || []);
    const commonKind = prices[0]?.kind;
    const sameBasis = prices.length > 0 && prices.every((price) => price.kind === commonKind);
    const years = new Set(quotes.map((quote) => quote.year));
    const min = sameBasis ? Math.min(...prices.map((price) => price.amount)) : null;
    const max = sameBasis ? Math.max(...prices.map((price) => price.amount)) : null;
    return {
      label: label("publishedFeeOptions", "Published fee options"),
      value: min !== null && min === max ? formatMoney(min) : min !== null ? formatMoneyRange(min, max) : label("seeFeeOptions", "See fee options"),
      year: years.size === 1 ? quotes[0].year : null,
      basis: sameBasis
        ? label("feeByListedOption", "{label} by listed option").replace("{label}", programmeFeeLabel(commonKind || "total", t))
        : label("seeFeeBasisEachOption", "See the fee basis for each option"),
    };
  }

  const kind = catalogue?.text("feeKind") || "total";
  let value: number | null = amount > 0 ? amount : null;
  if (kind === "annual") value = catalogue?.amount("annualTuition") ?? null;
  if (kind === "partial") value = catalogue?.amount("feePartial") ?? null;
  if (kind === "conditional") value = catalogue?.amount("conditionalNet") ?? null;
  return { label: programmeFeeLabel(kind, t), value: formatMoney(value), year: catalogue?.amount("feeYear"), basis: catalogue?.text("feeBasis") || "" };
}
