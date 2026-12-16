import { describe, expect, it } from "vitest";
import { toSessionEvent } from "../src/arena/source.js";

const at = "2026-12-16T20:00:00.000Z";

describe("toSessionEvent", () => {
  it("tags matches as Arena and passes card ids on for naming", () => {
    expect(toSessionEvent({ type: "match_started", matchId: "m", at })).toEqual({
      type: "match_started",
      source: "arena",
      matchId: "m",
      at,
    });
    expect(
      toSessionEvent({ type: "card_revealed", matchId: "m", grpId: 7, zone: "stack", at }),
    ).toEqual({ type: "card_revealed", matchId: "m", card: { grpId: 7 }, zone: "stack", at });
  });

  it("leaves the detailed logs warning to the CLI", () => {
    expect(toSessionEvent({ type: "detailed_logs", enabled: false })).toBeUndefined();
  });
});
