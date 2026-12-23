"use client";

import { useState } from "react";
import { GoLink } from "@/components/app-gate";
import { Badge, Empty, Input } from "@/components/ui/field";
import { formatDate } from "@/domain/dates";
import { applyRecapEdits, recapToText } from "@/domain/projection";
import { useWorkspace } from "@/lib/data";

export default function HistoryPage() {
  const { w, base } = useWorkspace();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  // Searches shared recap text only. Advisor notes are never searched.
  const rows = w.snapshots
    .map((s) => {
      const latest = w.revisions.find((r) => r.sessionId === s.id);
      const recap = applyRecapEdits(s.recap, latest?.edits ?? {});
      return { s, recap, text: `${recapToText(recap)}\n${recapToText(s.recap)}` };
    })
    .filter((r) => !q || r.text.toLowerCase().includes(q))
    .sort((a, b) => b.s.finalizedAt - a.s.finalizedAt);

  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 px-5 py-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">History</h1>
        <Input aria-label="Search this team's sessions" placeholder="Search decisions, issues, people" className="w-72" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {rows.length === 0 ? (
        <Empty title={q ? "No session matches that search" : "No finished sessions yet"} />
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-card">
          {rows.map(({ s, recap }) => (
            <li key={s.id} className="px-5 py-4">
              <GoLink href={`${base}/history/${s.id}`} className="font-medium underline-offset-4 hover:underline">
                {formatDate(recap.date, "long")}, {recap.meetingName}
              </GoLink>
              <ul className="mt-2 space-y-1.5 text-[15px]">
                {recap.issues.map((i) => (
                  <li key={i.id}>
                    {i.realIssue.trim() || i.original} <Badge>{i.outcomeLabel}</Badge>
                    {i.decision && <span className="block text-muted">{i.decision}</span>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
