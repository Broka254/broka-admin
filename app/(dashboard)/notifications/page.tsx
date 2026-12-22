import type { Metadata } from "next";

import { NotificationComposer } from "@/components/notifications/notification-composer";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return <NotificationComposer />;
}
