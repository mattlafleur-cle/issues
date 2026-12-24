import { newClock } from "@/domain/clock";
import { addDays, localDate } from "@/domain/dates";
import { buildSharedRecap } from "@/domain/projection";
import { newDraft } from "@/domain/rules";
import type {
  Action,
  ActionStatus,
  Client,
  Decision,
  Issue,
  Person,
  Playbook,
  Session,
  SessionIssue,
  Team,
} from "@/domain/types";
import { FIRM, shippedPlaybooks } from "@/config/playbooks";
import type { Tx } from "./adapter";

/* Every organization and person below is invented. */

interface SeedIssue {
  title: string;
  by?: number;
  days: number;
  horizon?: "long";
  source?: string;
  context?: string;
  category?: string;
  tags?: string[];
  relatedTo?: number;
}

interface SeedSubmission {
  text: string;
  /** Roster position, or a name that is not on the roster. */
  from: number | string;
  hours: number;
  source?: string;
}

interface SeedTeam {
  id: string;
  client: string;
  name: string;
  playbook: string;
  meetingName: string;
  facilitator: string;
  timeZone: string;
  tweak?: (p: Playbook["content"]) => void;
  people: [name: string, role: string][];
  issues: SeedIssue[];
  inbox?: SeedSubmission[];
  /** One earlier meeting, ago days before today. */
  prior: {
    ago: number;
    minutes: number;
    /** Scores in roster order. */
    ratings: [score: number, reason?: string][];
    messages?: string;
    worked: {
      title: string;
      real: string;
      by: number;
      decision: string;
      communication?: string;
      actions: { text: string; owner: number; due: number; status: ActionStatus }[];
    }[];
  };
}

const CLIENTS = [
  { id: "demo-harbor", name: "Harbor Concierge Care" },
  { id: "demo-summit", name: "Summit Fabrication" },
];

