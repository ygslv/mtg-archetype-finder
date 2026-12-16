export type FormatId = "pauper";

export type FormatConfig = {
  id: FormatId;
  /** Prefix of tournament files in MTGODecklistCache, e.g. `pauper-challenge-32-...json`. */
  filePrefix: string;
  /** Folder name under `Formats/` in MTGOFormatData. */
  formatDataName: string;
};

export const FORMATS: Readonly<Record<FormatId, FormatConfig>> = {
  pauper: { id: "pauper", filePrefix: "pauper-", formatDataName: "Pauper" },
};

export function getFormat(id: string): FormatConfig {
  const format = (FORMATS as Readonly<Record<string, FormatConfig>>)[id.toLowerCase()];
  if (!format) {
    throw new Error(`Unknown format "${id}". Supported: ${Object.keys(FORMATS).join(", ")}`);
  }
  return format;
}
