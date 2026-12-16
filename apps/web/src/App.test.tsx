import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { App } from "./App";
import { FakeWebSocket } from "./fake-websocket";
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

  describe("with the agent", () => {
    const at = "2026-12-16T20:00:00.000Z";
    const hello = { type: "hello", agent: "scout-agent", version: "0.1.0", sources: ["arena"] };
    const started = (gameId: string, source = "arena") => ({
      type: "match_started",
      source,
      gameId,
      at,
    });
    const seen = (gameId: string, cardName: string) => ({
      type: "card_seen",
      source: "arena",
      gameId,
      cardName,
      at,
    });
    const send = (message: unknown) => act(() => FakeWebSocket.last.receive(message));

    it("connects to the local agent and adds the cards it reports", async () => {
      render(<App />);
      await findCardInput();
      expect(FakeWebSocket.last.url).toBe("ws://127.0.0.1:47800");
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      send(hello);
      expect(screen.getByRole("status")).toHaveTextContent("Live: watching Arena.");
      expect(screen.getByText(/fine for casual play, leagues and Challenges/)).toHaveTextContent(
        "Don’t use it in official Arena events or MTGO Showcase Challenges, Qualifiers and the MOCS.",
      );

      send(started("m1"));
      expect(screen.getByRole("status")).toHaveTextContent("Live: Arena match.");
      send(seen("m1", "Counterspell"));
      send(seen("m1", "Spellstutter Sprite"));
      expect(ranking().getAllByRole("listitem")[0]).toHaveTextContent("Dimir Faeries");
      expect(
        screen.getByRole("button", { name: "Remove Spellstutter Sprite" }),
      ).toBeInTheDocument();
    });

    it("starts a new game for a new match, which Undo brings back", async () => {
      const user = userEvent.setup();
      render(<App />);
      const input = await findCardInput();
      await user.type(input, "bolt{Enter}");

      send(hello);
      send(started("m1"));
      expect(
        screen.queryByRole("button", { name: "Remove Lightning Bolt" }),
      ).not.toBeInTheDocument();
      send(seen("m1", "Counterspell"));

      // A reconnect replays the same match: nothing is lost.
      send(started("m1"));
      expect(screen.getByRole("button", { name: "Remove Counterspell" })).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Undo" }));
      await user.click(screen.getByRole("button", { name: "Undo" }));
      expect(screen.getByRole("button", { name: "Remove Lightning Bolt" })).toBeInTheDocument();
    });

    it("says which game the live match comes from", async () => {
      render(<App />);
      await findCardInput();
      send({ ...hello, sources: ["arena", "mtgo"] });
      expect(screen.getByRole("status")).toHaveTextContent("Live: watching Arena and MTGO.");

      send(started("g1", "mtgo"));
      send({ ...seen("g1", "Counterspell"), source: "mtgo" });
      expect(screen.getByRole("status")).toHaveTextContent("Live: MTGO match.");
      expect(screen.getByRole("button", { name: "Remove Counterspell" })).toBeInTheDocument();

      // The end of another match changes nothing; the end of this one goes back to waiting.
      send({ ...started("other"), type: "match_ended" });
      expect(screen.getByRole("status")).toHaveTextContent("Live: MTGO match.");
      send({ ...started("g1", "mtgo"), type: "match_ended" });
      expect(screen.getByRole("status")).toHaveTextContent("Live: watching Arena and MTGO.");
      expect(screen.getByRole("button", { name: "Remove Counterspell" })).toBeInTheDocument();
    });

    it("forgets a match that ended while the agent was away", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        render(<App />);
        await findCardInput();
        send(hello);
        send(started("m1"));
        act(() => FakeWebSocket.last.drop());
        act(() => {
          vi.advanceTimersByTime(5000);
        });
        send(hello); // the agent greets with no match in progress
        expect(screen.getByRole("status")).toHaveTextContent("Live: watching Arena.");
      } finally {
        vi.useRealTimers();
      }
    });

    it("ignores anything that is not an agent message", async () => {
      render(<App />);
      await findCardInput();
      send({ type: "card_seen", cardName: "Counterspell" });
      act(() => FakeWebSocket.last.onmessage?.(new MessageEvent("message", { data: "{oops" })));
      expect(screen.queryByRole("button", { name: /^Remove/ })).not.toBeInTheDocument();
    });

    it("shows when the agent goes away and tries again later", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        render(<App />);
        await findCardInput();
        send(hello);
        act(() => FakeWebSocket.last.drop());
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
        expect(FakeWebSocket.instances).toHaveLength(1);
        act(() => {
          vi.advanceTimersByTime(5000);
        });
        expect(FakeWebSocket.instances).toHaveLength(2);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
