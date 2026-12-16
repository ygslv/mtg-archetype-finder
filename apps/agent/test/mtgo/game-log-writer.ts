// Writes synthetic MTGO game logs the way MTGO's .NET BinaryWriter does (for tests and demos).

/** 2026-12-15 23:09:09.265 local time, as .NET DateTime ticks. */
export const SAMPLE_TICKS = 639_329_729_492_653_803n;

/** A 7-bit-length-prefixed UTF-8 string, as BinaryWriter.Write(string) writes it. */
export function dotnetString(text: string): Buffer {
  const bytes = Buffer.from(text, "utf8");
  const prefix: number[] = [];
  let length = bytes.length;
  do {
    prefix.push((length & 0x7f) | (length > 0x7f ? 0x80 : 0));
    length >>>= 7;
  } while (length > 0);
  return Buffer.concat([Buffer.from(prefix), bytes]);
}

/** The header: `01 00`, the match GUID, `04 00`, the GUID again. */
export function gameLogHeader(matchId: string): Buffer {
  return Buffer.concat([
    Buffer.from([1, 0]),
    dotnetString(matchId),
    Buffer.from([4, 0]),
    dotnetString(matchId),
  ]);
}

/** One record: Int64 ticks, a zero byte, the text. */
export function gameLogRecord(text: string, ticks: bigint = SAMPLE_TICKS): Buffer {
  const time = Buffer.alloc(9);
  time.writeBigInt64LE(ticks);
  return Buffer.concat([time, dotnetString(text)]);
}

/** `@[Kiln Fiend@:1234,5678:@]` */
export const card = (name: string, catalogId = 1234, objectId = 5678) =>
  `@[${name}@:${catalogId},${objectId}:@]`;
