import { describe, expect, it } from "vitest";
import { defaultLogPath } from "../src/arena/log-path.js";

describe("defaultLogPath", () => {
  it("knows Windows and macOS", () => {
    expect(defaultLogPath("win32", { USERPROFILE: "C:\\Users\\me" }, "C:\\x")).toBe(
      "C:\\Users\\me\\AppData\\LocalLow\\Wizards Of The Coast\\MTGA\\Player.log",
    );
    expect(defaultLogPath("darwin", {}, "/Users/me")).toBe(
      "/Users/me/Library/Logs/Wizards Of The Coast/MTGA/Player.log",
    );
  });

  it("asks for --log elsewhere", () => {
    expect(defaultLogPath("linux", {}, "/home/me")).toBeUndefined();
  });
});
