"use client";

import { formatDate, localDate } from "@/domain/dates";
import type { InboxItem } from "@/domain/types";
import { useWorkspace } from "@/lib/data";

/** Submissions word for word, with who sent them and when. For the facilitator only. */
export function Received({ items }: { items: InboxItem[] }) {
  const { w, nameOf } = useWorkspace();
  return (
    <ul className="space-y-2">
      {items.map((i) => (
        <li key={i.id} className="rounded-lg bg-paper px-3 py-2">
          <p className="break-words whitespace-pre-wrap">{i.text}</p>
          <p className="text-sm text-muted">
            {i.senderName || nameOf(i.submitterId) || "No name given"}, {formatDate(localDate(i.receivedAt, w.team.settings.timeZone))}
          </p>
        </li>
      ))}
    </ul>
  );
}
