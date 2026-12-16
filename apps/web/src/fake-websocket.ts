/** Stand-in for the browser WebSocket in tests: no network, tests drive it by hand. */
export class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: (() => void) | null = null;
  closed = false;

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  /** The latest socket the app opened. */
  static get last(): FakeWebSocket {
    const socket = FakeWebSocket.instances.at(-1);
    if (!socket) throw new Error("The app opened no WebSocket");
    return socket;
  }

  receive(message: unknown): void {
    this.onmessage?.(new MessageEvent("message", { data: JSON.stringify(message) }));
  }

  /** The agent went away. */
  drop(): void {
    this.onclose?.();
  }

  close(): void {
    this.closed = true;
  }
}
