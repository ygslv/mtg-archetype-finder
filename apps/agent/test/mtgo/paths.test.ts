import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  allGameLogs,
  defaultMtgoRoot,
  findMtgoFolders,
  matchIdFromPath,
  newestGameLog,
} from "../../src/mtgo/paths.js";
import { fakeMtgo, gameStart, type FakeMtgo } from "./clickonce.js";

let mtgo: FakeMtgo;
beforeEach(async () => {
  mtgo = await fakeMtgo();
});
afterEach(async () => {
  await rm(mtgo.root, { recursive: true, force: true });
});

const A = "0b5c7a8e-1f2d-4c3b-9a8e-7d6c5b4a3f21";
const B = "9f8e7d6c-5b4a-4321-8fed-cba987654321";

describe("defaultMtgoRoot", () => {
  it("is under %LOCALAPPDATA% on Windows, unknown elsewhere", () => {
    expect(defaultMtgoRoot("win32", { LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" })).toBe(
      "C:\\Users\\me\\AppData\\Local\\Apps\\2.0",
    );
    expect(defaultMtgoRoot("darwin", {})).toBeUndefined();
  });
});

describe("findMtgoFolders", () => {
  it("finds the game log folders and mtgo.log of every version folder", async () => {
    await mtgo.writeMtgoLog(["hello"]);
    const folders = await findMtgoFolders(mtgo.root);
    expect(folders).toEqual({ appFiles: [mtgo.appFiles], mtgoLog: join(mtgo.logs, "mtgo.log") });
  });

  it("finds nothing in a folder without MTGO", async () => {
    expect(await findMtgoFolders(join(mtgo.root, "nowhere"))).toEqual({ appFiles: [] });
  });
});

describe("game logs", () => {
  it("reads the match GUID from the file name", () => {
    expect(matchIdFromPath(`C:\\x\\Match_GameLog_${A.toUpperCase()}.dat`)).toBe(A);
    expect(matchIdFromPath("C:\\x\\mtgo.log")).toBeUndefined();
  });

  it("picks the game log written to last, not the last copied one", async () => {
    const other = join(mtgo.root, "Data", "x", "y", "mtgo..tion_other", "Data", "AppFiles", "z");
    await mkdir(other, { recursive: true });
    const a = await mtgo.writeGameLog(A, gameStart);
    const oldCopy = await mtgo.writeGameLog(B, gameStart, other); // created last...
    await mtgo.age(oldCopy, 60); // ...but written to an hour ago
    const folders = await findMtgoFolders(mtgo.root);
    expect((await newestGameLog(folders.appFiles))?.path).toBe(a);

    const copyOfA = await mtgo.writeGameLog(A, gameStart, other);
    await mtgo.age(copyOfA, 120);
    expect((await allGameLogs(folders.appFiles)).sort()).toEqual([a, oldCopy].sort());
  });
});
