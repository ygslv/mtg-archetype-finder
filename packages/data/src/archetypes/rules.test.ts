import { describe, expect, it } from "vitest";
import { stripTrailingCommas } from "./rules.js";

describe("stripTrailingCommas", () => {
  it("removes commas before } and ] like Newtonsoft.Json tolerates", () => {
    const text = '{ "a": [1, 2,], "b": { "c": "x", },\n}';
    expect(JSON.parse(stripTrailingCommas(text))).toEqual({ a: [1, 2], b: { c: "x" } });
  });

  it("leaves commas inside strings alone", () => {
    const text = '{ "Cards": ["Hello, }", "a\\",]"], }';
    expect(JSON.parse(stripTrailingCommas(text))).toEqual({ Cards: ["Hello, }", 'a",]'] });
  });
});
