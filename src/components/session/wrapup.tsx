"use client";

import { useState } from "react";
import { useGo } from "@/components/app-gate";
import { Recap } from "@/components/recap";
import { RecapTools } from "@/components/recap-tools";
import { Button } from "@/components/ui/button";
import { applyRecapEdits, buildSharedRecap, type SharedSource } from "@/domain/projection";
import { CloseMeeting } from "./close-meeting";
import { useNow, useWorkspace } from "@/lib/data";
import { saves } from "@/lib/saves";
import type { LiveProps } from "./context";

export function WrapUp({ session, work, present, source }: LiveProps & { source: SharedSource }) {
  const { repo, base } = useWorkspace();
  const go = useGo();
  const now = useNow();
  const key = `recap:${session.id}`;
  const [edits, setEdits] = useState<Record<string, string>>(() => saves.latest(key, session.recapEdits));
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const recap = buildSharedRecap(source, now);
  const unfinished = work && !work.outcome;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="no-print flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 tabIndex={-1} data-phase-heading className="text-2xl font-semibold">Review the recap</h1>
          <p className="text-muted">
            {unfinished ? "The last issue has no outcome yet, so it stays open. " : ""}Advisor notes and individual ratings are never included.
          </p>
        </div>
        <Button onClick={() => void saves.perform(() => repo.setPhase(session.id, unfinished ? "work" : "prioritize"))}>Back to the meeting</Button>
        {!present && <Button aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? "Done editing" : "Edit wording"}</Button>}
        <RecapTools recap={applyRecapEdits(recap, edits)} />
        <Button
          variant="primary"
          disabled={busy}
          onClick={async () => {
            if (busy) return;
            setBusy(true);
            if (await saves.flush()) {
              const done = await saves.perform(() => repo.finalize(session.id));
              if (done) return void go(`${base}/history/${session.id}`);
            }
            setBusy(false);
          }}
        >
          Finish and save record
        </Button>
      </div>
      {!present && <CloseMeeting session={session} />}
      <Recap
        editMessages={false}
        base={recap}
        edits={edits}
        onEdit={
          editing && !present
            ? (next) => {
                setEdits(next);
                saves.schedule(key, next, session.recapEdits, () => repo.updateSession(session.id, { recapEdits: next }));
              }
            : undefined
        }
      />
    </div>
  );
}
