"use client";

import { useClientNow } from "@/hooks/use-client-now";
import { formatDateTime } from "@/lib/format";
import { relativeTime } from "@/lib/intelligence";

/**
 * Renders a relative timestamp (e.g. "5m ago") only after client mount so
 * SSR and the initial client hydration pass always produce identical text.
 * Before mount it renders a deterministic UTC timestamp.
 */
export function RelativeTime({
  iso,
  prefix = "",
  fallback = "—",
}: {
  iso: string | null | undefined;
  prefix?: string;
  fallback?: string;
}) {
  const now = useClientNow();
  if (!iso) return <>{fallback}</>;
  const text = now ? relativeTime(iso, now.getTime()) : formatDateTime(iso);
  return (
    <>
      {prefix}
      {text}
    </>
  );
}
