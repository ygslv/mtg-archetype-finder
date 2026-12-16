import { appendFile, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tailBytes, tailFile, type Tail } from "../src/tail.js";

let dir: string;
let tail: Tail | undefined;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "scout-tail-"));
});
afterEach(async () => {
  await tail?.stop();
  tail = undefined;
  await rm(dir, { recursive: true, force: true });
});

function follow(path: string) {
  const lines: string[] = [];
  const events: string[] = [];
  tail = tailFile(path, {
    intervalMs: 10,
    onLine: (line) => lines.push(line),
    onReset: () => events.push("reset"),
    onCaughtUp: () => events.push("caught up"),
    onMissing: () => events.push("missing"),
  });
  return { lines, events };
}

describe("tailFile", () => {
  it("reads existing lines, then appended ones, keeping partial lines until complete", async () => {
    const path = join(dir, "Player.log");
    await writeFile(path, "one\r\ntwo\nthr");
    const { lines, events } = follow(path);
    await vi.waitFor(() => expect(events).toContain("caught up"));
    expect(lines).toEqual(["one", "two"]);

    await appendFile(path, "ee\nfour\n");
    await vi.waitFor(() => expect(lines).toEqual(["one", "two", "three", "four"]));
  });

  it("keeps multi-byte characters split across reads intact", async () => {
    const path = join(dir, "Player.log");
    await writeFile(path, Buffer.from("Lim-D", "utf8"));
    const { lines } = follow(path);
    const rest = Buffer.from("ûl's Vault\n", "utf8");
    await new Promise((resolve) => setTimeout(resolve, 30));
    await appendFile(path, rest.subarray(0, 1)); // first byte of "û"
    await new Promise((resolve) => setTimeout(resolve, 30));
    await appendFile(path, rest.subarray(1));
    await vi.waitFor(() => expect(lines).toEqual(["Lim-Dûl's Vault"]));
  });

  it("starts over when Arena replaces the log", async () => {
    const path = join(dir, "Player.log");
    await writeFile(path, "old match line\n");
    const { lines, events } = follow(path);
    await vi.waitFor(() => expect(lines).toEqual(["old match line"]));

    await rename(path, join(dir, "Player-prev.log"));
    await writeFile(path, "new\n");
    await vi.waitFor(() => expect(lines).toEqual(["old match line", "new"]));
    expect(events).toContain("reset");
  });

  it("waits for a missing log", async () => {
    const path = join(dir, "Player.log");
    const { lines, events } = follow(path);
    await vi.waitFor(() => expect(events).toEqual(["missing"]));
    await writeFile(path, "hello\n");
    await vi.waitFor(() => expect(lines).toEqual(["hello"]));
  });
});

describe("tailBytes", () => {
  it("hands over raw bytes as they are appended, and starts over on truncation", async () => {
    const path = join(dir, "Match_GameLog_x.dat");
    await writeFile(path, Buffer.from([1, 0, 0xc3]));
    const chunks: Buffer[] = [];
    const events: string[] = [];
    tail = tailBytes(path, {
      intervalMs: 10,
      onData: (data) => chunks.push(data),
      onReset: () => events.push("reset"),
      onCaughtUp: () => events.push("caught up"),
    });
    await vi.waitFor(() => expect(events).toEqual(["caught up"]));
    await appendFile(path, Buffer.from([0xb3]));
    await vi.waitFor(() => expect(Buffer.concat(chunks)).toEqual(Buffer.from([1, 0, 0xc3, 0xb3])));

    await writeFile(path, Buffer.from([9]));
    await vi.waitFor(() => expect(events).toContain("reset"));
    await vi.waitFor(() => expect(chunks.at(-1)).toEqual(Buffer.from([9])));
  });
});
