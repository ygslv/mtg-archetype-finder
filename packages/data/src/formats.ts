export type FormatId = "pauper" | "standard";

export type FormatConfig = {
  id: FormatId;
  /** Prefix of tournament files in MTGODecklistCache, e.g. `pauper-challenge-32-...json`. */
  filePrefix: string;
  /** Folder name under `Formats/` in MTGOFormatData. */
  formatDataName: string;
  /**
   * The eval fails when random-mode top-3 accuracy with k cards seen drops below these values.
   * Set a little below the measured numbers (docs/eval/<format>.md), so a real regression fails.
   */
  minTop3: Readonly<Record<number, number>>;
};

export const FORMATS: Readonly<Record<FormatId, FormatConfig>> = {
  pauper: {
    id: "pauper",
    filePrefix: "pauper-",
    formatDataName: "Pauper",
    minTop3: { 2: 0.93, 4: 0.95, 8: 0.96 },
  },
  standard: {
    id: "standard",
    filePrefix: "standard-",
    formatDataName: "Standard",
    minTop3: { 2: 0.94, 4: 0.95, 8: 0.95 },
  },
};

export function getFormat(id: string): FormatConfig {
  const format = (FORMATS as Readonly<Record<string, FormatConfig>>)[id.toLowerCase()];
  if (!format) {
    throw new Error(`Unknown format "${id}". Supported: ${Object.keys(FORMATS).join(", ")}`);
  }
  return format;
}
