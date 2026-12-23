"use client";

import { Play } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AfterDecision } from "@/components/session/after";
import { ClockBar } from "@/components/session/clock-bar";
import type { LiveProps } from "@/components/session/context";
import { HelpPanel, ListPanel } from "@/components/session/panels";
import { Prioritize } from "@/components/session/prioritize";
import { StartSession } from "@/components/session/start";
import { Work } from "@/components/session/work";
import { WrapUp } from "@/components/session/wrapup";
import { Button } from "@/components/ui/button";
import { Card, Empty } from "@/components/ui/field";
import { formatDuration, formatRemaining, isRunning, elapsed, remaining } from "@/domain/clock";
import { formatDate } from "@/domain/dates";
import { buildAudienceView, type SharedSource } from "@/domain/projection";
import type { Session } from "@/domain/types";
import { cn } from "@/lib/cn";
import { useNow, useWorkspace } from "@/lib/data";
import { saves } from "@/lib/saves";

export default function SessionPage() {
  const { w } = useWorkspace();
  const session = w.sessions.find((s) => s.status === "active");
  // Ask before restarting a clock that was already stopped when this screen opened.
  const [heldId, setHeldId] = useState(() => (session && !isRunning(session.clock) && session.phase !== "wrapup" ? session.id : null));
  if (w.team.archivedAt) return <main className="p-8"><Empty title="This team is archived">Restore it from the home screen to run a session.</Empty></main>;
  if (!session) return <StartSession />;
  if (heldId === session.id && !isRunning(session.clock)) return <ResumeGate session={session} onOpen={() => setHeldId(null)} />;
  return <Live key={session.id} session={session} />;
}

function ResumeGate({ session, onOpen }: { session: Session; onOpen: () => void }) {
  const { w, repo } = useWorkspace();
  const now = useNow();
  const left = remaining(session.clock, now);
  const issue = w.issues.find((i) => i.id === session.currentIssueId);
  return (
    <main className="mx-auto w-full max-w-xl px-5 py-12">
      <Card className="space-y-4 p-7">
        <h1 className="text-2xl font-semibold">Pick up where you left off</h1>
        <p>
          {session.meetingName}, {formatDate(session.date)}, is paused with {formatDuration(elapsed(session.clock, now))} used and{" "}
          {left > 0 ? `${formatRemaining(left)} left` : `${formatDuration(left)} over time`}.
        </p>
        {issue && session.phase === "work" && <p>You were working on &quot;{issue.title}&quot;.</p>}
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" size="lg" onClick={() => void saves.perform(() => repo.resumeSession(session.id)).then(onOpen)}>
            <Play /> Resume {session.content.terms.block}
          </Button>
          <Button size="lg" onClick={onOpen}>Look without starting the clock</Button>
        </div>
      </Card>
    </main>
  );
}

function Live({ session }: { session: Session }) {
  const { w } = useWorkspace();
  const router = useRouter();
  const present = useSearchParams().get("present") === "1";
  // On a phone the panels stack, so they start closed and the issue comes first.
  const [wide] = useState(() => window.matchMedia("(min-width: 64rem)").matches);
  const [left, setLeft] = useState(wide);
  const [right, setRight] = useState(wide);
  const root = useRef<HTMLDivElement>(null);
  const source: SharedSource = { ...w, firmName: w.firm.name, session };
  const view = buildAudienceView(source);
  const work = w.sessionIssues.find((s) => s.sessionId === session.id && s.issueId === session.currentIssueId) ?? null;
  const props: LiveProps = { session, view, work, present };
  const wrapping = session.phase === "wrapup";

  // Move focus with the meeting so keyboard and screen reader users land in the right place.
  const place = `${session.phase}:${session.currentIssueId}:${session.lastDecisionId}`;
  const lastPlace = useRef(place);
  useEffect(() => {
    if (lastPlace.current === place) return;
    lastPlace.current = place;
    root.current?.querySelector<HTMLElement>("[data-phase-heading]")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [place]);

  return (
    <div ref={root} className="flex flex-1 flex-col" data-present={present}>
      <ClockBar {...props} onPresent={(on) => router.replace(on ? "?present=1" : "?", { scroll: false })} />
      <div className="flex flex-1 flex-col lg:flex-row">
        {!present && !wrapping && <ListPanel {...props} open={left} onToggle={() => setLeft(!left)} />}
        <main className={cn("min-w-0 flex-1 px-5 py-6", present && "px-8 py-10")}>
          {session.phase === "prioritize" && <Prioritize {...props} />}
          {session.phase === "work" && work && view.current && <Work {...props} work={work} current={view.current} />}
          {session.phase === "related" && <AfterDecision key={session.lastDecisionId} {...props} />}
          {wrapping && <WrapUp {...props} source={source} />}
        </main>
        {!present && !wrapping && <HelpPanel {...props} open={right} onToggle={() => setRight(!right)} />}
      </div>
    </div>
  );
}