const TEAMS: SeedTeam[] = [
  {
    id: "demo-harbor-leadership",
    client: "demo-harbor",
    name: "Leadership Team",
    playbook: "pb-weekly-55",
    meetingName: "Weekly leadership IDS",
    facilitator: "Maple Creek advisor",
    timeZone: "America/New_York",
    people: [
      ["Renee Alvarado", "Executive Director"],
      ["Marcus Bell", "Director of Operations"],
      ["Priya Nair", "Clinical Lead"],
      ["Tom Okafor", "People and Training"],
      ["Dana Whitlock", "Client Relations"],
    ],
    issues: [
      {
        title: "New hires get conflicting onboarding instructions",
        by: 2,
        days: 9,
        source: "Team feedback",
        category: "People",
        context: "The home visit team and the office team each hand out their own first-week list.",
        tags: ["onboarding"],
      },
      { title: "Mentor check-ins are being skipped", by: 3, days: 8, source: "Missed commitment", category: "People", tags: ["onboarding"], relatedTo: 0 },
      { title: "We cannot onboard more than two people a month", by: 1, days: 20, source: "Metric", category: "Capacity" },
      { title: "Unclear who can approve schedule exceptions", by: 4, days: 16, category: "Decision rights" },
      { title: "Weekend shifts are covered at the last minute", by: 1, days: 13, source: "Metric", category: "Staffing" },
      { title: "Mentoring looks different from one mentor to the next", by: 3, days: 12, category: "People", tags: ["mentoring"] },
      { title: "The family update call is often missed", by: 4, days: 5, source: "Missed commitment", category: "Service" },
      { title: "Two supervisors give different instructions on visit notes", by: 2, days: 4, source: "Team feedback" },
      { title: "Referral partners do not know whom to call", by: 4, days: 3, source: "Opportunity", category: "Growth" },
      { title: "Supply orders arrive without a named approver", by: 1, days: 2, category: "Operations" },
      { title: "Referral growth depends on one relationship", by: 0, days: 30, horizon: "long", source: "Opportunity", category: "Growth" },
      { title: "We have no plan for a second service area", by: 0, days: 28, horizon: "long", source: "Quarterly priority" },
    ],
    inbox: [
      { text: "Tablets keep dying in the middle of a visit", from: 1, hours: 70, source: "Team feedback" },
      { text: "Three visits started late this week, all on Tuesday", from: 2, hours: 52, source: "Metric" },
      { text: "dead tablets AGAIN. Second time this week I had to write my notes on paper.", from: "Jo Pruitt", hours: 46 },
      { text: "Can we talk about who covers the front desk at lunch?", from: 4, hours: 27 },
      { text: "The field team still uses the old mileage form", from: 3, hours: 6, source: "Missed commitment" },
    ],
    prior: {
      ago: 7,
      minutes: 52,
      ratings: [[9], [8], [7, "We started ten minutes late."], [9], [8]],
      messages: "The evening lead now answers the main line after 4:45 pm.",
      worked: [
        {
          title: "Phones go unanswered after 5 pm",
          real: "No one is assigned to the phone between the office closing and the evening shift.",
          by: 4,
          decision: "The evening lead carries the main line from 4:45 pm until the overnight handoff.",
          communication: "Tell all shift leads before Friday.",
          actions: [
            { text: "Update the evening lead checklist with the phone handoff", owner: 1, due: 0, status: "done" },
            { text: "Review missed-call counts and report the change", owner: 4, due: -1, status: "open" },
          ],
        },
        {
          title: "Exit interviews are not reaching leadership",
          real: "Exit interview themes have no owner after they are written up.",
          by: 3,
          decision: "Tom brings a one-page summary of themes to the first meeting of each month.",
          actions: [{ text: "Draft the first one-page summary", owner: 3, due: 4, status: "open" }],
        },
      ],
    },
  },
  {
    id: "demo-harbor-operations",
    client: "demo-harbor",
    name: "Field Operations Team",
    playbook: "pb-weekly-60",
    meetingName: "Operations IDS",
    facilitator: "Marcus Bell",
    timeZone: "America/New_York",
    tweak: (c) => {
      c.prioritize.optionalPrompt = "What would make next week's visits run more smoothly?";
      c.timing.actionDueDays = 5;
    },
    people: [
      ["Marcus Bell", "Director of Operations"],
      ["Lena Fischer", "Scheduling Lead"],
      ["Andre Coleman", "Field Supervisor"],
    ],
    issues: [
      { title: "Route changes reach field staff too late", by: 2, days: 6, source: "Team feedback" },
      { title: "Tablets are not charged at shift change", by: 1, days: 4 },
      { title: "Travel time is not built into the schedule", by: 1, days: 15, horizon: "long" },
    ],
    prior: {
      ago: 6,
      minutes: 58,
      ratings: [[8], [9], [8]],
      worked: [
        {
          title: "Open shifts are posted in three places",
          real: "We never chose one official place to post open shifts.",
          by: 1,
          decision: "Open shifts are posted on the scheduling board only.",
          actions: [
            { text: "Remove the paper sign-up sheets", owner: 2, due: -2, status: "done" },
            { text: "Post the new rule in the break room", owner: 1, due: 1, status: "open" },
          ],
        },
      ],
    },
  },
  {
    id: "demo-summit-leadership",
    client: "demo-summit",
    name: "Plant Leadership",
    playbook: "pb-weekly-60",
    meetingName: "Plant leadership IDS",
    facilitator: "Maple Creek advisor",
    timeZone: "America/Chicago",
    tweak: (c) => {
      c.stages[0]!.prompts = ["Where on the floor does this start?", ...c.stages[0]!.prompts];
    },
    people: [
      ["Gail Novak", "Plant Manager"],
      ["Hector Ruiz", "Production Supervisor"],
      ["Simone Clarke", "Quality Lead"],
      ["Wes Tanaka", "Estimating"],
    ],
    issues: [
      { title: "Rework on powder-coated parts is climbing", by: 2, days: 10, source: "Metric", category: "Quality" },
      { title: "Quotes go out without a material check", by: 1, days: 8, category: "Estimating" },
      { title: "Second shift starts without a handoff", by: 1, days: 5, source: "Team feedback" },
      { title: "The laser cutter is a single point of failure", by: 0, days: 25, horizon: "long", category: "Equipment" },
    ],
    inbox: [
      { text: "Paint line stopped twice waiting on parts", from: 1, hours: 30, source: "Metric" },
      { text: "New estimator needs access to the pricing sheet", from: 3, hours: 9 },
    ],
    prior: {
      ago: 8,
      minutes: 61,
      ratings: [[8], [6, "We spent too long on updates before solving anything."], [8], [9]],
      worked: [
        {
          title: "Rush orders keep bumping scheduled jobs",
          real: "Anyone can promise a rush date without checking capacity.",
          by: 1,
          decision: "Only Gail can commit to a rush date, after checking the week's load.",
          communication: "Tell the sales team and customer service.",
          actions: [
            { text: "Send the rush-order rule to sales", owner: 0, due: -5, status: "done" },
            { text: "List the jobs bumped last month and what each one cost", owner: 3, due: -2, status: "open" },
          ],
        },
      ],
    },
  },
];

