"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { GoLink } from "@/components/app-gate";
import { Recap } from "@/components/recap";
import { RecapTools } from "@/components/recap-tools";
import { Button } from "@/components/ui/button";
import { Badge, Empty, Select } from "@/components/ui/field";
import { formatDate, localDate } from "@/domain/dates";
import { applyRecapEdits } from "@/domain/projection";
import { isOverdue } from "@/domain/rules";
import { useAdvisorNotes, useToday, useWorkspace } from "@/lib/data";
import { announce, saves } from "@/lib/saves";

export default function SessionRecordPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { w, repo, base, nameOf } = useWorkspace();
  const today = useToday();
  const [version, setVersion] = useState<number | null>(null);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const snapshot = w.snapshots.find((s) => s.id === sessionId);
  const notes = useAdvisorNotes(snapshot?.id)?.filter((n) => n.text.trim()) ?? [];
  if (!snapshot)
    return (
      <main className="mx-auto w-full max-w-3xl p-8">
        <Empty title="That session is not in this workspace"><GoLink className="underline" href={`${base}/history`}>Back to history</GoLink></Empty>
      </main>
    );
  const revisions = w.revisions.filter((r) => r.sessionId === sessionId);
  const shownNumber = version ?? revisions[0]?.number ?? 0;
  const edits = draft ?? revisions.find((r) => r.number === shownNumber)?.edits ?? {};
  const actions = w.actions.filter((a) => a.sessionId === sessionId && a.status !== "withdrawn");

  return (
    <main className="mx-auto w-full max-w-4xl space-y-5 px-5 py-6">
      <div className="no-print flex flex-wrap items-center gap-3">
        <GoLink href={`${base}/history`} className="mr-auto underline underline-offset-4">Back to history</GoLink>
        {draft ? (
          <>
            <Button variant="ghost" onClick={() => setDraft(null)}>Discard changes</Button>
            <Button
              variant="primary"
              onClick={async () => {
                const ok = await saves.perform(async () => {
                  await repo.addRecapRevision(sessionId, draft);
                  return true;
                });
                if (!ok) return;
                setDraft(null);
                setVersion(null);
                announce("Saved as a new revision. The original record is unchanged.");
              }}
            >
              Save revision
            </Button>
          </>
        ) : (
          <>
            {revisions.length > 0 && (
              <Select aria-label="Recap version" className="w-52" value={shownNumber} onChange={(e) => setVersion(Number(e.target.value))}>
                {revisions.map((r) => <option key={r.id} value={r.number}>Revision {r.number}, {formatDate(localDate(r.createdAt, w.team.settings.timeZone))}</option>)}
                <option value={0}>Original record</option>
              </Select>
            )}
            <Button onClick={() => setDraft({ ...edits })}>Edit wording</Button>
            <RecapTools recap={applyRecapEdits(snapshot.recap, edits)} />
          </>
        )}
      </div>
      <Recap base={snapshot.recap} edits={edits} onEdit={draft ? setDraft : undefined} />

      <section className="no-print mx-auto max-w-3xl space-y-3" aria-label="Follow-through">
        <h2 className="text-lg font-semibold">Where the actions stand today</h2>
        {actions.length === 0 && <p className="text-muted">No actions came from this session.</p>}
        <ul className="space-y-2">
          {actions.map((a) => (
            <li key={a.id}>
              <Badge tone={a.status === "done" ? "brand" : isOverdue(a, today) ? "alert" : "plain"}>{a.status === "done" ? "Completed" : isOverdue(a, today) ? "Overdue" : "Open"}</Badge>{" "}
              {a.description}, {nameOf(a.ownerId)}, due {formatDate(a.dueDate)}
            </li>
          ))}
        </ul>
        {notes.length > 0 && (
          <details className="rounded-xl border border-line bg-card p-4">
            <summary className="font-medium">Advisor-only notes ({notes.length})</summary>
            <p className="mt-2 text-sm text-muted">Never copied, printed or shown to the room.</p>
            {notes.map((n) => (
              <div key={n.id} className="mt-3">
                <p className="text-sm font-medium">{n.issueId ? w.issues.find((i) => i.id === n.issueId)?.title : "Whole session"}</p>
                <p className="whitespace-pre-wrap">{n.text}</p>
              </div>
            ))}
          </details>
        )}
      </section>
    </main>
  );
}
