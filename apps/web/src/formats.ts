import pauperMetaUrl from "../../../meta/pauper.json?url";
import standardMetaUrl from "../../../meta/standard.json?url";

export type WebFormat = {
  id: string;
  label: string;
  /** URL of meta/<format>.json, fetched at runtime (and precached for offline use). */
  metaUrl: string;
};

/** Formats with a built meta. Adding a format = one entry here. */
export const FORMATS: readonly WebFormat[] = [
  { id: "pauper", label: "Pauper", metaUrl: pauperMetaUrl },
  { id: "standard", label: "Standard", metaUrl: standardMetaUrl },
];

export const DEFAULT_FORMAT = "pauper";

export function findFormat(id: string): WebFormat {
  return FORMATS.find((f) => f.id === id) ?? (FORMATS[0] as WebFormat);
}