export const demoTeamIds = TEAMS.map((t) => t.id);

export async function writeDemo(tx: Tx, now: number) {
  const day = 86_400_000;
  const playbooks = shippedPlaybooks(now);
  for (const c of CLIENTS) {
    const client: Client = { ...c, firmId: FIRM.id, demo: true, createdAt: now - 60 * day };
    await tx.put("clients", client);
  }

  for (const t of TEAMS) {
    const scope = { clientId: t.client, teamId: t.id };
    const client: Client = { ...CLIENTS.find((c) => c.id === t.client)!, firmId: FIRM.id, demo: true, createdAt: 0 };
    const playbook = playbooks.find((p) => p.id === t.playbook)!;
    const content = structuredClone(playbook.content);
    t.tweak?.(content);
    const source = { playbookId: playbook.id, name: playbook.name, version: playbook.version };
    const team: Team = {
      id: t.id,
      clientId: t.client,
      name: t.name,
      demo: true,
      createdAt: now - 60 * day,
      archivedAt: null,
      settings: { meetingName: t.meetingName, facilitator: t.facilitator, timeZone: t.timeZone, source, content },
    };
    await tx.add("teams", team);

    const people: Person[] = t.people.map(([name, role], n) => ({
      ...scope,
      id: `${t.id}-p${n}`,
      name,
      role,
      active: true,
      createdAt: now - 60 * day + n,
    }));
    const blank = (id: string, title: string, by: number | undefined, createdAt: number, order: number): Issue => ({
      ...scope,
      id,
      title,
      originalTitle: title,
      realIssue: "",
      horizon: "near",
      status: "open",
      order,
      context: "",
      desiredOutcome: "",
      source: "",
      category: "",
      tags: [],
      submitterId: by === undefined ? null : people[by]!.id,
      ownerId: null,
      date: null,
      followUp: null,
      closedReason: "",
      resolvedByDecisionId: null,
      createdAt,
      closedAt: null,
      createdInSessionId: null,
    });

    const issues = t.issues.map((i, n) => ({
      ...blank(`${t.id}-i${n}`, i.title, i.by, now - i.days * day, n + 1),
      horizon: i.horizon ?? ("near" as const),
      source: i.source ?? "",
      context: i.context ?? "",
      category: i.category ?? "",
      tags: i.tags ?? [],
    }));
    for (const [n, i] of t.issues.entries())
      if (i.relatedTo !== undefined)
        await tx.add("relationships", {
          ...scope,
          id: `${t.id}-r${n}`,
          kind: "related",
          fromId: issues[i.relatedTo]!.id,
          toId: issues[n]!.id,
          createdAt: now - i.days * day,
        });

    const start = now - t.prior.ago * day;
    const today = localDate(now, t.timeZone);
    const sessionId = `${t.id}-s1`;
    const end = start + t.prior.minutes * 60_000;
    const session: Session = {
      ...scope,
      id: sessionId,
      status: "finalized",
      meetingName: t.meetingName,
      date: localDate(start, t.timeZone),
      facilitator: t.facilitator,
      scribeId: people.at(-1)!.id,
      attendeeIds: people.map((p) => p.id),
      source,
      content,
      phase: "wrapup",
      round: 1,
      priorities: [null, null, null],
      currentIssueId: null,
      lastDecisionId: null,
      clock: { ...newClock(content.timing.durationMin, start), accumulatedMs: end - start, runningSince: null },
      recapEdits: {},
      ratings: Object.fromEntries(t.prior.ratings.map(([score, reason], n) => [people[n]!.id, { score, reason: reason ?? "" }])),
      messages: t.prior.messages ?? "",
      createdAt: start,
      finalizedAt: end,
    };
    const worked: SessionIssue[] = [];
    const decisions: Decision[] = [];
    const actions: Action[] = [];
    for (const [n, w] of t.prior.worked.entries()) {
      const issueId = `${t.id}-done${n}`;
      const decisionId = `${t.id}-d${n}`;
      issues.push({
        ...blank(issueId, w.title, w.by, start - 10 * day, 100 + n),
        source: "",
        context: "",
        category: "",
        tags: [],
        horizon: "near",
        realIssue: w.real,
        status: "solved",
        closedAt: start + (n + 1) * 60_000,
      });
      worked.push({
        ...scope,
        id: `${sessionId}:${issueId}`,
        sessionId,
        issueId,
        originalTitle: w.title,
        title: w.title,
        raisedBy: people[w.by]!.name,
        realIssue: w.real,
        need: "",
        sharedNotes: "",
        stage: "solve",
        draft: newDraft(decisionId),
        outcome: "solved_actions",
        decisionId,
        openedAt: start + n * 60_000,
      });
      decisions.push({
        ...scope,
        id: decisionId,
        sessionId,
        issueId,
        outcome: "solved_actions",
        text: w.decision,
        communication: w.communication ?? "",
        followUp: null,
        otherDecisionId: null,
        withdrawnAt: null,
        createdAt: start + (n + 1) * 60_000,
      });
      for (const [k, a] of w.actions.entries())
        actions.push({
          ...scope,
          id: `${decisionId}:a${k}`,
          sessionId,
          issueId,
          decisionId,
          description: a.text,
          ownerId: people[a.owner]!.id,
          dueDate: addDays(today, a.due),
          status: a.status,
          createdAt: start + (n + 1) * 60_000 + k,
          completedAt: a.status === "done" ? now - day : null,
        });
    }

    for (const p of people) await tx.add("people", p);
    for (const i of issues) await tx.add("issues", i);
    for (const [n, s] of (t.inbox ?? []).entries())
      await tx.add("inbox", {
        ...scope,
        id: `${t.id}-in${n}`,
        text: s.text,
        title: s.text,
        senderName: typeof s.from === "string" ? s.from : people[s.from]!.name,
        submitterId: typeof s.from === "string" ? null : people[s.from]!.id,
        source: s.source ?? "",
        horizon: "near",
        status: "waiting",
        order: n + 1,
        receivedAt: now - s.hours * 3_600_000,
        handledAt: null,
        handledNote: "",
        intoItemId: null,
        issueId: null,
      });
    for (const w of worked) await tx.add("sessionIssues", w);
    for (const d of decisions) await tx.add("decisions", d);
    for (const a of actions) await tx.add("actions", a);
    await tx.add("sessions", session);
    const recap = buildSharedRecap(
      {
        firmName: FIRM.name,
        client,
        team,
        session,
        sessionIssues: worked,
        // Only what was already on the list that day.
        issues: issues.filter((i) => i.createdAt < start),
        people,
        decisions,
        actions,
      },
      end,
    );
    await tx.add("snapshots", { ...scope, id: sessionId, recap, content, source, finalizedAt: end });
  }
}
