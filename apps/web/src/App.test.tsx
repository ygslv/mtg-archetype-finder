import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { TEST_META } from "./test-meta";

function mockMeta(response: Response | (() => Response)) {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(typeof response === "function" ? response() : response)),
  );
}

const findCardInput = () =>
  screen.findByRole("combobox", { name: "Add a card your opponent played" });

const ranking = () => within(screen.getByRole("region", { name: "Likely archetypes" }));

describe("App", () => {
  beforeEach(() => mockMeta(() => new Response(JSON.stringify(TEST_META))));
  afterEach(() => vi.unstubAllGlobals());

  it("shows the meta shares before any card is added", async () => {
    render(<App />);
    expect(await screen.findByText("Most played this month")).toBeInTheDocument();
    expect(ranking().getByText("Red Madness")).toBeInTheDocument();
    expect(screen.getByText("Add the first card your opponent plays.")).toBeInTheDocument();
  });

  it("guesses as cards are added, explains, and offers cards to expect", async () => {
    const user = userEvent.setup();
    render(<App />);
    const input = await findCardInput();

    await user.type(input, "count");
    expect(screen.getByRole("option", { name: "Counterspell" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await user.keyboard("{Enter}");

    expect(input).toHaveValue("");
    expect(ranking().getAllByRole("listitem")[0]).toHaveTextContent("Dimir Faeries");
    expect(screen.getByText(/^Why Dimir Faeries/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Counterspell" })).toBeInTheDocument();

    // Tapping an expected card marks it as seen.
    await user.click(screen.getByRole("button", { name: "Mark Spellstutter Sprite as seen" }));
    expect(screen.getByRole("button", { name: "Remove Spellstutter Sprite" })).toBeInTheDocument();
  });

  it("supports arrow keys and cards that are not in the meta", async () => {
    const user = userEvent.setup();
    render(<App />);
    const input = await findCardInput();

    await user.type(input, "fi{ArrowDown}{Enter}");
    expect(screen.getByRole("button", { name: "Remove Fireblast" })).toBeInTheDocument();

    await user.type(input, "Black Lotus");
    expect(
      screen.getByRole("option", { name: /Add “Black Lotus” \(not in the meta\)/ }),
    ).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(screen.getByText(/Not in the Pauper meta, so ignored: Black Lotus/)).toBeInTheDocument();
  });

  it("undoes, starts a new game, and keeps the game after a reload", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    const input = await findCardInput();
    await user.type(input, "bolt{Enter}");
    await user.type(input, "elves{Enter}");

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.queryByRole("button", { name: "Remove Llanowar Elves" })).not.toBeInTheDocument();

    unmount();
    render(<App />);
    expect(
      await screen.findByRole("button", { name: "Remove Lightning Bolt" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "New game" }));
    expect(screen.queryByRole("button", { name: "Remove Lightning Bolt" })).not.toBeInTheDocument();
    expect(screen.getByText("Most played this month")).toBeInTheDocument();
  });

  it("explains when the meta cannot be loaded", async () => {
    mockMeta(new Response("nope", { status: 404 }));
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load the Pauper meta (HTTP 404). Check your connection and reload.",
    );
  });
});
