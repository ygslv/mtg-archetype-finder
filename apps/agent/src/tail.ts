import { open, stat } from "node:fs/promises";
import { StringDecoder } from "node:string_decoder";

type TailEvents = {
  /** The file was replaced or truncated (the game restarted), reading starts again from 0. */
  onReset?: () => void;
  /** The first read reached the end of the file: everything after this is live. */
  onCaughtUp?: () => void;
  /** The file does not exist (yet). Called once until it appears. */
  onMissing?: () => void;
  intervalMs?: number;
};

export type TailBytesOptions = TailEvents & {
  /** Called with every chunk read, in order. Chunks can end in the middle of a record. */
  onData: (data: Buffer) => void;
};

export type TailOptions = TailEvents & {
  /** Called for every complete line, without the line break. */
  onLine: (line: string) => void;
};

export type Tail = { stop: () => Promise<void> };

const CHUNK = 1 << 20;

/**
 * Follow a growing file by polling (fs.watch is unreliable on Windows). Starts at the beginning,
 * so the match in progress is found, then reads whatever is appended.
 *
 * Arena moves Player.log to Player-prev.log on start and writes a new file. We notice that the
 * file got shorter or is a different file (inode) and start over.
 */
export function tailBytes(path: string, options: TailBytesOptions): Tail {
  const { onData, onReset, onCaughtUp, onMissing, intervalMs = 500 } = options;
  let offset = 0;
  let inode: bigint | undefined;
  let missing = false;
  let caughtUp = false;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> = Promise.resolve();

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
      offset = 0;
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
          // Copy: the buffer is reused for the next read.
          onData(Buffer.from(buffer.subarray(0, bytesRead)));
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

  function step(): Promise<void> {
    return poll()
      .catch((error: unknown) => console.error(`Reading ${path} failed:`, error))
      .finally(schedule);
  }

  function schedule(): void {
    if (stopped) return;
    timer = setTimeout(() => {
      running = step();
    }, intervalMs);
  }

  running = step();

  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}

/** Follow a growing UTF-8 text file line by line (see tailBytes). Partial lines wait. */
export function tailFile(path: string, options: TailOptions): Tail {
  const { onLine, onReset, ...events } = options;
  let decoder = new StringDecoder("utf8");
  let rest = "";

  return tailBytes(path, {
    ...events,
    onData(data) {
      const lines = (rest + decoder.write(data)).split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) onLine(line.endsWith("\r") ? line.slice(0, -1) : line);
    },
    onReset() {
      rest = "";
      decoder = new StringDecoder("utf8");
      onReset?.();
    },
  });
}
