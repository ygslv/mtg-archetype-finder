import { isAgentMessage, type AgentMessage, type AgentSource } from "@scout/core";
import { useEffect, useEffectEvent, useState } from "react";

/** The agent's port (apps/agent). `?agent=<port>` in the URL overrides it. */
export const DEFAULT_AGENT_PORT = 47800;
const RETRY_MS = 5000;

/** Connected agents say which games they watch. */
export type AgentStatus = { connected: false } | { connected: true; sources: AgentSource[] };

export function agentUrl(search: string = location.search): string {
  const port = Number(new URLSearchParams(search).get("agent") ?? DEFAULT_AGENT_PORT);
  return `ws://127.0.0.1:${Number.isInteger(port) && port > 0 ? port : DEFAULT_AGENT_PORT}`;
}

/**
 * Listen to a local agent (Arena and MTGO log reader) if one is running. Quietly retries while it is
 * not: the app works the same without it.
 */
export function useAgent(onMessage: (message: AgentMessage) => void, url = agentUrl()) {
  const [status, setStatus] = useState<AgentStatus>({ connected: false });
  const handle = useEffectEvent(onMessage);

  useEffect(() => {
    let socket: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    function connect(): void {
      socket = new WebSocket(url);
      socket.onmessage = (event: MessageEvent) => {
        let message: unknown;
        try {
          message = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (!isAgentMessage(message)) return;
        if (message.type === "hello") setStatus({ connected: true, sources: message.sources });
        else handle(message);
      };
      socket.onclose = () => {
        setStatus({ connected: false });
        if (!stopped) retry = setTimeout(connect, RETRY_MS);
      };
    }

    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      socket?.close();
    };
  }, [url]);

  return status;
}
