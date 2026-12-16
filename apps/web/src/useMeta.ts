import type { FormatMeta } from "@scout/core";
import { useEffect, useState } from "react";

export type MetaState =
  | { status: "loading" }
  | { status: "ready"; meta: FormatMeta }
  | { status: "error"; message: string };

type Loaded = { url: string; state: MetaState };

export function useMeta(url: string): MetaState {
  // The result remembers its URL, so switching formats shows "loading" without an extra render.
  const [loaded, setLoaded] = useState<Loaded>();

  useEffect(() => {
    let cancelled = false;
    const settle = (state: MetaState) => {
      if (!cancelled) setLoaded({ url, state });
    };
    fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<FormatMeta>;
      })
      .then((meta) => settle({ status: "ready", meta }))
      .catch((error: unknown) =>
        settle({
          status: "error",
          message: error instanceof Error ? error.message : String(error),
        }),
      );
    return () => {
      cancelled = true;
    };
  }, [url]);

  return loaded?.url === url ? loaded.state : { status: "loading" };
}
