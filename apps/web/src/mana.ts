/** CSS custom properties defined in styles.css, one per color of mana. */
const MANA: Record<string, string> = {
  W: "var(--mana-w)",
  U: "var(--mana-u)",
  B: "var(--mana-b)",
  R: "var(--mana-r)",
  G: "var(--mana-g)",
};

/** A bar background with one hard-edged band per color, e.g. "UB" -> half blue, half black. */
export function manaGradient(colors: string | undefined): string {
  const bands = [...(colors ?? "")].map((c) => MANA[c]).filter((c): c is string => Boolean(c));
  if (bands.length === 0) return "var(--mana-c)";
  if (bands.length === 1) return bands[0] as string;
  const step = 100 / bands.length;
  const stops = bands.map((color, i) => `${color} ${i * step}% ${(i + 1) * step}%`);
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}
