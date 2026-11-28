/** Display currency as RMX,XXX.XX (always 2 decimals, comma thousands). Zero is shown as RM0.00. */
export function formatMoney(value: number | string | null | undefined): string {
  if (value == null || value === "") return "—";
  const raw =
    typeof value === "number"
      ? value
      : Number(String(value).replace(/[^0-9.-]/g, ""));
  if (!Number.isFinite(raw)) return String(value);
  return `RM${raw.toLocaleString("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatMoneyRange(
  min: number | string | null | undefined,
  max: number | string | null | undefined,
): string {
  const parse = (v: number | string | null | undefined) => {
    if (v == null || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/[^0-9.-]/g, ""));
    return Number.isFinite(n) && n !== 0 ? n : null;
  };
  const minN = parse(min);
  const maxN = parse(max);
  if (minN == null && maxN == null) return "—";
  if (minN == null) return formatMoney(maxN);
  if (maxN == null) return formatMoney(minN);
  return `${formatMoney(minN)} - ${formatMoney(maxN)}`;
}
