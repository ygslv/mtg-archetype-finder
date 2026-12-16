import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd, maxBuffer: 16 * 1024 * 1024 });
  return stdout.trim();
}

export type SnapshotOptions = {
  /** Remote URL, e.g. https://github.com/Jiliac/MTGODecklistCache.git */
  url: string;
  /** Local folder (inside .cache/). */
  dir: string;
  /** Branch, tag or commit SHA to check out. */
  ref: string;
  /** Non-cone sparse-checkout patterns. Omit to check out everything. */
  sparse?: readonly string[];
};

/**
 * Check out one commit of a remote repository with as little download as possible:
 * shallow (depth 1), blobless, and optionally sparse. Re-running it updates the snapshot.
 *
 * @returns the commit SHA that is checked out.
 */
export async function syncSnapshot({ url, dir, ref, sparse }: SnapshotOptions): Promise<string> {
  if (!existsSync(join(dir, ".git"))) {
    await mkdir(dir, { recursive: true });
    await git(dir, "init", "--quiet");
    await git(dir, "remote", "add", "origin", url);
  }
  if (sparse) {
    await git(dir, "sparse-checkout", "set", "--no-cone", ...sparse);
  } else {
    await git(dir, "sparse-checkout", "disable");
  }
  await git(dir, "fetch", "--quiet", "--depth=1", "--filter=blob:none", "origin", ref);
  await git(dir, "checkout", "--quiet", "--force", "FETCH_HEAD");
  return git(dir, "rev-parse", "HEAD");
}
