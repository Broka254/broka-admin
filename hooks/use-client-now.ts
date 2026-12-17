"use client";

import { useEffect, useState } from "react";

/**
 * Resolves the current Date on the client after hydration so SSR and the
 * initial client hydration pass always produce identical HTML, even across
 * UTC midnight or timezone boundaries.
 */
export function useClientNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
  }, []);
  return now;
}
