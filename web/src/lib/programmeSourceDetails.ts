type FeeSourceComparison = {
  driveAmount?: number;
  driveYear?: number;
  driveBasis?: string;
  officialAmount?: number;
  officialYear?: number;
  officialBasis?: string;
  note?: string;
  officialUrl?: string;
};

export type ProgrammeSourceRecord = {
  checkedOn?: string;
  descriptionBasis?: string;
  links: Record<string, string>;
  feeComparisons?: FeeSourceComparison[];
};

export function readProgrammeSourceDetails(i18n: unknown): ProgrammeSourceRecord | null {
  if (!i18n || typeof i18n !== "object" || !("catalogue" in i18n)) return null;
  const catalogue = i18n.catalogue;
  if (!catalogue || typeof catalogue !== "object" || !("sourceDetails" in catalogue)) return null;
  const details = catalogue.sourceDetails;
  if (!details || typeof details !== "object" || !("links" in details) || typeof details.links !== "object" || !details.links) {
    return null;
  }
  return details as ProgrammeSourceRecord;
}
