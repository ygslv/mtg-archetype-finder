import type { AgentMessage } from "@scout/core";
import { WebSocketServer, type WebSocket } from "ws";

export const DEFAULT_PORT = 47800;

/** Pages served from this machine may connect; other sites only when listed with --origin. */
export function isAllowedOrigin(origin: string | undefined, extra: readonly string[]): boolean {
  if (origin === undefined) return true; // Not a browser (e.g. a CLI client on this machine).
  if (extra.includes(origin)) return true;
  try {
    const { hostname, protocol } = new URL(origin);
    return (
      (protocol === "http:" || protocol === "https:") &&
      (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]")
    );
  } catch {
    return false;
  }
}

export type AgentServer = {
  broadcast: (message: AgentMessage) => void;
  /** The port actually used (useful with port 0 in tests). */
  port: number;
  close: () => Promise<void>;
};

export type ServerOptions = {
  port?: number;
  origins?: readonly string[];
  /** Messages for a client that just connected: hello and the match in progress. */
  greeting: () => AgentMessage[];
};

/** WebSocket server on 127.0.0.1 only: nothing outside this computer can connect. */
export function startServer({ port = DEFAULT_PORT, origins = [], greeting }: ServerOptions) {
  return new Promise<AgentServer>((resolve, reject) => {
    const server = new WebSocketServer({
      host: "127.0.0.1",
      port,
      verifyClient: ({ origin }: { origin?: string }) => isAllowedOrigin(origin, origins),
    });
    const send = (socket: WebSocket, message: AgentMessage) => socket.send(JSON.stringify(message));

    server.on("connection", (socket) => {
      for (const message of greeting()) send(socket, message);
    });
    server.once("error", reject);
    server.once("listening", () => {
      const address = server.address();
      resolve({
        port: typeof address === "object" && address !== null ? address.port : port,
        broadcast(message) {
          for (const socket of server.clients) {
            if (socket.readyState === socket.OPEN) send(socket, message);
          }
        },
        close: () =>
          new Promise<void>((done) => {
            for (const socket of server.clients) socket.terminate();
            server.close(() => done());
          }),
      });
    });
  });
}
