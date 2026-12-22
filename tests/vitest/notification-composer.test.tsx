// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationComposer } from "@/components/notifications/notification-composer";
import type { NotificationBroadcast, NotificationSender } from "@/lib/api/notification-schemas";

vi.mock("@/lib/api/notifications", () => ({
  getNotification: vi.fn(),
  previewNotificationAudience: vi.fn(),
  requestSenderEmail: vi.fn(),
  sendEmailNotification: vi.fn(),
  sendSmsNotification: vi.fn(),
  verifySenderEmail: vi.fn(),
}));

vi.mock("@/hooks/use-admin-resource", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-admin-resource")>();
  const sender: NotificationSender = {
    id: "default", email: "admin@broka.co.ke", from_header: "Broka Admin <admin@broka.co.ke>",
    reply_to: "admin@broka.co.ke", is_default: true, verified_at: null,
  };
  return {
    ...actual,
    useAdminResource: (resource: string) => ({
      data: resource === "notificationSenders"
        ? { items: [sender] }
        : { items: [], total: 0, limit: 50, offset: 0 },
      isLoading: false,
      error: null,
      refetch: vi.fn(async () => undefined),
    }),
  };
});

import {
  previewNotificationAudience,
  requestSenderEmail,
  sendSmsNotification,
  verifySenderEmail,
} from "@/lib/api/notifications";

const previewMock = vi.mocked(previewNotificationAudience);
const requestMock = vi.mocked(requestSenderEmail);
const verifyMock = vi.mocked(verifySenderEmail);
const smsMock = vi.mocked(sendSmsNotification);

const broadcast: NotificationBroadcast = {
  id: "notification-1", channel: "sms", subject: null, body: "Hello", audience: { kind: "all" },
  sender_email: null, status: "completed", queue_complete: true, recipient_count: 1,
  created_at: null, updated_at: null, completed_at: null,
  delivery: { total: 1, pending: 0, sent: 1, failed: 0, by_status: { accepted: 1 } },
};

const verifiedSender: NotificationSender = {
  id: "sender-1", email: "marketing@example.com", from_header: "marketing@example.com",
  reply_to: "marketing@example.com", is_default: false, verified_at: null,
};

beforeEach(() => {
  previewMock.mockReset();
  requestMock.mockReset();
  verifyMock.mockReset();
  smsMock.mockReset();
});

describe("NotificationComposer", () => {
  it("requires a current recipient preview before queuing", async () => {
    render(<NotificationComposer />);
    fireEvent.change(screen.getByLabelText("SMS message"), { target: { value: "Hello" } });
    fireEvent.click(screen.getByRole("button", { name: /queue sms/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/preview the current audience/i);
    expect(smsMock).not.toHaveBeenCalled();
  });

  it("previews a phone-filtered audience and sends with an idempotency key", async () => {
    previewMock.mockResolvedValue({ count: 1, max_audience: 100, allowed: true });
    smsMock.mockResolvedValue(broadcast);
    render(<NotificationComposer />);
    fireEvent.change(screen.getByLabelText("Audience type"), { target: { value: "selected" } });
    fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "+254712345678" } });
    fireEvent.click(screen.getByRole("button", { name: /preview recipients/i }));
    expect(await screen.findByText("1 reachable recipients")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("SMS message"), { target: { value: "Hello" } });
    fireEvent.click(screen.getByRole("button", { name: /queue sms/i }));

    await waitFor(() => expect(smsMock).toHaveBeenCalledTimes(1));
    expect(smsMock.mock.calls[0][0]).toEqual({
      message: "Hello", audience: { kind: "selected", phone: "+254712345678" },
    });
    expect(smsMock.mock.calls[0][1]).toMatch(/^[0-9a-f-]{36}$/);
    expect(await screen.findByText("Notification completed")).toBeInTheDocument();
  });

  it("verifies an additional sender with an OTP and selects it", async () => {
    requestMock.mockResolvedValue({
      ok: true, email: "marketing@example.com", expires_in_seconds: 300, debug_code: "123456",
    });
    verifyMock.mockResolvedValue(verifiedSender);
    render(<NotificationComposer />);
    fireEvent.click(screen.getByRole("button", { name: "Email" }));
    fireEvent.change(screen.getByPlaceholderText("marketing@example.com"), {
      target: { value: "marketing@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /send otp/i }));
    expect(await screen.findByText(/development verification code/i)).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("6-digit code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /verify sender/i }));

    await waitFor(() => expect(verifyMock).toHaveBeenCalledWith({
      email: "marketing@example.com", code: "123456",
    }));
    expect(await screen.findByLabelText("Sender used for this message")).toHaveValue("marketing@example.com");
  });
});
