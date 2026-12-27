"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import { AdminRequestError } from "@/hooks/use-admin-resource";
import type {
  AppUpdateChannel,
  AppUpdateConfig,
  AppUpdateHistoryOut,
  AppUpdatePreviewOut,
} from "@/lib/api/app-update-schemas";
import { previewAppUpdateAudience } from "@/lib/api/app-updates";

// Reads for the App update tab. A notification still sending (or waiting for
// a second administrator's approval) is read again every few seconds while
// the tab is visible; a finished one is not polled.

const ACTIVE_POLL_MS = 5_000;

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/broka/${path}`, { credentials: "same-origin", cache: "no-store", signal });
  const payload = (await response.json().catch(() => ({}))) as { message?: string; code?: string };
  if (!response.ok) throw new AdminRequestError(payload.message ?? "Unable to load app updates.", response.status, payload.code);
  return payload as T;
}

export const appUpdateKeys = {
  all: ["broka-admin", "app-updates"] as const,
  config: ["broka-admin", "app-updates", "config"] as const,
  history: (search: string) => ["broka-admin", "app-updates", "history", search] as const,
};

export function useAppUpdateConfig() {
  return useQuery<AppUpdateConfig>({
    queryKey: appUpdateKeys.config,
    queryFn: ({ signal }) => getJson("admin/app-updates/config", signal),
    staleTime: 60_000,
  });
}

export function useAppUpdateHistory(params: { offset: number; limit: number }) {
  const search = useMemo(() => {
    const query = new URLSearchParams({ limit: String(params.limit), offset: String(params.offset) });
    return query.toString();
  }, [params.limit, params.offset]);
  return useQuery<AppUpdateHistoryOut>({
    queryKey: appUpdateKeys.history(search),
    queryFn: ({ signal }) => getJson(`admin/app-updates?${search}`, signal),
    refetchInterval: (query) => (query.state.data?.items.some((item) => item.status === "sending" || item.status === "pending_approval") ? ACTIVE_POLL_MS : false),
    refetchIntervalInBackground: false,
    placeholderData: (previous) => previous,
  });
}

export function useInvalidateAppUpdates() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: appUpdateKeys.all });
}

export type AppUpdatePreviewState = {
  key: string;
  data: AppUpdatePreviewOut | null;
  loading: boolean;
  error: string | null;
};

/**
 * How many people each chosen channel reaches, read again (debounced) when
 * the channels change. `key` names the choice the data belongs to, so a send
 * can insist on a preview of exactly what it sends.
 */
export function useAppUpdatePreview(channels: AppUpdateChannel[], delayMs = 400): AppUpdatePreviewState & { refresh: () => void } {
  const key = channels.length ? [...channels].sort().join(",") : "";
  const [state, setState] = useState<AppUpdatePreviewState>({ key: "", data: null, loading: false, error: null });
  const [nonce, setNonce] = useState(0);
  const latest = useRef(key);
  latest.current = key;

  useEffect(() => {
    if (!key) {
      setState({ key: "", data: null, loading: false, error: null });
      return;
    }
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    const timer = setTimeout(() => {
      previewAppUpdateAudience({ channels: key.split(",") as AppUpdateChannel[] }, controller.signal)
        .then((data) => {
          if (latest.current === key) setState({ key, data, loading: false, error: null });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const message = error instanceof Error ? error.message : "Unable to count who this reaches.";
          if (latest.current === key) setState({ key, data: null, loading: false, error: message });
        });
    }, delayMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, nonce, delayMs]);

  return { ...state, refresh: () => setNonce((value) => value + 1) };
}
