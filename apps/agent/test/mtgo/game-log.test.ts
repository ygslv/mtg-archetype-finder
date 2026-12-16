import { describe, expect, it } from "vitest";
import { createGameLogReader, ticksToIso } from "../../src/mtgo/game-log.js";
import {
  card,
  dotnetString,
  gameLogHeader,
  gameLogRecord,
  SAMPLE_TICKS,
} from "./game-log-writer.js";

const guid = "0b5c7a8e-1f2d-4c3b-9a8e-7d6c5b4a3f21";
const sentences = [
  "@PAlice rolled a 5.",
  "@PBob rolled a 3.",
  "@P@PAlice joined the game.",
  `@PBob casts ${card("Lórien Revealed")}.`,
  // Over 127 bytes: the length prefix takes two bytes.
  `@PBob puts a triggered ability from ${card("Kor Skyfisher")} onto the stack (When this creature enters, return a permanent you control to its owner's hand.).`,
  "Match Tied 1-1",
];
const file = Buffer.concat([gameLogHeader(guid), ...sentences.map((text) => gameLogRecord(text))]);

describe("dotnetString (test helper)", () => {
  it("writes BinaryWriter's 7-bit length prefix", () => {
    expect([...dotnetString("a".repeat(200)).subarray(0, 2)]).toEqual([0xc8, 0x01]);
  });
});

describe("createGameLogReader", () => {
  it("reads every record after the header, non-ASCII and long ones included", () => {
    const records = createGameLogReader().feed(file);
    expect(records.map((record) => record.text)).toEqual(sentences);
    expect(records[0]!.ticks).toBe(SAMPLE_TICKS);
    expect(Buffer.byteLength(sentences[4]!)).toBeGreaterThan(127);
  });

  it("keeps records split across reads until they are complete", () => {
    for (const size of [1, 2, 3, 7, 50]) {
      const reader = createGameLogReader();
      const texts: string[] = [];
      for (let at = 0; at < file.length; at += size) {
        texts.push(...reader.feed(file.subarray(at, at + size)).map((record) => record.text));
      }
      expect(texts, `chunks of ${size} bytes`).toEqual(sentences);
    }
  });

  it("follows a file growing record by record", () => {
    const reader = createGameLogReader();
    expect(reader.feed(gameLogHeader(guid))).toEqual([]);
    for (const text of sentences) {
      expect(reader.feed(gameLogRecord(text)).map((record) => record.text)).toEqual([text]);
    }
  });

  it("skips damaged bytes and finds the next record", () => {
    const junk = Buffer.from([0xff, 0x13, 0x00, 0x40, 0x50, 0x99, 0x08, 0xdf, 0x00, 0x05]);
    const damaged = Buffer.concat([
      gameLogHeader(guid),
      gameLogRecord(sentences[0]!),
      junk,
      gameLogRecord(sentences[1]!),
      gameLogRecord(sentences[2]!).subarray(3), // a record that lost its start
      gameLogRecord(sentences[3]!),
    ]);
    expect(
      createGameLogReader()
        .feed(damaged)
        .map((record) => record.text),
    ).toEqual([sentences[0], sentences[1], sentences[3]]);
  });
});

describe("ticksToIso", () => {
  it("reads the ticks as this computer's local time", () => {
    expect(ticksToIso(SAMPLE_TICKS)).toBe(new Date(2026, 11, 15, 23, 9, 9, 265).toISOString());
  });
});
