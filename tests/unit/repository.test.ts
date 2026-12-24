import "fake-indexeddb/auto";
import { openDB } from "idb";
import { beforeEach, describe, expect, it } from "vitest";
import { elapsed } from "@/domain/clock";
import { buildAudienceView, buildSharedRecap, recapToText } from "@/domain/projection";
import type { OutcomeKind, SolveDraft } from "@/domain/types";
import { ALL_TABLES, SCOPED_TABLES } from "@/storage/adapter";
import { parseBackup } from "@/storage/backup";
import { createIdbAdapter } from "@/storage/idb";
import { createRepository, type Repository, type TeamRepository } from "@/storage/repository";

const MIN = 60_000;
let clock: number;
let repo: Repository;
let adapter: ReturnType<typeof createIdbAdapter>;
let dbCount = 0;

beforeEach(async () => {
  clock = Date.parse("2026-01-28T15:00:00Z");
  adapter = createIdbAdapter(`test-${dbCount++}`);
  repo = createRepository(adapter, { now: () => clock });
  await repo.prepare();
});

async function newTeam(clientName: string, playbookId = "pb-weekly-55") {
  const { client, team } = await repo.createClient({
    clientName,
    teamName: "Leaders",
    playbookId,
    roster: ["Ana", "Ben"],
    timeZone: "America/New_York",
  });
  const t = repo.team(client.id, team.id);
  return { t, client, team, people: (await t.load()).people };
}

async function start(t: TeamRepository, extra = {}) {
  const w = await t.load();
  return t.startSession({
    meetingName: "Weekly IDS",
    date: "2026-01-28",
    facilitator: "Advisor",
    scribeId: null,
    attendeeIds: w.people.map((p) => p.id),
    durationMin: w.team.settings.content.timing.durationMin,
    ...extra,
  });
}

const work = async (t: TeamRepository, sessionId: string, issueId: string) =>
  (await t.load()).sessionIssues.find((s) => s.id === `${sessionId}:${issueId}`)!;

async function draftFor(t: TeamRepository, sessionId: string, issueId: string, outcome: OutcomeKind, patch: Partial<SolveDraft> = {}) {
  return { ...(await work(t, sessionId, issueId)).draft, outcome, ...patch };
}

const act = (key: string, ownerId: string, dueDate = "2026-02-04") => ({ key, description: `Do ${key}`, ownerId, dueDate });

describe("backup", () => {
  async function filled(name: string) {
    const made = await newTeam(name);
    const a = await made.t.addIssue({ title: "a" });
    await made.t.receiveInbox([{ text: "raw" }]);
    const s = await start(made.t);
    await made.t.focusIssue(s.id, a.id);
    await made.t.saveAdvisorNote(s.id, a.id, "note");
    return { ...made, session: s };
  }
  const file = async (t: TeamRepository) => parseBackup(JSON.stringify(await t.backup()));

  it("restores everything into an empty browser, with the clock stopped at the backup", async () => {
    const { t, client, team, session } = await filled("A");
    clock += 5 * MIN;
    const backup = await file(t);
    const before = await t.load();
    const other = createRepository(createIdbAdapter(`test-${dbCount++}`), { now: () => clock });
    await other.prepare();
    clock += 9999 * MIN;
    await other.restoreTeam(backup, { replace: false });
    const back = other.team(client.id, team.id);
    const after = await back.load();
    expect({ ...after, sessions: [] }).toEqual({ ...before, sessions: [] });
    expect(after.sessions[0]!.clock.runningSince).toBeNull();
    expect(elapsed(after.sessions[0]!.clock, clock)).toBe(5 * MIN);
    expect((await back.inbox()).items).toHaveLength(1);
    expect((await back.advisorNotes(session.id))[0]!.text).toBe("note");
  });

  it("replaces only the same team, and only when told to", async () => {
    const a = await filled("A");
    const b = await filled("B");
    const backup = await file(a.t);
    await a.t.addIssue({ title: "later" });
    const untouched = await b.t.backup();
    await expect(repo.restoreTeam(backup, { replace: false })).rejects.toThrow(/already here/);
    expect((await a.t.load()).issues).toHaveLength(2);
    await repo.restoreTeam(backup, { replace: true });
    await repo.restoreTeam(backup, { replace: true });
    expect((await a.t.load()).issues.map((i) => i.title)).toEqual(["a"]);
    expect(await b.t.backup()).toEqual(untouched);
  });

  it("refuses damaged files and anything reaching into another team", async () => {
    const a = await filled("A");
    const b = await filled("B");
    const good = JSON.stringify(await a.t.backup());
    const bent = (fn: (x: ReturnType<typeof parseBackup>) => void) => {
      const x = JSON.parse(good);
      fn(x);
      return JSON.stringify(x);
    };
    for (const bad of [
      "hello",
      "{}",
      good.slice(0, -20),
      bent((x) => (x.version = 99)),
      bent((x) => delete (x.tables as Partial<typeof x.tables>).inbox),
      bent((x) => (x.tables.issues[0]!.teamId = b.team.id)),
      bent((x) => (x.team.clientId = b.client.id)),
      bent((x) => x.tables.issues.push(x.tables.issues[0]!)),
    ])
      expect(() => parseBackup(bad)).toThrow(/backup/);

    const before = [await a.t.backup(), await b.t.backup()];
    const theirs = (await b.t.load()).issues[0]!.id;
    await expect(repo.restoreTeam(parseBackup(bent((x) => (x.tables.issues[0]!.id = theirs))), { replace: true })).rejects.toThrow(/not available/);
    await expect(repo.restoreTeam(parseBackup(bent((x) => (x.team.settings.timeZone = "Nowhere"))), { replace: true })).rejects.toThrow(/damaged/);
    expect([await a.t.backup(), await b.t.backup()]).toEqual(before);
  });
});

