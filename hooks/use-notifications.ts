"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import { AdminRequestError } from "@/hooks/use-admin-resource";
import type {
  NotificationAudience,
  NotificationBroadcast,
  NotificationChannel,
  NotificationConfig,
  NotificationList,
  NotificationPreviewOut,
  NotificationPurpose,
  NotificationRecipients,
  NotificationSenderList,
} from "@/lib/api/notification-schemas";
import { previewNotificationAudience } from "@/lib/api/notifications";
import { isActive } from "@/lib/notifications/format";

// Reads for the Notifications workspace. A broadcast that is still sending is
// read again every few seconds while the tab is visible, so its progress
// moves on screen; a finished one is not polled.

const ACTIVE_POLL_MS = 4_000;

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/broka/${path}`, { credentials: "same-origin", cache: "no-store", signal });
  const payload = (await response.json().catch(() => ({}))) as { message?: string; code?: string };
  if (!response.ok) throw new AdminRequestError(payload.message ?? "Unable to load notifications.", response.status, payload.code);
  return payload as T;
}

export const notificationKeys = {
  all: ["broka-admin", "notifications"] as const,
  config: ["broka-admin", "notifications", "config"] as const,
  senders: ["broka-admin", "notifications", "senders"] as const,
  history: (search: string) => ["broka-admin", "notifications", "history", search] as const,
  detail: (id: string) => ["broka-admin", "notifications", "detail", id] as const,
  recipients: (id: string, search: string) => ["broka-admin", "notifications", "recipients", id, search] as const,
};

export function useNotificationConfig() {
  return useQuery<NotificationConfig>({
    queryKey: notificationKeys.config,
    queryFn: ({ signal }) => getJson("admin/notifications/config", signal),
    staleTime: 60_000,
  });
}

export function useNotificationSenders() {
  return useQuery<NotificationSenderList>({
    queryKey: notificationKeys.senders,
    queryFn: ({ signal }) => getJson("admin/notifications/senders", signal),
    staleTime: 30_000,
  });
}

export function useNotificationHistory(params: { channel?: string; state?: string; offset: number; limit: number }) {
  const search = useMemo(() => {
    const query = new URLSearchParams({ limit: String(params.limit), offset: String(params.offset) });
    if (params.channel) query.set("channel", params.channel);
    if (params.state) query.set("state", params.state);
    return query.toString();
  }, [params.channel, params.limit, params.offset, params.state]);
  return useQuery<NotificationList>({
    queryKey: notificationKeys.history(search),
    queryFn: ({ signal }) => getJson(`admin/notifications?${search}`, signal),
    refetchInterval: (query) => (query.state.data?.items.some((item) => isActive(item.status)) ? ACTIVE_POLL_MS : false),
    refetchIntervalInBackground: false,
    placeholderData: (previous) => previous,
  });
}

export function useNotificationDetail(id: string | null, initial?: NotificationBroadcast) {
  return useQuery<NotificationBroadcast>({
    queryKey: notificationKeys.detail(id ?? ""),
    enabled: Boolean(id),
    queryFn: ({ signal }) => getJson(`admin/notifications/${encodeURIComponent(id ?? "")}`, signal),
    initialData: initial && initial.id === id ? initial : undefined,
    refetchInterval: (query) => (query.state.data && isActive(query.state.data.status) ? ACTIVE_POLL_MS : false),
    refetchIntervalInBackground: false,
  });
}

export function useNotificationRecipients(id: string | null, params: { state?: string; offset: number; limit: number }, live: boolean) {
  const search = useMemo(() => {
    const query = new URLSearchParams({ limit: String(params.limit), offset: String(params.offset) });
    if (params.state) query.set("state", params.state);
    return query.toString();
  }, [params.limit, params.offset, params.state]);
  return useQuery<NotificationRecipients>({
    queryKey: notificationKeys.recipients(id ?? "", search),
    enabled: Boolean(id),
    queryFn: ({ signal }) => getJson(`admin/notifications/${encodeURIComponent(id ?? "")}/recipients?${search}`, signal),
    refetchInterval: live ? ACTIVE_POLL_MS * 2 : false,
    refetchIntervalInBackground: false,
    placeholderData: (previous) => previous,
  });
}

export function useInvalidateNotifications() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: notificationKeys.all });
}

export type AudiencePreviewState = {
  key: string;
  data: NotificationPreviewOut | null;
  loading: boolean;
  error: string | null;
};

/**
 * The audience's reach, read again (debounced) whenever the channel, purpose
 * or audience changes. `key` names the definition the data belongs to, so a
 * send can insist on a preview of exactly what it sends.
 */
export function useAudiencePreview(
  channel: NotificationChannel,
  purpose: NotificationPurpose,
  audience: NotificationAudience | null,
  delayMs = 400,
): AudiencePreviewState & { refresh: () => void } {
  const key = audience ? JSON.stringify({ channel, purpose, audience }) : "";
  const [state, setState] = useState<AudiencePreviewState>({ key: "", data: null, loading: false, error: null });
  const [nonce, setNonce] = useState(0);
  const latest = useRef(key);
  latest.current = key;

  useEffect(() => {
    if (!audience) {
      setState({ key: "", data: null, loading: false, error: null });
      return;
    }
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    const timer = setTimeout(() => {
      previewNotificationAudience({ channel, purpose, audience }, controller.signal)
        .then((data) => {
          if (latest.current === key) setState({ key, data, loading: false, error: null });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const message = error instanceof Error ? error.message : "Unable to count this audience.";
          if (latest.current === key) setState({ key, data: null, loading: false, error: message });
        });
    }, delayMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // `audience` is captured through `key`, which serialises it.
  }, [key, nonce, delayMs]);

  return { ...state, refresh: () => setNonce((value) => value + 1) };
}
