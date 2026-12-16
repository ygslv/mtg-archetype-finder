import type { AgentMessage } from "@scout/core";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { isAllowedOrigin, startServer, type AgentServer } from "../src/server.js";

describe("isAllowedOrigin", () => {
  it("allows local pages, listed sites and non-browser clients", () => {
    expect(isAllowedOrigin("http://localhost:5173", [])).toBe(true);
    expect(isAllowedOrigin("http://127.0.0.1:4173", [])).toBe(true);
    expect(isAllowedOrigin(undefined, [])).toBe(true);
    expect(isAllowedOrigin("https://me.github.io", ["https://me.github.io"])).toBe(true);
  });

  it("refuses other sites", () => {
    expect(isAllowedOrigin("https://evil.example", [])).toBe(false);
    expect(isAllowedOrigin("https://localhost.evil.example", [])).toBe(false);
    expect(isAllowedOrigin("null", [])).toBe(false);
  });
});

let server: AgentServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

const hello: AgentMessage = {
  type: "hello",
  agent: "scout-agent",
  version: "0.1.0",
  sources: ["arena"],
};
const started: AgentMessage = {
  type: "match_started",
  source: "arena",
  gameId: "m",
  at: "2026-12-16T20:00:00.000Z",
};

function connect(port: number, origin: string) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`, { origin });
  const received: unknown[] = [];
  socket.on("message", (data) => received.push(JSON.parse((data as Buffer).toString("utf8"))));
  const opened = new Promise<void>((resolve, reject) => {
    socket.once("open", () => resolve());
    socket.once("error", reject);
  });
  return { socket, received, opened };
}

describe("startServer", () => {
  it("greets new clients with the snapshot, then broadcasts", async () => {
    server = await startServer({ port: 0, greeting: () => [hello, started] });
    const client = connect(server.port, "http://localhost:5173");
    await client.opened;
    await expect.poll(() => client.received).toEqual([hello, started]);

    server.broadcast({ ...started, type: "match_ended" });
    await expect.poll(() => client.received).toHaveLength(3);
    client.socket.close();
  });

  it("rejects pages from other sites", async () => {
    server = await startServer({ port: 0, greeting: () => [hello] });
    const client = connect(server.port, "https://evil.example");
    await expect(client.opened).rejects.toThrow(/401/);
  });
});
