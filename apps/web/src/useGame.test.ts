import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useGame } from "./useGame";

describe("useGame", () => {
  it("adds cards once, removes, undoes and resets", () => {
    const { result } = renderHook(() => useGame("pauper"));
    act(() => result.current.add("Lightning Bolt"));
    act(() => result.current.add("Fireblast"));
    act(() => result.current.add("Lightning Bolt"));
    expect(result.current.seen).toEqual(["Lightning Bolt", "Fireblast"]);

    act(() => result.current.remove("Lightning Bolt"));
    expect(result.current.seen).toEqual(["Fireblast"]);
    act(() => result.current.undo());
    expect(result.current.seen).toEqual(["Lightning Bolt", "Fireblast"]);

    act(() => result.current.reset());
    expect(result.current.seen).toEqual([]);
    act(() => result.current.undo()); // Undo also brings back a game cleared by mistake.
    expect(result.current.seen).toEqual(["Lightning Bolt", "Fireblast"]);
  });

  it("keeps the game per format across reloads", () => {
    const first = renderHook(() => useGame("pauper"));
    act(() => first.result.current.add("Counterspell"));
    first.unmount();

    expect(renderHook(() => useGame("pauper")).result.current.seen).toEqual(["Counterspell"]);
    expect(renderHook(() => useGame("modern")).result.current.seen).toEqual([]);
  });

  it("starts a new game when storage is unreadable", () => {
    localStorage.setItem("scout:game:pauper", "{not json");
    expect(renderHook(() => useGame("pauper")).result.current.seen).toEqual([]);
  });
});
