import { parseArgs, type ParseArgsConfig } from "node:util";

/**
 * `parseArgs` over the process arguments. Drops bare `--` tokens, which
 * `pnpm <script> -- --flag` passes through (also after a script's own default flags).
 */
export function cliArgs<T extends NonNullable<ParseArgsConfig["options"]>>(options: T) {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  return parseArgs({ args, options, allowPositionals: true, strict: true });
}

/** Run an async CLI entry point and exit non-zero on failure. */
export function runCli(main: () => Promise<void>): void {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
