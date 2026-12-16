import { describe, expect, it, vi } from "vitest";
import { canonicalName, createCardNames, scryfallLookup } from "../src/arena/cards.js";

describe("canonicalName", () => {
  it("uses the front face, except for split cards", () => {
    expect(
      canonicalName({
        name: "Bramble Familiar // Fetch Quest",
        layout: "adventure",
        card_faces: [{ name: "Bramble Familiar" }, { name: "Fetch Quest" }],
      }),
    ).toBe("Bramble Familiar");
    expect(
      canonicalName({
        name: "Fire // Ice",
        layout: "split",
        card_faces: [{ name: "Fire" }, { name: "Ice" }],
      }),
    ).toBe("Fire // Ice");
    expect(canonicalName({ name: "Llanowar Elves", layout: "normal" })).toBe("Llanowar Elves");
    expect(canonicalName({ name: "Goblin", layout: "token" })).toBeUndefined();
  });
});

describe("createCardNames", () => {
  it("uses the map first and looks up each unknown id once", async () => {
    const lookup = vi.fn((grpId: number) => Promise.resolve(grpId === 2 ? "New Card" : undefined));
    const names = createCardNames({ "1": "Llanowar Elves" }, lookup);
    expect(await names.name(1)).toBe("Llanowar Elves");
    expect(await names.name(2)).toBe("New Card");
    expect(await names.name(2)).toBe("New Card");
    expect(await names.name(3)).toBeUndefined();
    expect(await names.name(3)).toBeUndefined();
    expect(lookup.mock.calls.map(([id]) => id)).toEqual([2, 3]);
  });

  it("treats a failed lookup as unknown", async () => {
    const names = createCardNames({}, () => Promise.reject(new Error("offline")));
    expect(await names.name(9)).toBeUndefined();
  });
});

describe("scryfallLookup", () => {
  function fakeFetch(response: Response) {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const fetchImpl: typeof fetch = (url, init) => {
      calls.push({ url: url instanceof Request ? url.url : url.toString(), init });
      return Promise.resolve(response);
    };
    return { fetchImpl, calls };
  }

  it("asks /cards/arena/:id with a User-Agent and names the card", async () => {
    const body = {
      name: "A // B",
      layout: "transform",
      card_faces: [{ name: "A" }, { name: "B" }],
    };
    const { fetchImpl, calls } = fakeFetch(new Response(JSON.stringify(body)));
    expect(await scryfallLookup(fetchImpl)(98000)).toBe("A");
    expect(calls[0]?.url).toBe("https://api.scryfall.com/cards/arena/98000");
    expect(calls[0]?.init?.headers).toMatchObject({ "User-Agent": "MTGArchetypeScout/0.1" });
  });

  it("returns undefined for an id Scryfall does not know", async () => {
    const { fetchImpl } = fakeFetch(new Response("{}", { status: 404 }));
    expect(await scryfallLookup(fetchImpl)(1)).toBeUndefined();
  });
});