describe("inbox", () => {
  const items = async (t: TeamRepository) => (await t.inbox()).items.sort((a, b) => a.order - b.order);

  it("holds submissions off the list until they are added, once", async () => {
    const { t, people } = await newTeam("A");
    await t.receiveInbox([{ text: "tablets DEAD again", senderName: " ana ", source: "Metric" }, { text: "Other", senderName: "Stranger" }]);
    const [one, two] = await items(t);
    expect(one).toMatchObject({ submitterId: people[0]!.id, status: "waiting" });
    expect(two).toMatchObject({ submitterId: null, senderName: "Stranger" });
    expect((await t.load()).issues).toEqual([]);

    await t.updateInbox(one!.id, { title: "Tablets lose charge" });
    expect(await t.acceptInbox([one!.id, one!.id])).toBe(1);
    expect(await t.acceptInbox([one!.id])).toBe(0);
    const { issues } = await t.load();
    expect(issues).toHaveLength(1);
    // The raw words stay in the inbox. Original issue wording reaches the recap.
    expect(issues[0]).toMatchObject({ title: "Tablets lose charge", originalTitle: "Tablets lose charge", source: "Metric", submitterId: people[0]!.id });
    expect((await items(t))[0]!.text).toBe("tablets DEAD again");
    await expect(t.updateInbox(one!.id, { title: "x" })).rejects.toThrow(/already been handled/);
  });

  it("combines without losing anyone's words, then undoes it", async () => {
    const { t } = await newTeam("A");
    await t.receiveInbox([{ text: "a" }, { text: "b" }, { text: "c" }, { text: "d" }]);
    const [a, b, c, d] = await items(t);
    await t.combineInbox([a!.id, b!.id], { itemId: b!.id });
    await t.combineInbox([b!.id], { itemId: c!.id });
    expect((await items(t)).map((i) => i.intoItemId)).toEqual([c!.id, c!.id, null, null]);
    await t.acceptInbox([c!.id]);
    const issue = (await t.load()).issues[0]!;
    await t.combineInbox([d!.id], { issueId: issue.id });
    expect((await items(t)).every((i) => i.issueId === issue.id)).toBe(true);
    expect((await t.load()).issues).toHaveLength(1);

    await t.returnToInbox(a!.id);
    await t.returnToInbox(c!.id);
    expect((await t.load()).issues[0]!.status).toBe("archived");
    expect((await items(t)).map((i) => [i.status, i.intoItemId, i.issueId])).toEqual([
      ["waiting", null, null],
      ["combined", c!.id, null],
      ["waiting", null, null],
      ["combined", c!.id, null],
    ]);
  });

  it("will not pull back an issue a meeting has used", async () => {
    const { t } = await newTeam("A");
    await t.receiveInbox([{ text: "a" }]);
    const id = (await items(t))[0]!.id;
    await t.acceptInbox([id]);
    const s = await start(t);
    await t.focusIssue(s.id, (await t.load()).issues[0]!.id);
    await expect(t.returnToInbox(id)).rejects.toThrow(/already used/);
  });

  it("sends only within the client and refuses every foreign id", async () => {
    const a = await newTeam("A");
    const b = await newTeam("B");
    const sibling = await repo.addTeam(a.client.id, "Second", "pb-weekly-60", "UTC");
    const s = repo.team(a.client.id, sibling.id);
    for (const t of [a.t, b.t, s]) await t.receiveInbox([{ text: "x", senderName: "Ana" }, { text: "y" }]);
    const [mine, part] = await items(a.t);
    const foreign = [(await items(b.t))[0]!.id, (await items(s))[0]!.id];
    const issueB = await b.t.addIssue({ title: "B" });
    const attempts = [
      ...foreign.flatMap((id) => [
        () => a.t.updateInbox(id, { title: "x" }),
        () => a.t.reorderInbox([mine!.id, id]),
        () => a.t.acceptInbox([mine!.id, id]),
        () => a.t.combineInbox([mine!.id], { itemId: id }),
        () => a.t.combineInbox([id], { itemId: mine!.id }),
        () => a.t.setInboxAside([id], true),
        () => a.t.dismissInbox([id]),
        () => a.t.sendInbox([id], sibling.id),
        () => a.t.returnToInbox(id),
      ]),
      () => a.t.combineInbox([mine!.id], { issueId: issueB.id }),
      () => a.t.updateInbox(mine!.id, { submitterId: b.people[0]!.id }),
      () => a.t.sendInbox([mine!.id], b.team.id),
      () => a.t.sendInbox([mine!.id], a.team.id),
      () => repo.team(b.client.id, a.team.id).inbox(),
      () => repo.team(b.client.id, a.team.id).receiveInbox([{ text: "x" }]),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toThrow(/not available in this workspace/);
    expect((await a.t.load()).issues).toEqual([]);
    expect((await a.t.inbox()).otherTeams).toEqual([{ id: sibling.id, name: "Second" }]);

    await a.t.combineInbox([part!.id], { itemId: mine!.id });
    expect(await a.t.sendInbox([mine!.id], sibling.id)).toBe(2);
    expect(await a.t.sendInbox([mine!.id], sibling.id)).toBe(0);
    const arrived = (await items(s)).slice(2);
    expect(arrived.map((i) => i.text)).toEqual(["x", "y"]);
    // The name travels. The first team's person record does not.
    expect(arrived[0]).toMatchObject({ senderName: "Ana", submitterId: null, status: "waiting", receivedAt: mine!.receivedAt });
    await expect(a.t.returnToInbox(mine!.id)).rejects.toThrow(/other team/);
  });

  it("keeps raw submissions out of the workspace and every shared view", async () => {
    const { t } = await newTeam("A");
    await t.receiveInbox([{ text: "PRIVATE-RAW", senderName: "PRIVATE-NAME" }]);
    const id = (await items(t))[0]!.id;
    await t.updateInbox(id, { title: "Clean wording" });
    await t.acceptInbox([id]);
    const s = await start(t);
    await t.focusIssue(s.id, (await t.load()).issues[0]!.id);
    expect(JSON.stringify(await t.load())).not.toContain("PRIVATE");
    expect(JSON.stringify(await t.finalize(s.id))).not.toContain("PRIVATE");
  });
});

describe("reuse and isolation", () => {
  it("starts a client with structure only and keeps its changes to itself", async () => {
    const { client, team } = await repo.createClient({ clientName: "New", teamName: "One", playbookId: "pb-weekly-55", timeZone: "UTC" });
    const t = repo.team(client.id, team.id);
    const w = await t.load();
    for (const key of ["people", "issues", "sessions", "decisions", "actions", "relationships"] as const) expect(w[key]).toEqual([]);
    const other = await newTeam("Other");
    const content = structuredClone(w.team.settings.content);
    content.stages[0]!.prompts = ["Only here"];
    await t.updateSettings({ content });
    const home = await repo.home();
    expect(JSON.stringify(home.playbooks)).not.toContain("Only here");
    expect(JSON.stringify(await other.t.load())).not.toContain("Only here");
  });

  it("applies a newer playbook only on request and only to future sessions", async () => {
    const copy = await repo.duplicatePlaybook("pb-weekly-55");
    const { t } = await newTeam("A", copy.id);
    const session = await start(t);
    const content = structuredClone(copy.content);
    content.prioritize.question = "Changed?";
    await repo.updatePlaybook(copy.id, { content });
    expect((await t.load()).team.settings.content.prioritize.question).not.toBe("Changed?");
    await t.applyPlaybook(copy.id);
    const w = await t.load();
    expect(w.team.settings.content.prioritize.question).toBe("Changed?");
    expect(w.team.settings.source.version).toBe(2);
    expect(w.sessions.find((s) => s.id === session.id)!.content.prioritize.question).not.toBe("Changed?");
  });

  it("protects shipped playbooks", async () => {
    await expect(repo.updatePlaybook("pb-weekly-55", { name: "X" })).rejects.toThrow(/Duplicate/);
  });

  it("rejects every kind of reference that crosses a client or a team", async () => {
    const a = await newTeam("A");
    const b = await newTeam("B");
    const sibling = await repo.addTeam(a.client.id, "Second", "pb-weekly-60", "UTC");
    const s = repo.team(a.client.id, sibling.id);
    const issueA = await a.t.addIssue({ title: "A issue" });
    const issueB = await b.t.addIssue({ title: "B issue" });
    const issueS = await s.addIssue({ title: "Sibling issue" });
    const session = await start(a.t);
    const denied = [
      () => a.t.linkIssues(issueA.id, issueB.id),
      () => a.t.linkIssues(issueB.id, issueA.id),
      () => a.t.linkIssues(issueA.id, issueS.id),
      () => a.t.updateIssue(issueB.id, { title: "x" }),
      () => a.t.addIssue({ title: "x", submitterId: b.people[0]!.id }),
      () => a.t.addIssue({ title: "x" }, { linkTo: issueB.id }),
      () => a.t.setPriorities(session.id, [issueB.id, null, null]),
      () => a.t.focusIssue(session.id, issueS.id),
      () => a.t.reorderIssues([issueA.id, issueB.id]),
      () => b.t.pauseSession(session.id),
      () => b.t.advisorNotes(session.id),
      () => b.t.finalize(session.id),
      () => a.t.updateSession(session.id, { attendeeIds: [b.people[0]!.id] }),
      () => a.t.rateMeeting(session.id, b.people[0]!.id, { score: 9 }),
      () => b.t.rateMeeting(session.id, b.people[0]!.id, { score: 9 }),
      () => repo.team(b.client.id, a.team.id).load(),
      () => repo.team(a.client.id, b.team.id).load(),
    ];
    for (const attempt of denied) await expect(attempt()).rejects.toThrow(/not available in this workspace/);
    // The failed add rolled back completely.
    expect((await a.t.load()).issues.map((i) => i.title)).toEqual(["A issue"]);
  });

  it("does not accept an action owner from another team", async () => {
    const a = await newTeam("A");
    const b = await newTeam("B");
    const issue = await a.t.addIssue({ title: "I" });
    const s = await start(a.t);
    await a.t.focusIssue(s.id, issue.id);
    const draft = await draftFor(a.t, s.id, issue.id, "solved_actions", { decision: "D", actions: [act("a", b.people[0]!.id)] });
    await expect(a.t.confirmOutcome(s.id, issue.id, draft)).rejects.toThrow(/details are missing/);
    const w = await a.t.load();
    expect([w.decisions.length, w.actions.length]).toEqual([0, 0]);
  });

  it("resets seeded teams and nothing an advisor made", async () => {
    await repo.resetDemo();
    const own = await newTeam("Mine");
    await own.t.addIssue({ title: "Keep me" });
    const added = await repo.addTeam("demo-harbor", "Advisor made", "pb-weekly-55", "UTC");
    await repo.team("demo-harbor", added.id).addIssue({ title: "Keep me too" });
    const demo = repo.team("demo-harbor", "demo-harbor-leadership");
    await demo.addIssue({ title: "Drop me" });
    await repo.resetDemo();
    expect((await own.t.load()).issues[0]!.title).toBe("Keep me");
    expect((await repo.team("demo-harbor", added.id).load()).issues[0]!.title).toBe("Keep me too");
    const w = await demo.load();
    expect(w.issues.some((i) => i.title === "Drop me")).toBe(false);
    expect(w.issues.filter((i) => i.status === "open")).toHaveLength(12);
  });
});

describe("session", () => {
  it("resolves with two actions once, however often it is confirmed", async () => {
    const { t, people } = await newTeam("A");
    const issue = await t.addIssue({ title: "Original words", submitterId: people[0]!.id });
    const s = await start(t);
    await t.focusIssue(s.id, issue.id);
    await t.saveWork(s.id, issue.id, { realIssue: "Nobody owns it" });
    const draft = await draftFor(t, s.id, issue.id, "solved_actions", {
      decision: "Ana owns it",
      actions: [act("one", people[0]!.id), act("two", people[1]!.id)],
    });
    const results = await Promise.all([1, 2, 3].map(() => t.confirmOutcome(s.id, issue.id, draft)));
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    const w = await t.load();
    expect(w.actions).toHaveLength(2);
    expect(w.issues[0]).toMatchObject({ status: "solved", originalTitle: "Original words", realIssue: "Nobody owns it" });
  });

  it("keeps researched and deferred issues open, and drops irrelevant ones apart from solutions", async () => {
    const { t, people } = await newTeam("A");
    const [a, b, c] = [await t.addIssue({ title: "a" }), await t.addIssue({ title: "b" }), await t.addIssue({ title: "c" })];
    const s = await start(t);
    await t.focusIssue(s.id, a.id);
    await t.confirmOutcome(s.id, a.id, await draftFor(t, s.id, a.id, "more_info", { detail: "What does it cost?", actions: [act("ask", people[0]!.id)] }));
    await t.focusIssue(s.id, b.id);
    await t.confirmOutcome(s.id, b.id, await draftFor(t, s.id, b.id, "follow_up", { followUpKind: "rock", detail: "Q2", nextStep: "Propose", bringBackById: people[1]!.id }));
    await t.focusIssue(s.id, c.id);
    await t.confirmOutcome(s.id, c.id, await draftFor(t, s.id, c.id, "not_relevant", { detail: "Fixed itself" }));
    const by = Object.fromEntries((await t.load()).issues.map((i) => [i.title, i]));
    expect(by.a).toMatchObject({ status: "open", followUp: { kind: "research", reviewDate: "2026-02-04" } });
    expect(by.b).toMatchObject({ status: "open", followUp: { kind: "rock" } });
    expect(by.c).toMatchObject({ status: "dropped", closedReason: "Fixed itself" });
  });

  it("closes a related issue only when it is confirmed, and undoes both together", async () => {
    const { t } = await newTeam("A");
    const [a, b, c] = [await t.addIssue({ title: "a" }), await t.addIssue({ title: "b" }), await t.addIssue({ title: "c" })];
    const s = await start(t);
    await t.focusIssue(s.id, a.id);
    const d = await t.confirmOutcome(s.id, a.id, await draftFor(t, s.id, a.id, "solved_decision", { decision: "Do it" }));
    await t.confirmAlsoResolved(s.id, d.id, b.id);
    await t.confirmAlsoResolved(s.id, d.id, b.id);
    let w = await t.load();
    const status = () => Object.fromEntries(w.issues.map((i) => [i.title, i.status]));
    expect(status()).toEqual({ a: "solved", b: "solved", c: "open" });
    expect(w.issues.find((i) => i.id === b.id)!.resolvedByDecisionId).toBe(d.id);
    expect(w.decisions).toHaveLength(2);
    await t.reopenInSession(s.id, a.id);
    w = await t.load();
    expect(status()).toEqual({ a: "open", b: "open", c: "open" });
    await t.confirmOutcome(s.id, a.id, await draftFor(t, s.id, a.id, "solved_decision", { decision: "Better" }));
    expect((await t.finalize(s.id)).recap.issues.find((i) => i.id === a.id)!.decision).toBe("Better");
    expect(c.id).toBeTruthy();
  });

  it("captures a tangent without moving the discussion or its clock", async () => {
    const { t } = await newTeam("A");
    const a = await t.addIssue({ title: "a" });
    const s = await start(t);
    await t.focusIssue(s.id, a.id);
    await t.setStage(s.id, a.id, "discuss");
    const before = (await t.load()).sessions[0]!;
    clock += 3 * MIN;
    const side = await t.addIssue({ title: "side" }, { sessionId: s.id, linkTo: a.id, kind: "tangent" });
    const w = await t.load();
    expect(w.sessions[0]).toEqual(before);
    expect(elapsed(w.sessions[0]!.clock, clock)).toBe(3 * MIN);
    expect(w.relationships).toMatchObject([{ kind: "tangent", fromId: a.id, toId: side.id }]);
  });

  it("allows one unfinished session per team and pauses the others on a switch", async () => {
    const a = await newTeam("A");
    const b = await newTeam("B");
    const s = await start(a.t);
    await expect(start(a.t)).rejects.toThrow(/unfinished/);
    clock += 10 * MIN;
    await repo.pauseOthers(b.team.id);
    clock += 24 * 60 * MIN;
    expect(elapsed((await a.t.load()).sessions[0]!.clock, clock)).toBe(10 * MIN);
    await a.t.resumeSession(s.id);
    clock += MIN;
    expect(elapsed((await a.t.load()).sessions[0]!.clock, clock)).toBe(11 * MIN);
  });

  it("survives closing and reopening the database", async () => {
    const { t, client, team } = await newTeam("A");
    await t.addIssue({ title: "Still here" });
    await adapter.close();
    expect((await repo.team(client.id, team.id).load()).issues[0]!.title).toBe("Still here");
  });
});

describe("closing a session", () => {
  it("finalizes once and is untouched by later edits", async () => {
    const { t, people } = await newTeam("A");
    const a = await t.addIssue({ title: "First words" });
    await t.addIssue({ title: "Waiting" });
    const s = await start(t);
    await t.focusIssue(s.id, a.id);
    await t.confirmOutcome(s.id, a.id, await draftFor(t, s.id, a.id, "solved_actions", { decision: "Agreed", actions: [act("x", people[0]!.id)] }));
    clock += 20 * MIN;
    const [first, second] = await Promise.all([t.finalize(s.id), t.finalize(s.id)]);
    expect(second).toEqual(first);
    expect(first.recap.elapsedMs).toBe(20 * MIN);
    expect(first.recap.backlog.map((b) => b.title)).toEqual(["Waiting"]);

    const action = (await t.load()).actions[0]!;
    await t.updateAction(action.id, { description: "Changed", ownerId: people[1]!.id, dueDate: "2026-03-01" });
    await t.setActionStatus(action.id, "done");
    await t.updatePerson(people[0]!.id, { name: "Renamed" });
    await t.updateIssue(a.id, { title: "New words" });
    await t.addRecapRevision(s.id, { [`issue.${a.id}.decision`]: "Polished" });
    const w = await t.load();
    expect(w.snapshots[0]).toEqual(first);
    expect(w.snapshots[0]!.recap.actionsByOwner[0]).toMatchObject({ owner: "Ana", actions: [{ description: "Do x", dueDate: "2026-02-04" }] });
    expect((await t.sharedRecap(s.id)).issues[0]!.decision).toBe("Polished");
    await expect(t.saveWork(s.id, a.id, { realIssue: "late" })).rejects.toThrow(/finished/);
  });

  it("shares the average rating and messages, never who scored what or why", async () => {
    const { t, people } = await newTeam("A");
    const s = await start(t);
    const [ana, ben] = [people[0]!.id, people[1]!.id];
    await t.rateMeeting(s.id, ana, { score: 9 });
    await t.rateMeeting(s.id, ben, { score: 6 });
    await t.rateMeeting(s.id, ben, { reason: "PRIVATE-REASON" });
    await t.updateSession(s.id, { messages: "Tell the crew\n\n Post the rule " });
    await expect(t.rateMeeting(s.id, ana, { score: 11 })).rejects.toThrow(/1 to 10/);
    const { recap } = await t.finalize(s.id);
    expect(recap.rating).toEqual({ average: 7.5, count: 2 });
    expect(recapToText(recap)).toContain("Meeting rating: 7.5 out of 10, from 2 people");
    expect(recapToText(recap)).toContain("MESSAGES TO SHARE\n- Tell the crew\n- Post the rule");
    expect(JSON.stringify(recap)).not.toContain("PRIVATE-REASON");
    await expect(t.rateMeeting(s.id, ana, { score: 1 })).rejects.toThrow(/finished/);
  });

  it("leaves out scores from people no longer marked in the room", async () => {
    const { t, people } = await newTeam("A");
    const s = await start(t);
    await t.rateMeeting(s.id, people[0]!.id, { score: 4 });
    await t.updateSession(s.id, { attendeeIds: [people[1]!.id] });
    await expect(t.rateMeeting(s.id, people[0]!.id, { score: 5 })).rejects.toThrow(/in the room/);
    expect((await t.finalize(s.id)).recap.rating).toBeNull();
  });

  it("upgrades workspaces saved by the first version", async () => {
    const old = await openDB("upgrade-test", 1, {
      upgrade(db) {
        for (const name of ALL_TABLES.filter((n) => n !== "inbox")) {
          const store = db.createObjectStore(name, { keyPath: "id" });
          if ((SCOPED_TABLES as string[]).includes(name)) store.createIndex("byTeam", "teamId");
        }
      },
    });
    await old.put("sessions", { id: "s", teamId: "t", meetingName: "Kept" });
    await old.put("snapshots", { id: "s", teamId: "t", recap: { meetingName: "Kept" } });
    old.close();
    const db = createIdbAdapter("upgrade-test");
    const [session, snapshot] = await db.run("read", async (tx) => [await tx.get("sessions", "s"), await tx.get("snapshots", "s")] as const);
    expect(session).toMatchObject({ meetingName: "Kept", ratings: {}, messages: "" });
    expect(snapshot!.recap).toMatchObject({ meetingName: "Kept", rating: null, messages: "" });
    await createRepository(db).prepare();
    expect(await db.run("read", (tx) => tx.byTeam("inbox", "t"))).toEqual([]);
    await db.close();
  });

  it("raises an unfinished action once", async () => {
    const { t, people } = await newTeam("A");
    const a = await t.addIssue({ title: "a" });
    const s = await start(t);
    await t.focusIssue(s.id, a.id);
    await t.confirmOutcome(s.id, a.id, await draftFor(t, s.id, a.id, "solved_actions", { decision: "D", actions: [act("x", people[0]!.id)] }));
    const id = (await t.load()).actions[0]!.id;
    expect((await t.raiseAction(id)).created).toBe(true);
    expect((await t.raiseAction(id)).created).toBe(false);
    expect((await t.load()).issues).toHaveLength(2);
  });

  it("keeps advisor-only text out of every shared projection", async () => {
    const { t, client, team } = await newTeam("A");
    const a = await t.addIssue({ title: "a", context: "PRIVATE-CONTEXT" });
    const s = await start(t);
    await t.focusIssue(s.id, a.id);
    await t.saveAdvisorNote(s.id, a.id, "PRIVATE-NOTE");
    await t.saveAdvisorNote(s.id, null, "PRIVATE-NOTE");
    const w = await t.load();
    expect(JSON.stringify(w)).not.toContain("PRIVATE-NOTE");
    const source = { firmName: "F", client, team, session: w.sessions[0]!, sessionIssues: w.sessionIssues, issues: w.issues, people: w.people, decisions: w.decisions, actions: w.actions };
    const recap = buildSharedRecap(source, clock);
    for (const out of [JSON.stringify(recap), recapToText(recap), JSON.stringify(buildAudienceView(source)), JSON.stringify(await t.finalize(s.id))])
      expect(out).not.toContain("PRIVATE");
    expect(await t.advisorNotes(s.id)).toHaveLength(2);
  });
});
