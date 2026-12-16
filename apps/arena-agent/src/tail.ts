import { open, stat } from "node:fs/promises";
import { StringDecoder } from "node:string_decoder";

export type TailOptions = {
  /** Called for every complete line, without the line break. */
  onLine: (line: string) => void;
  /** The file was replaced or truncated (Arena restarted), reading starts again from 0. */
  onReset?: () => void;
  /** The first read reached the end of the file: everything after this is live. */
  onCaughtUp?: () => void;
  /** The file does not exist (yet). Called once until it appears. */
  onMissing?: () => void;
  intervalMs?: number;
};

export type Tail = { stop: () => Promise<void> };

const CHUNK = 1 << 20;

/**
 * Follow a growing text file by polling (fs.watch is unreliable on Windows). Starts at the
 * beginning, so the match in progress is found, then reads whatever is appended.
 *
 * Arena moves Player.log to Player-prev.log on start and writes a new file. We notice that the
 * file got shorter or is a different file (inode) and start over.
 */
export function tailFile(path: string, options: TailOptions): Tail {
  const { onLine, onReset, onCaughtUp, onMissing, intervalMs = 500 } = options;
  let offset = 0;
  let inode: bigint | undefined;
  let decoder = new StringDecoder("utf8");
  let rest = "";
  let missing = false;
  let caughtUp = false;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> = Promise.resolve();

  function restart(): void {
    offset = 0;
    rest = "";
    decoder = new StringDecoder("utf8");
  }

  function emit(text: string): void {
    const lines = (rest + text).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) onLine(line.endsWith("\r") ? line.slice(0, -1) : line);
  }

  async function poll(): Promise<void> {
    let info;
    try {
      info = await stat(path, { bigint: true });
    } catch {
      if (!missing) onMissing?.();
      missing = true;
      return;
    }
    missing = false;

    const size = Number(info.size);
    if (inode !== undefined && (info.ino !== inode || size < offset)) {
      restart();
      onReset?.();
    }
    inode = info.ino;

    if (size > offset) {
      const file = await open(path, "r");
      try {
        const buffer = Buffer.alloc(CHUNK);
        while (offset < size && !stopped) {
          const { bytesRead } = await file.read(buffer, 0, Math.min(CHUNK, size - offset), offset);
          if (bytesRead === 0) break;
          offset += bytesRead;
          emit(decoder.write(buffer.subarray(0, bytesRead)));
        }
      } finally {
        await file.close();
      }
    }
    if (!caughtUp) {
      caughtUp = true;
      onCaughtUp?.();
    }
  }

  function schedule(): void {
    if (stopped) return;
    timer = setTimeout(() => {
      running = poll()
        .catch((error: unknown) => console.error(`Reading ${path} failed:`, error))
        .finally(schedule);
    }, intervalMs);
  }

  running = poll()
    .catch((error: unknown) => console.error(`Reading ${path} failed:`, error))
    .finally(schedule);

  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}
