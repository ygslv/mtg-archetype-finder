/**
 * Reads MTGO's `Match_GameLog_<matchGuid>.dat` files. Pure: no I/O, no clock.
 *
 * The file is .NET `BinaryWriter` output: a short header (`01 00`, the match GUID as a
 * length-prefixed string, `04 00`, the GUID again), then records of
 *
 *   Int64 little-endian DateTime ticks (local time) + one byte (always 0 so far)
 *   + 7-bit-length-prefixed UTF-8 string
 *
 * Game log sentences start with `@P`; a few other lines do not (a "Match Tied 1-1" result
 * line, measured on the owner's logs, 2981 records in 18 matches). MTGO appends records during
 * the match, so a chunk can end in the middle of one: those bytes wait for the next chunk.
 * Anything that does not look like a record (the header, damaged bytes) is skipped one byte
 * at a time until a valid record starts again.
 */

export type GameLogRecord = {
  /** .NET DateTime ticks (100 ns since 0001-01-01), in the computer's local time. */
  ticks: bigint;
  /** The sentence, markup included (`@PBob casts @[Kiln Fiend@:123,456:@].`). */
  text: string;
};

export type GameLogReader = {
  /** Read the next bytes of the file; returns the records they complete. */
  feed: (data: Buffer) => GameLogRecord[];
};

// DateTime.ToBinary() keeps the DateTimeKind in the two top bits.
const TICKS_MASK = (1n << 62n) - 1n;
const TICKS_AT_UNIX_EPOCH = 621_355_968_000_000_000n;
const TICKS_PER_MS = 10_000n;
// Plausible record times: years 2000 to 2100.
const MIN_TICKS = 630_822_816_000_000_000n;
const MAX_TICKS = 662_380_416_000_000_000n;
const MAX_TEXT_BYTES = 1 << 16;

const utf8 = new TextDecoder("utf-8", { fatal: true });

type Attempt = { record: GameLogRecord; end: number } | "incomplete" | "invalid";

/** Try to read one record at `at`. */
function readRecord(buffer: Buffer, at: number): Attempt {
  if (buffer.length - at < 9) return "incomplete";
  const ticks = buffer.readBigInt64LE(at) & TICKS_MASK;
  if (ticks < MIN_TICKS || ticks > MAX_TICKS || buffer[at + 8] !== 0) return "invalid";

  // 7-bit encoded length: 7 bits per byte, low bits first, high bit means "more bytes".
  let length = 0;
  let pos = at + 9;
  for (let shift = 0; ; shift += 7) {
    if (shift > 28) return "invalid";
    if (pos >= buffer.length) return "incomplete";
    const byte = buffer[pos++]!;
    length |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) break;
  }
  if (length === 0 || length > MAX_TEXT_BYTES) return "invalid";
  if (buffer.length - pos < length) return "incomplete";

  try {
    const text = utf8.decode(buffer.subarray(pos, pos + length));
    return { record: { ticks, text }, end: pos + length };
  } catch {
    return "invalid";
  }
}

export function createGameLogReader(): GameLogReader {
  let pending: Buffer = Buffer.alloc(0);

  return {
    feed(data) {
      const buffer = pending.length > 0 ? Buffer.concat([pending, data]) : data;
      const records: GameLogRecord[] = [];
      let at = 0;
      while (at < buffer.length) {
        const attempt = readRecord(buffer, at);
        if (attempt === "incomplete") break;
        if (attempt === "invalid") {
          at++;
          continue;
        }
        records.push(attempt.record);
        at = attempt.end;
      }
      pending = Buffer.from(buffer.subarray(at));
      return records;
    },
  };
}

/** Local DateTime ticks as an ISO timestamp, read in this computer's time zone. */
export function ticksToIso(ticks: bigint): string {
  // The ticks are wall-clock time: read them as UTC parts, then rebuild them as local time.
  const wall = new Date(Number((ticks - TICKS_AT_UNIX_EPOCH) / TICKS_PER_MS));
  return new Date(
    wall.getUTCFullYear(),
    wall.getUTCMonth(),
    wall.getUTCDate(),
    wall.getUTCHours(),
    wall.getUTCMinutes(),
    wall.getUTCSeconds(),
    wall.getUTCMilliseconds(),
  ).toISOString();
}
