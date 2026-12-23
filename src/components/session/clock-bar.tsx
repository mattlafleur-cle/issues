"use client";

import { MonitorUp, Pause, Play, Plus, Timer } from "lucide-react";
import { useState } from "react";
import { SaveStatus } from "@/components/app-gate";
import { useQuickAdd } from "@/components/quick-add";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { clockState, formatDuration, formatRemaining, isRunning, issueElapsed, remaining, stageElapsed } from "@/domain/clock";
import { cn } from "@/lib/cn";
import { useNow, useWorkspace } from "@/lib/data";
import { announce, saves } from "@/lib/saves";
import type { LiveProps } from "./context";

export function ClockBar({ session, view, work, present, onPresent }: LiveProps & { onPresent: (on: boolean) => void }) {
  const { repo } = useWorkspace();
  const quickAdd = useQuickAdd();
  const now = useNow();
  const [adjusting, setAdjusting] = useState(false);
  const { clock, content } = session;
  const left = remaining(clock, now);
  const state = clockState(clock, now, content.timing.warningMin);
  const running = isRunning(clock);
  const wrapping = session.phase === "wrapup";
  const stage = content.stages.find((s) => s.key === work?.stage);
  const warning =
    state === "overtime" ? "Time is up. Keep going or wrap up." : state === "warning" ? `${content.timing.warningMin} minutes or less left` : "";

  return (
    <div className={cn("no-print sticky top-0 z-20 border-b border-line bg-card", state === "warning" && "bg-warn-soft", state === "overtime" && "bg-alert-soft")}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2">
        <div className="flex items-baseline gap-3" role="timer" aria-label={left > 0 ? "Time left in session" : "Overtime"}>
          <span data-testid="countdown" className={cn("text-4xl font-semibold tabular-nums", present && "text-5xl", state === "overtime" && "text-alert", !running && "text-muted")}>
            {formatRemaining(left)}
          </span>
          <span className="text-sm text-muted">{wrapping ? "clock stopped" : !running ? "paused" : left > 0 ? "left" : "over"}</span>
        </div>
        {work && session.phase === "work" && (
          <p className="text-sm tabular-nums">
            <span className="text-muted">This issue </span>
            <span data-testid="issue-time" className="font-medium">{formatDuration(issueElapsed(clock, work.issueId, now))}</span>
            <span className="ml-3 text-muted">{stage?.label} </span>
            <span className="font-medium">{formatDuration(stageElapsed(clock, work.issueId, work.stage, now))}</span>
          </p>
        )}
        <p role="status" className={cn("text-sm font-medium", state === "warning" ? "text-warn" : "text-alert")}>{!wrapping && warning}</p>
        {present && <p className="mx-auto text-lg font-medium">{view.clientName}, {view.teamName}</p>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {present && <SaveStatus />}
          {!wrapping && (
            <>
              <Button onClick={() => void saves.perform(() => (running ? repo.pauseSession(session.id) : repo.resumeSession(session.id)))}>
                {running ? <Pause /> : <Play />} {running ? "Pause" : "Resume"}
              </Button>
              <Button variant="ghost" onClick={() => void saves.perform(() => repo.addSessionTime(session.id, 5))}>+5 min</Button>
              <Button variant="ghost" size="icon" aria-label="Set time left" title="Set time left" onClick={() => setAdjusting(true)}><Timer /></Button>
            </>
          )}
          <Button data-quick-add aria-keyshortcuts="n" title="Add an issue (press N)" onClick={() => quickAdd({ kind: "issue", sessionId: session.id })}>
            <Plus /> Issue
          </Button>
          <Button variant={present ? "soft" : "ghost"} aria-pressed={present} onClick={() => onPresent(!present)}>
            <MonitorUp /> {present ? "Exit presentation" : "Present"}
          </Button>
          {!wrapping && (
            <Button
              variant={state === "overtime" ? "primary" : "outline"}
              onClick={async () => {
                if (await saves.flush()) await saves.perform(() => repo.setPhase(session.id, "wrapup"));
              }}
            >
              Wrap up
            </Button>
          )}
        </div>
      </div>
      <Dialog open={adjusting} onOpenChange={setAdjusting} title="Set time left">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const minutes = Number(new FormData(e.currentTarget).get("minutes"));
            await saves.perform(() => repo.setSessionRemaining(session.id, minutes));
            setAdjusting(false);
            announce(`${minutes} minutes left.`);
          }}
        >
          <Field id="time-left" label="Minutes left" hint="Time already spent is not changed.">
            {(a) => <Input {...a} name="minutes" type="number" min={0} max={600} required defaultValue={Math.max(0, Math.ceil(left / 60_000))} />}
          </Field>
          <div className="flex justify-end"><Button type="submit" variant="primary">Set time</Button></div>
        </form>
      </Dialog>
    </div>
  );
}
