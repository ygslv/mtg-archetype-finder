import type { FormatMeta } from "@scout/core";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const day = (iso: string) => dateFormat.format(new Date(`${iso}T00:00:00Z`));

export function Footer({ meta, formatLabel }: { meta: FormatMeta; formatLabel: string }) {
  return (
    <footer className="footer">
      <p>
        {formatLabel} meta from {day(meta.window.from)} to {day(meta.window.to)}, built from{" "}
        {meta.totalDecks.toLocaleString("en-GB")} MTGO decklists.
      </p>
      <p>
        Decklists from <a href="https://github.com/Jiliac/MTGODecklistCache">MTGODecklistCache</a>,
        archetypes from <a href="https://github.com/Badaro/MTGOFormatData">MTGOFormatData</a>, card
        data from <a href="https://scryfall.com">Scryfall</a>. Not affiliated with Wizards of the
        Coast.
      </p>
    </footer>
  );
}
