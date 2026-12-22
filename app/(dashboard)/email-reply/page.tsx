import type { Metadata } from "next";
import Link from "next/link";

import { EmailComposer } from "@/components/email/email-composer";

export const metadata: Metadata = { title: "Email Reply" };

export default function EmailReplyPage() {
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Link href="/notifications" className="focus-ring text-xs font-semibold text-[#a895ff] hover:text-white">
          Bulk email and verified senders →
        </Link>
      </div>
      <EmailComposer />
    </div>
  );
}
