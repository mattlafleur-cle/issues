import { addTime, focusClock, newClock, pauseClock, resumeClock, setRemaining } from "@/domain/clock";
import { isIsoDate, isTimeZone } from "@/domain/dates";
import { RuleError, ScopeError } from "@/domain/errors";
import { isPending, matchPerson } from "@/domain/inbox";
import { applyRecapEdits, buildSharedRecap, type SharedSource } from "@/domain/projection";
import { closesIssue, newDraft, prioritiesProblem, usesActions, validateDraft } from "@/domain/rules";
import type {
  Action,
  Client,
  Decision,
  Firm,
  FollowUp,
  Horizon,
  Id,
  InboxItem,
  Issue,
  IsoDate,
  Person,
  Playbook,
  PlaybookContent,
  Priorities,
  RelationshipKind,
  Session,
  SessionIssue,
  SessionPhase,
  SolveDraft,
  StageKey,
  Team,
  TeamSettings,
} from "@/domain/types";
import { FIRM, shippedPlaybooks } from "@/config/playbooks";
import { SCOPED_TABLES, type ScopedTable, type StorageAdapter, type Tables, type Tx } from "./adapter";
import { BACKUP_FORMAT, type Backup } from "./backup";
import { DB_VERSION } from "./idb";
import { demoTeamIds, writeDemo } from "./seed";

export interface RepoOptions {
  now?: () => number;
  newId?: () => Id;
  onChange?: () => void;
}

const text = (value: string, label: string) => {
  const v = value.trim();
  if (!v) throw new RuleError(`${label} is required.`, { [label.toLowerCase()]: `${label} is required.` });
  return v;
};

function checkContent(content: PlaybookContent) {
  const { durationMin, warningMin, actionDueDays } = content.timing;
  if (!(durationMin >= 1 && durationMin <= 600)) throw new RuleError("Duration must be between 1 and 600 minutes.");
  if (!(warningMin >= 0 && warningMin <= 60)) throw new RuleError("The warning must be between 0 and 60 minutes.");
  if (!Number.isInteger(actionDueDays) || actionDueDays < 0 || actionDueDays > 365)
    throw new RuleError("The default due date must be between 0 and 365 days.");
  if (content.stages.map((s) => s.key).join() !== "identify,discuss,solve")
    throw new RuleError("A playbook needs Identify, Discuss and Solve in order.");
}

export type IssueInput = Partial<
  Pick<
    Issue,
    | "title"
    | "horizon"
    | "context"
    | "desiredOutcome"
    | "source"
    | "category"
    | "tags"
    | "submitterId"
    | "ownerId"
    | "date"
  >
>;
const ISSUE_FIELDS = [
  "title",
  "horizon",
  "context",
  "desiredOutcome",
  "source",
  "category",
  "tags",
  "submitterId",
  "ownerId",
  "date",
] as const;

/** One submission as it arrives. Every future way in should end here. */
export interface InboxInput {
  text: string;
  senderName?: string;
  source?: string;
  horizon?: Horizon;
}

/** Loaded apart from Workspace so raw submissions cannot reach a shared view. */
export interface Inbox {
  items: InboxItem[];
  /** Other teams at the same client that an item can be sent to. */
  otherTeams: Pick<Team, "id" | "name">[];
}

export interface StartInput {
  meetingName: string;
  date: IsoDate;
  facilitator: string;
  scribeId: Id | null;
  attendeeIds: Id[];
  durationMin: number;
  /** One-session wording. Omit to use the team's own copy. */
  content?: PlaybookContent;
}

export interface Workspace {
  firm: Firm;
  client: Client;
  team: Team;
  people: Person[];
  issues: Issue[];
  relationships: Tables["relationships"][];
  sessions: Session[];
  sessionIssues: SessionIssue[];
  decisions: Decision[];
  actions: Action[];
  snapshots: Tables["snapshots"][];
  revisions: Tables["recapRevisions"][];
}

export function createRepository(db: StorageAdapter, options: RepoOptions = {}) {
  const now = options.now ?? (() => Date.now());
  const newId = options.newId ?? randomId;

  const read = <T>(fn: (tx: Tx) => Promise<T>) => db.run("read", fn);
  const write = async <T>(fn: (tx: Tx) => Promise<T>) => {
    const result = await db.run("write", fn);
    options.onChange?.();
    return result;
  };

  async function getFirm(tx: Tx): Promise<Firm> {
    const firm = await tx.get("firms", FIRM.id);
    if (!firm) throw new Error("Storage has not been prepared.");
    return firm;
  }

  async function getPlaybook(tx: Tx, id: Id): Promise<Playbook> {
    const playbook = await tx.get("playbooks", id);
    if (!playbook) throw new RuleError("Choose a playbook.");
    return playbook;
  }

  const copyOf = (p: Playbook): Pick<TeamSettings, "source" | "content"> => ({
    source: { playbookId: p.id, name: p.name, version: p.version },
    content: structuredClone(p.content),
  });

  async function insertTeam(tx: Tx, client: Client, name: string, playbookId: Id, timeZone: string) {
    const [firm, playbook] = [await getFirm(tx), await getPlaybook(tx, playbookId)];
    const team: Team = {
      id: newId(),
      clientId: client.id,
      name: text(name, "Team name"),
      demo: false,
      createdAt: now(),
      archivedAt: null,
      settings: {
        meetingName: `Weekly ${playbook.content.terms.block}`,
        facilitator: firm.defaultFacilitator,
        timeZone: isTimeZone(timeZone) ? timeZone : "America/New_York",
        ...copyOf(playbook),
      },
    };
    if (playbookId === "pb-standalone") team.settings.meetingName = `${playbook.content.terms.block} session`;
    await tx.add("teams", team);
    return team;
  }

  async function pause(tx: Tx, session: Session) {
    if (session.status === "active" && session.clock.runningSince !== null)
      await tx.put("sessions", { ...session, clock: pauseClock(session.clock, now()) });
  }

  return {
    /** Creates the firm and its shipped playbooks once. Safe to call on every load. */
    prepare: () =>
      db.run("write", async (tx) => {
        if (!(await tx.get("firms", FIRM.id))) await tx.add("firms", { ...FIRM });
        for (const p of shippedPlaybooks(now()))
          if (!(await tx.get("playbooks", p.id))) await tx.add("playbooks", p);
      }),

    home: () =>
      read(async (tx) => ({
        firm: await getFirm(tx),
        playbooks: (await tx.all("playbooks")).sort((a, b) => Number(b.shipped) - Number(a.shipped) || a.name.localeCompare(b.name)),
        clients: (await tx.all("clients")).sort((a, b) => a.name.localeCompare(b.name)),
        teams: await Promise.all(
          (await tx.all("teams")).map(async (team) => ({
            team,
            sessions: await tx.byTeam("sessions", team.id),
            issues: await tx.byTeam("issues", team.id),
            actions: await tx.byTeam("actions", team.id),
          })),
        ),
      })),

    updateFirm: (patch: Partial<Omit<Firm, "id">>) =>
      write(async (tx) => {
        const next = { ...(await getFirm(tx)), ...patch, id: FIRM.id };
        text(next.name, "Firm name");
        text(next.productLabel, "Product label");
        await getPlaybook(tx, next.defaultPlaybookId);
        await tx.put("firms", next);
      }),

    duplicatePlaybook: (id: Id) =>
      write(async (tx) => {
        const source = await getPlaybook(tx, id);
        const copy: Playbook = {
          ...structuredClone(source),
          id: newId(),
          name: `${source.name} (copy)`,
          shipped: false,
          version: 1,
          updatedAt: now(),
        };
        await tx.add("playbooks", copy);
        return copy;
      }),

    updatePlaybook: (id: Id, patch: Partial<Pick<Playbook, "name" | "description" | "content">>) =>
      write(async (tx) => {
        const current = await getPlaybook(tx, id);
        if (current.shipped) throw new RuleError("Duplicate a built-in playbook before changing it.");
        const next: Playbook = {
          ...current,
          name: patch.name === undefined ? current.name : text(patch.name, "Playbook name"),
          description: patch.description ?? current.description,
          content: structuredClone(patch.content ?? current.content),
          version: current.version + 1,
          updatedAt: now(),
        };
        checkContent(next.content);
        await tx.put("playbooks", next);
        return next;
      }),

    createClient: (input: { clientName: string; teamName: string; playbookId: Id; roster?: string[]; timeZone: string }) =>
      write(async (tx) => {
        const client: Client = {
          id: newId(),
          firmId: FIRM.id,
          name: text(input.clientName, "Client name"),
          demo: false,
          createdAt: now(),
        };
        const team = await insertTeam(tx, client, input.teamName, input.playbookId, input.timeZone);
        await tx.add("clients", client);
        for (const name of input.roster ?? [])
          if (name.trim())
            await tx.add("people", {
              id: newId(),
              clientId: client.id,
              teamId: team.id,
              name: name.trim(),
              role: "",
              active: true,
              createdAt: now(),
            });
        return { client, team };
      }),

    addTeam: (clientId: Id, name: string, playbookId: Id, timeZone: string) =>
      write(async (tx) => {
        const client = await tx.get("clients", clientId);
        if (!client) throw new ScopeError("Client");
        return insertTeam(tx, client, name, playbookId, timeZone);
      }),

    renameClient: (clientId: Id, name: string) =>
      write(async (tx) => {
        const client = await tx.get("clients", clientId);
        if (!client) throw new ScopeError("Client");
        await tx.put("clients", { ...client, name: text(name, "Client name") });
      }),

    /** Pauses live sessions in every team except the one being opened. */
    pauseOthers: (teamId: Id | null) =>
      write(async (tx) => {
        for (const s of await tx.all("sessions")) if (s.teamId !== teamId) await pause(tx, s);
      }),

    /** Puts one team back from a checked file. Replaces that team only, and only when asked to. */
    restoreTeam: (backup: Backup, { replace }: { replace: boolean }) =>
      write(async (tx) => {
        const { client, team, tables } = backup;
        const current = await tx.get("teams", team.id);
        if (current && current.clientId !== client.id) throw new ScopeError("Team");
        if (current && !replace) throw new RuleError("This team is already here. Confirm that you want to replace it.");
        try {
          if (!isTimeZone(team.settings.timeZone)) throw new RuleError("");
          checkContent(team.settings.content);
        } catch {
          throw new RuleError("This backup file is damaged or incomplete. Nothing was changed.");
        }
        if (!(await tx.get("clients", client.id)))
          await tx.add("clients", { id: client.id, firmId: FIRM.id, name: client.name, demo: client.demo, createdAt: client.createdAt });
        for (const table of SCOPED_TABLES)
          for (const record of await tx.byTeam(table, team.id)) await tx.remove(table, record.id);
        // Back on the client list even if it was archived.
        await tx.put("teams", { ...team, archivedAt: null });
        for (const table of SCOPED_TABLES)
          for (const record of tables[table]) {
            // An id still in use belongs to another team. Never overwrite it.
            if (await tx.get(table, record.id)) throw new ScopeError();
            await tx.add(table, record);
          }
        // A clock that was running stops at the moment of the backup.
        for (const s of tables.sessions) await tx.put("sessions", { ...s, clock: pauseClock(s.clock, backup.exportedAt) });
      }),

    /** Replaces the seeded teams only. Anything an advisor created is left alone. */
    resetDemo: () =>
      write(async (tx) => {
        for (const teamId of demoTeamIds) {
          for (const table of SCOPED_TABLES)
            for (const record of await tx.byTeam(table, teamId)) await tx.remove(table, record.id);
          await tx.remove("teams", teamId);
        }
        await writeDemo(tx, now());
      }),

    team: (clientId: Id, teamId: Id) => createTeamRepository({ clientId, teamId, read, write, now, newId, getFirm, getPlaybook, copyOf, pause }),
  };
}

export type Repository = ReturnType<typeof createRepository>;
export type TeamRepository = ReturnType<Repository["team"]>;

interface TeamContext {
  clientId: Id;
  teamId: Id;
  read: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;
  write: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;
  now: () => number;
  newId: () => Id;
  getFirm: (tx: Tx) => Promise<Firm>;
  getPlaybook: (tx: Tx, id: Id) => Promise<Playbook>;
  copyOf: (p: Playbook) => Pick<TeamSettings, "source" | "content">;
  pause: (tx: Tx, s: Session) => Promise<void>;
}

/** Everything here is bound to one client and one team when it is created. */
function createTeamRepository(ctx: TeamContext) {
  const { clientId, teamId, now, newId } = ctx;
  const scope = { clientId, teamId };

  async function parents(tx: Tx) {
    const client = await tx.get("clients", clientId);
    const team = await tx.get("teams", teamId);
    if (!client || !team || team.clientId !== client.id) throw new ScopeError("Team");
    return { client, team };
  }
  const read = <T>(fn: (tx: Tx, p: { client: Client; team: Team }) => Promise<T>) =>
    ctx.read(async (tx) => fn(tx, await parents(tx)));
  const write = <T>(fn: (tx: Tx, p: { client: Client; team: Team }) => Promise<T>) =>
    ctx.write(async (tx) => fn(tx, await parents(tx)));

  /** Loads a record only if it belongs to this client and team. */
  async function own<K extends ScopedTable>(tx: Tx, table: K, id: Id): Promise<Tables[K]> {
    const record = await tx.get(table, id);
    if (!record || record.teamId !== teamId || record.clientId !== clientId) throw new ScopeError();
    return record;
  }
  const mine = async <K extends ScopedTable>(tx: Tx, table: K): Promise<Tables[K][]> =>
    (await tx.byTeam(table, teamId)).filter((r) => r.clientId === clientId);

  async function live(tx: Tx, id: Id): Promise<Session> {
    const session = await own(tx, "sessions", id);
    if (session.status !== "active") throw new RuleError("This session is finished. Its record cannot be changed.");
    return session;
  }

  async function insertIssue(tx: Tx, input: IssueInput, sessionId: Id | null): Promise<Issue> {
    await checkIssueRefs(tx, input);
    const title = text(input.title ?? "", "Title");
    const existing = await mine(tx, "issues");
    const issue: Issue = {
      ...scope,
      id: newId(),
      title,
      originalTitle: title,
      realIssue: "",
      horizon: input.horizon ?? "near",
      status: "open",
      order: Math.max(0, ...existing.map((i) => i.order)) + 1,
      context: input.context ?? "",
      desiredOutcome: input.desiredOutcome ?? "",
      source: input.source ?? "",
      category: input.category ?? "",
      tags: input.tags ?? [],
      submitterId: input.submitterId ?? null,
      ownerId: input.ownerId ?? null,
      date: input.date ?? null,
      followUp: null,
      closedReason: "",
      resolvedByDecisionId: null,
      createdAt: now(),
      closedAt: null,
      createdInSessionId: sessionId,
    };
    await tx.add("issues", issue);
    return issue;
  }

  async function checkIssueRefs(tx: Tx, input: IssueInput) {
    if (input.submitterId) await own(tx, "people", input.submitterId);
    if (input.ownerId) await own(tx, "people", input.ownerId);
    if (input.date && !isIsoDate(input.date)) throw new RuleError("Choose a valid date.");
  }

  async function link(tx: Tx, kind: RelationshipKind, fromId: Id, toId: Id) {
    await own(tx, kind === "from_action" ? "actions" : "issues", fromId);
    await own(tx, "issues", toId);
    if (fromId === toId) throw new RuleError("An issue cannot be linked to itself.");
    const same = (await mine(tx, "relationships")).find(
      (r) =>
        r.kind === kind &&
        ((r.fromId === fromId && r.toId === toId) || (kind === "related" && r.fromId === toId && r.toId === fromId)),
    );
    if (!same) await tx.add("relationships", { ...scope, id: newId(), kind, fromId, toId, createdAt: now() });
  }

  async function insertInbox(tx: Tx, team: Pick<Team, "id" | "clientId">, inputs: (InboxInput & { receivedAt?: number; title?: string })[]) {
    const target = { clientId: team.clientId, teamId: team.id };
    const inTarget = (r: { clientId: Id }) => r.clientId === target.clientId;
    const people = (await tx.byTeam("people", team.id)).filter(inTarget);
    let order = Math.max(0, ...(await tx.byTeam("inbox", team.id)).filter(inTarget).map((i) => i.order));
    for (const input of inputs) {
      const words = text(input.text, "Text");
      const senderName = input.senderName?.trim() ?? "";
      await tx.add("inbox", {
        ...target,
        id: newId(),
        text: words,
        title: input.title ?? words,
        senderName,
        submitterId: matchPerson(senderName, people),
        source: input.source ?? "",
        horizon: input.horizon ?? "near",
        status: "waiting",
        order: ++order,
        receivedAt: input.receivedAt ?? now(),
        handledAt: null,
        handledNote: "",
        intoItemId: null,
        issueId: null,
      });
    }
  }

  /** The items among ids that still need a choice. Repeats and stale tabs find none. */
  async function pending(tx: Tx, ids: Id[]): Promise<InboxItem[]> {
    const items: InboxItem[] = [];
    for (const id of new Set(ids)) items.push(await own(tx, "inbox", id));
    return items.filter(isPending);
  }

  async function open(tx: Tx, session: Session, issueId: Id): Promise<SessionIssue> {
    const issue = await own(tx, "issues", issueId);
    const id = `${session.id}:${issueId}`;
    const existing = await tx.get("sessionIssues", id);
    if (existing) return existing;
    if (issue.status !== "open") throw new RuleError("That issue is already closed.");
    const submitter = issue.submitterId ? await own(tx, "people", issue.submitterId) : null;
    const record: SessionIssue = {
      ...scope,
      id,
      sessionId: session.id,
      issueId,
      originalTitle: issue.originalTitle,
      title: issue.title,
      raisedBy: submitter?.name ?? "",
      realIssue: issue.realIssue,
      need: "",
      sharedNotes: "",
      stage: "identify",
      draft: newDraft(newId()),
      outcome: null,
      decisionId: null,
      openedAt: now(),
    };
    await tx.add("sessionIssues", record);
    return record;
  }

  async function source(tx: Tx, session: Session, p: { client: Client; team: Team }): Promise<SharedSource> {
    return {
      firmName: (await ctx.getFirm(tx)).name,
      ...p,
      session,
      sessionIssues: (await mine(tx, "sessionIssues")).filter((s) => s.sessionId === session.id),
      issues: await mine(tx, "issues"),
      people: await mine(tx, "people"),
      decisions: await mine(tx, "decisions"),
      actions: await mine(tx, "actions"),
    };
  }

  return {
    clientId,
    teamId,

    load: (): Promise<Workspace> =>
      read(async (tx, p) => ({
        firm: await ctx.getFirm(tx),
        ...p,
        people: (await mine(tx, "people")).sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name)),
        issues: await mine(tx, "issues"),
        relationships: await mine(tx, "relationships"),
        sessions: (await mine(tx, "sessions")).sort((a, b) => b.createdAt - a.createdAt),
        sessionIssues: await mine(tx, "sessionIssues"),
        decisions: (await mine(tx, "decisions")).sort((a, b) => b.createdAt - a.createdAt),
        actions: (await mine(tx, "actions")).sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
        snapshots: await mine(tx, "snapshots"),
        revisions: (await mine(tx, "recapRevisions")).sort((a, b) => b.number - a.number),
      })),

    /** Everything this team has, private notes included. For the facilitator's own backup only. */
    backup: (): Promise<Backup> =>
      read(async (tx, p) => {
        const tables: Record<string, unknown> = {};
        for (const table of SCOPED_TABLES) tables[table] = await mine(tx, table);
        return { format: BACKUP_FORMAT, version: DB_VERSION, exportedAt: now(), ...p, tables: tables as Backup["tables"] };
      }),

    // Team, roster and preferences

    renameTeam: (name: string) =>
      write(async (tx, { team }) => tx.put("teams", { ...team, name: text(name, "Team name") })),

    setArchived: (archived: boolean) =>
      write(async (tx, { team }) => {
        for (const s of await mine(tx, "sessions")) if (archived) await ctx.pause(tx, s);
        await tx.put("teams", { ...team, archivedAt: archived ? now() : null });
      }),

    updateSettings: (patch: Partial<Pick<TeamSettings, "meetingName" | "facilitator" | "timeZone" | "content">>) =>
      write(async (tx, { team }) => {
        const settings = structuredClone({ ...team.settings, ...patch });
        text(settings.meetingName, "Meeting name");
        if (!isTimeZone(settings.timeZone)) throw new RuleError("Choose a valid time zone.");
        checkContent(settings.content);
        await tx.put("teams", { ...team, settings });
      }),

    /** Replaces the team's copy for future sessions. Existing sessions keep their own snapshot. */
    applyPlaybook: (playbookId: Id) =>
      write(async (tx, { team }) => {
        const copy = ctx.copyOf(await ctx.getPlaybook(tx, playbookId));
        await tx.put("teams", { ...team, settings: { ...team.settings, ...copy } });
      }),

    addPerson: (name: string, role = "") =>
      write(async (tx) => {
        const person: Person = { ...scope, id: newId(), name: text(name, "Name"), role: role.trim(), active: true, createdAt: now() };
        await tx.add("people", person);
        return person;
      }),

    updatePerson: (id: Id, patch: Partial<Pick<Person, "name" | "role" | "active">>) =>
      write(async (tx) => {
        const next = { ...(await own(tx, "people", id)), ...patch, ...scope, id };
        text(next.name, "Name");
        await tx.put("people", next);
      }),

    // Issues list

    addIssue: (input: IssueInput, from?: { sessionId?: Id | null; linkTo?: Id; kind?: "tangent" | "split" | "related" }) =>
      write(async (tx) => {
        if (from?.sessionId) await live(tx, from.sessionId);
        const issue = await insertIssue(tx, input, from?.sessionId ?? null);
        if (from?.linkTo) await link(tx, from.kind ?? "related", from.linkTo, issue.id);
        return issue;
      }),

    updateIssue: (id: Id, patch: IssueInput) =>
      write(async (tx) => {
        const issue = await own(tx, "issues", id);
        await checkIssueRefs(tx, patch);
        const allowed = Object.fromEntries(ISSUE_FIELDS.filter((f) => patch[f] !== undefined).map((f) => [f, patch[f]]));
        const next = { ...issue, ...allowed } as Issue;
        next.title = text(next.title, "Title");
        await tx.put("issues", next);
      }),

    /** Rewrites the order of the ids given and leaves every other issue where it is. */
    reorderIssues: (ids: Id[]) =>
      write(async (tx) => {
        const records: Issue[] = [];
        for (const id of new Set(ids)) records.push(await own(tx, "issues", id));
        const slots = records.map((i) => i.order).sort((a, b) => a - b);
        for (const [n, issue] of records.entries()) await tx.put("issues", { ...issue, order: slots[n]! });
      }),

    archiveIssue: (id: Id, reason = "") =>
      write(async (tx) => {
        const issue = await own(tx, "issues", id);
        const session = (await mine(tx, "sessions")).find((s) => s.status === "active");
        if (session?.currentIssueId === id) throw new RuleError("This issue is being worked in the live session.");
        if (session?.priorities.includes(id))
          await tx.put("sessions", { ...session, priorities: session.priorities.map((p) => (p === id ? null : p)) as Priorities });
        await tx.put("issues", { ...issue, status: "archived", closedReason: reason.trim(), closedAt: now() });
      }),

    /** Reopens a closed or archived issue. The decision that closed it stays in history. */
    restoreIssue: (id: Id) =>
      write(async (tx) => {
        const issue = await own(tx, "issues", id);
        if (issue.status !== "open")
          await tx.put("issues", { ...issue, status: "open", closedReason: "", closedAt: null, resolvedByDecisionId: null });
      }),

    linkIssues: (fromId: Id, toId: Id) => write((tx) => link(tx, "related", fromId, toId)),

    // Inbox: submissions wait here until the facilitator puts them on the Issues List.

    inbox: (): Promise<Inbox> =>
      read(async (tx) => ({
        items: await mine(tx, "inbox"),
        otherTeams: (await tx.all("teams"))
          .filter((t) => t.clientId === clientId && t.id !== teamId && !t.archivedAt)
          .map(({ id, name }) => ({ id, name })),
      })),

    receiveInbox: (inputs: InboxInput[]) => write((tx, { team }) => insertInbox(tx, team, inputs)),

    updateInbox: (id: Id, patch: Partial<Pick<InboxItem, "title" | "submitterId" | "source" | "horizon">>) =>
      write(async (tx) => {
        const item = await own(tx, "inbox", id);
        if (!isPending(item)) throw new RuleError("This item has already been handled.");
        if (patch.submitterId) await own(tx, "people", patch.submitterId);
        await tx.put("inbox", {
          ...item,
          title: patch.title === undefined ? item.title : text(patch.title, "Wording"),
          submitterId: patch.submitterId === undefined ? item.submitterId : patch.submitterId,
          source: patch.source ?? item.source,
          horizon: patch.horizon ?? item.horizon,
        });
      }),

    /** Rewrites the order of the ids given and leaves every other item where it is. */
    reorderInbox: (ids: Id[]) =>
      write(async (tx) => {
        const records: InboxItem[] = [];
        for (const id of new Set(ids)) records.push(await own(tx, "inbox", id));
        const slots = records.map((i) => i.order).sort((a, b) => a - b);
        for (const [n, item] of records.entries()) await tx.put("inbox", { ...item, order: slots[n]! });
      }),

    /** Puts items on the Issues List, in the order given. Returns how many were added. */
    acceptInbox: (ids: Id[]) =>
      write(async (tx) => {
        const items = await pending(tx, ids);
        for (const item of items) {
          const { title, submitterId, source, horizon } = item;
          const issue = await insertIssue(tx, { title, submitterId, source, horizon }, null);
          await tx.put("inbox", { ...item, status: "added", issueId: issue.id, handledAt: now() });
          for (const part of await mine(tx, "inbox"))
            if (part.intoItemId === item.id) await tx.put("inbox", { ...part, issueId: issue.id });
        }
        return items.length;
      }),

    /** Folds items into another inbox item or an open issue. Every original stays readable. */
    combineInbox: (ids: Id[], into: { itemId: Id } | { issueId: Id }) =>
      write(async (tx) => {
        const items = await pending(tx, ids);
        let link: Pick<InboxItem, "intoItemId" | "issueId">;
        if ("itemId" in into) {
          if (!isPending(await own(tx, "inbox", into.itemId))) throw new RuleError("That item has already been handled.");
          link = { intoItemId: into.itemId, issueId: null };
        } else {
          if ((await own(tx, "issues", into.issueId)).status !== "open") throw new RuleError("That issue is already closed.");
          link = { intoItemId: null, issueId: into.issueId };
        }
        const moving = items.filter((i) => i.id !== link.intoItemId);
        for (const item of moving) {
          await tx.put("inbox", { ...item, ...link, status: "combined", handledAt: now() });
          for (const part of await mine(tx, "inbox")) if (part.intoItemId === item.id) await tx.put("inbox", { ...part, ...link });
        }
        return moving.length;
      }),

    setInboxAside: (ids: Id[], aside: boolean) =>
      write(async (tx) => {
        for (const item of await pending(tx, ids)) await tx.put("inbox", { ...item, status: aside ? "later" : "waiting" });
      }),

    dismissInbox: (ids: Id[], reason = "") =>
      write(async (tx) => {
        for (const item of await pending(tx, ids))
          await tx.put("inbox", { ...item, status: "dismissed", handledNote: reason.trim(), handledAt: now() });
      }),

    /** Hands items to another team at the same client. That team gets its own copy and no ids from here. */
    sendInbox: (ids: Id[], toTeamId: Id) =>
      write(async (tx) => {
        const to = await tx.get("teams", toTeamId);
        if (!to || to.clientId !== clientId || to.id === teamId) throw new ScopeError("Team");
        if (to.archivedAt) throw new RuleError("That team is archived.");
        const items = await pending(tx, ids);
        const all = await mine(tx, "inbox");
        // Anything combined into a sent item goes with it, as its own item, so no words are lost.
        const sending = items.flatMap((i) => [i, ...all.filter((p) => p.intoItemId === i.id)]);
        await insertInbox(
          tx,
          to,
          sending.map((i) => ({ text: i.text, title: i.title, senderName: i.senderName, source: i.source, horizon: i.horizon, receivedAt: i.receivedAt })),
        );
        for (const item of sending)
          await tx.put("inbox", { ...item, status: "sent", intoItemId: null, handledNote: `Sent to ${to.name}`, handledAt: now() });
        return sending.length;
      }),

    /** Undoes a choice. An issue made from the item is archived, unless a meeting has already used it. */
    returnToInbox: (id: Id) =>
      write(async (tx) => {
        const item = await own(tx, "inbox", id);
        if (isPending(item)) return;
        if (item.status === "sent") throw new RuleError("The other team has this now. Send it back from their inbox.");
        if (item.status === "added") {
          const issue = await own(tx, "issues", item.issueId!);
          const used = (await mine(tx, "sessionIssues")).some((s) => s.issueId === issue.id);
          const ranked = (await mine(tx, "sessions")).some((s) => s.status === "active" && s.priorities.includes(issue.id));
          if (used || ranked) throw new RuleError("A meeting has already used this issue. Manage it from the Issues List.");
          if (issue.status === "open")
            await tx.put("issues", { ...issue, status: "archived", closedReason: "Returned to the inbox", closedAt: now() });
          for (const part of await mine(tx, "inbox"))
            if (part.issueId === issue.id && part.id !== id) await tx.put("inbox", { ...part, issueId: null, intoItemId: id });
        }
        await tx.put("inbox", { ...item, status: "waiting", intoItemId: null, issueId: null, handledAt: null, handledNote: "" });
      }),

    // Actions

    setActionStatus: (id: Id, status: "open" | "done") =>
      write(async (tx) => {
        const action = await own(tx, "actions", id);
        if (action.status === "withdrawn") throw new RuleError("This action was withdrawn.");
        if (action.status !== status)
          await tx.put("actions", { ...action, status, completedAt: status === "done" ? now() : null });
      }),

    updateAction: (id: Id, patch: Partial<Pick<Action, "description" | "ownerId" | "dueDate">>) =>
      write(async (tx) => {
        const next = { ...(await own(tx, "actions", id)), ...patch, ...scope, id };
        text(next.description, "Description");
        await own(tx, "people", next.ownerId);
        if (!isIsoDate(next.dueDate)) throw new RuleError("Choose a due date.");
        await tx.put("actions", next);
      }),

    /** Raises an unfinished action as an issue. Asking again returns the issue already open. */
    raiseAction: (id: Id) =>
      write(async (tx) => {
        const action = await own(tx, "actions", id);
        const links = (await mine(tx, "relationships")).filter((r) => r.kind === "from_action" && r.fromId === id);
        for (const l of links) {
          const issue = await own(tx, "issues", l.toId);
          if (issue.status === "open") return { issue, created: false };
        }
        const issue = await insertIssue(
          tx,
          { title: `Not finished: ${action.description}`, source: "Missed commitment", submitterId: action.ownerId },
          null,
        );
        await link(tx, "from_action", id, issue.id);
        await link(tx, "related", action.issueId, issue.id);
        return { issue, created: true };
      }),

    // Session

    startSession: (input: StartInput) =>
      write(async (tx, { team }) => {
        if (team.archivedAt) throw new RuleError("Restore this team before starting a session.");
        if ((await mine(tx, "sessions")).some((s) => s.status === "active"))
          throw new RuleError("This team already has an unfinished session. Resume it first.");
        if (!isIsoDate(input.date)) throw new RuleError("Choose a meeting date.");
        if (input.scribeId) await own(tx, "people", input.scribeId);
        for (const id of input.attendeeIds) await own(tx, "people", id);
        const content = structuredClone(input.content ?? team.settings.content);
        content.timing.durationMin = input.durationMin;
        checkContent(content);
        const session: Session = {
          ...scope,
          id: newId(),
          status: "active",
          meetingName: text(input.meetingName, "Meeting name"),
          date: input.date,
          facilitator: text(input.facilitator, "Facilitator"),
          scribeId: input.scribeId,
          attendeeIds: [...new Set(input.attendeeIds)],
          source: { ...team.settings.source },
          content,
          phase: "prioritize",
          round: 1,
          priorities: [null, null, null],
          currentIssueId: null,
          lastDecisionId: null,
          clock: newClock(input.durationMin, now()),
          recapEdits: {},
          ratings: {},
          messages: "",
          createdAt: now(),
          finalizedAt: null,
        };
        await tx.add("sessions", session);
        return session;
      }),

    pauseSession: (id: Id) => write(async (tx) => ctx.pause(tx, await live(tx, id))),
    resumeSession: (id: Id) =>
      write(async (tx) => {
        const s = await live(tx, id);
        await tx.put("sessions", { ...s, clock: resumeClock(s.clock, now()) });
      }),
    addSessionTime: (id: Id, minutes: number) =>
      write(async (tx) => {
        const s = await live(tx, id);
        await tx.put("sessions", { ...s, clock: addTime(s.clock, minutes) });
      }),
    setSessionRemaining: (id: Id, minutes: number) =>
      write(async (tx) => {
        if (!(minutes >= 0 && minutes <= 600)) throw new RuleError("Enter between 0 and 600 minutes.");
        const s = await live(tx, id);
        await tx.put("sessions", { ...s, clock: setRemaining(s.clock, minutes, now()) });
      }),

    updateSession: (id: Id, patch: Partial<Pick<Session, "attendeeIds" | "scribeId" | "recapEdits" | "messages">>) =>
      write(async (tx) => {
        const s = await live(tx, id);
        for (const person of patch.attendeeIds ?? []) await own(tx, "people", person);
        if (patch.scribeId) await own(tx, "people", patch.scribeId);
        await tx.put("sessions", { ...s, ...patch });
      }),

    /** Records one person's score or reason. A null score removes both. */
    rateMeeting: (id: Id, personId: Id, patch: { score: number | null } | { reason: string }) =>
      write(async (tx) => {
        const s = await live(tx, id);
        await own(tx, "people", personId);
        if (!s.attendeeIds.includes(personId)) throw new RuleError("Only people in the room can rate the meeting.");
        const ratings = { ...s.ratings };
        const current = ratings[personId];
        if ("reason" in patch) {
          if (!current) return;
          ratings[personId] = { ...current, reason: patch.reason };
        } else if (patch.score === null) delete ratings[personId];
        else {
          if (!Number.isInteger(patch.score) || patch.score < 1 || patch.score > 10) throw new RuleError("Choose a rating from 1 to 10.");
          ratings[personId] = { reason: current?.reason ?? "", score: patch.score };
        }
        await tx.put("sessions", { ...s, ratings });
      }),

    setPriorities: (id: Id, priorities: Priorities) =>
      write(async (tx) => {
        const s = await live(tx, id);
        const problem = prioritiesProblem(priorities);
        if (problem) throw new RuleError(problem);
        for (const issueId of priorities) if (issueId) await own(tx, "issues", issueId);
        await tx.put("sessions", { ...s, priorities });
      }),

    /** Moves between the shared list, the live issue and the wrap-up. */
    setPhase: (id: Id, phase: Exclude<SessionPhase, "related">, newRound = false) =>
      write(async (tx) => {
        const s = await live(tx, id);
        const next: Session = { ...s, phase };
        if (phase === "prioritize") {
          next.clock = focusClock(s.clock, null, now());
          next.currentIssueId = null;
          // A repeated click on an already empty list must not count as another round.
          if (newRound && s.priorities.some(Boolean)) Object.assign(next, { priorities: [null, null, null], round: s.round + 1 });
        }
        if (phase === "work") {
          if (!s.currentIssueId) throw new RuleError("Choose an issue first.");
          next.clock = resumeClock(s.clock, now());
        }
        // The IDS block has ended, so reviewing the recap is not counted.
        if (phase === "wrapup") next.clock = pauseClock(s.clock, now());
        else if (s.phase === "wrapup") next.clock = resumeClock(next.clock, now());
        await tx.put("sessions", next);
      }),

    focusIssue: (id: Id, issueId: Id) =>
      write(async (tx) => {
        const s = await live(tx, id);
        const record = await open(tx, s, issueId);
        if (record.outcome) throw new RuleError("That issue was already finished in this session.");
        await tx.put("sessions", {
          ...s,
          phase: "work",
          currentIssueId: issueId,
          clock: focusClock(s.clock, { issueId, stage: record.stage }, now()),
        });
      }),

    setStage: (id: Id, issueId: Id, stage: StageKey) =>
      write(async (tx) => {
        const s = await live(tx, id);
        const record = await own(tx, "sessionIssues", `${id}:${issueId}`);
        if (record.outcome || s.currentIssueId !== issueId) return;
        await tx.put("sessionIssues", { ...record, stage });
        await tx.put("sessions", { ...s, clock: focusClock(s.clock, { issueId, stage }, now()) });
      }),

    saveWork: (
      id: Id,
      issueId: Id,
      patch: Partial<Pick<SessionIssue, "realIssue" | "need" | "sharedNotes">> & { draft?: SolveDraft },
    ) =>
      write(async (tx) => {
        await live(tx, id);
        const record = await own(tx, "sessionIssues", `${id}:${issueId}`);
        const next = { ...record };
        if (patch.realIssue !== undefined) next.realIssue = patch.realIssue;
        if (patch.need !== undefined) next.need = patch.need;
        if (patch.sharedNotes !== undefined) next.sharedNotes = patch.sharedNotes;
        // A confirmed issue keeps the draft that was confirmed.
        if (patch.draft && !record.outcome && patch.draft.commitId === record.draft.commitId) next.draft = patch.draft;
        await tx.put("sessionIssues", next);
      }),

    /** Records the outcome, its decision and its actions together, or records nothing. */
    confirmOutcome: (id: Id, issueId: Id, draft: SolveDraft) =>
      write(async (tx) => {
        const already = await tx.get("decisions", draft.commitId);
        if (already) return own(tx, "decisions", draft.commitId);
        const s = await live(tx, id);
        const record = await own(tx, "sessionIssues", `${id}:${issueId}`);
        if (record.outcome) return own(tx, "decisions", record.decisionId!);
        if (draft.commitId !== record.draft.commitId)
          throw new RuleError("This issue changed in another tab. Check it and confirm again.");
        const issue = await own(tx, "issues", issueId);
        const people = new Set((await mine(tx, "people")).filter((p) => p.active).map((p) => p.id));
        const fields = validateDraft(draft, people);
        if (Object.keys(fields).length) throw new RuleError("A few details are missing.", fields);
        const outcome = draft.outcome!;

        if (outcome === "resolved_by_other") {
          const other = await own(tx, "decisions", draft.otherDecisionId!);
          if (other.issueId === issueId || other.withdrawnAt || !["solved_decision", "solved_actions"].includes(other.outcome))
            throw new RuleError("Choose a decision that solved another issue.", { other: "Choose another decision." });
          await link(tx, "resolved_by", issueId, other.issueId);
        }

        let followUp: FollowUp | null = null;
        if (outcome === "more_info")
          followUp = {
            kind: "research",
            detail: draft.detail.trim(),
            nextStep: draft.actions[0]!.description.trim(),
            reviewDate: draft.actions[0]!.dueDate,
            bringBackById: draft.actions[0]!.ownerId,
            sessionId: id,
          };
        if (outcome === "follow_up")
          followUp = {
            kind: draft.followUpKind,
            detail: draft.detail.trim(),
            nextStep: draft.nextStep.trim(),
            reviewDate: draft.reviewDate || null,
            bringBackById: draft.bringBackById,
            sessionId: id,
          };

        const solved = outcome === "solved_decision" || outcome === "solved_actions";
        const decision: Decision = {
          ...scope,
          id: draft.commitId,
          sessionId: id,
          issueId,
          outcome,
          text: solved ? draft.decision.trim() : draft.detail.trim(),
          communication: draft.communication.trim(),
          followUp,
          otherDecisionId: outcome === "resolved_by_other" ? draft.otherDecisionId : null,
          withdrawnAt: null,
          createdAt: now(),
        };
        await tx.add("decisions", decision);
        if (usesActions(outcome))
          for (const a of draft.actions)
            await tx.add("actions", {
              ...scope,
              id: `${decision.id}:${a.key}`,
              sessionId: id,
              issueId,
              decisionId: decision.id,
              description: a.description.trim(),
              ownerId: a.ownerId!,
              dueDate: a.dueDate,
              status: "open",
              createdAt: now(),
              completedAt: null,
            });

        await tx.put("sessionIssues", { ...record, draft, outcome, decisionId: decision.id });
        await tx.put("issues", {
          ...issue,
          realIssue: record.realIssue,
          followUp,
          status: closesIssue(outcome) ? (outcome === "not_relevant" ? "dropped" : "solved") : "open",
          closedReason: outcome === "not_relevant" ? decision.text : "",
          closedAt: closesIssue(outcome) ? now() : null,
          resolvedByDecisionId: decision.otherDecisionId,
        });
        await tx.put("sessions", {
          ...s,
          phase: "related",
          lastDecisionId: decision.id,
          clock: focusClock(s.clock, null, now()),
        });
        return decision;
      }),

    /** Closes one other issue under an existing decision. Called once per issue the room confirms. */
    confirmAlsoResolved: (id: Id, decisionId: Id, issueId: Id) =>
      write(async (tx) => {
        const s = await live(tx, id);
        const by = await own(tx, "decisions", decisionId);
        if (by.withdrawnAt || !["solved_decision", "solved_actions"].includes(by.outcome))
          throw new RuleError("Only a decision that solved an issue can resolve another one.");
        const issue = await own(tx, "issues", issueId);
        if (issue.status !== "open" || by.issueId === issueId) return;
        const record = await open(tx, s, issueId);
        if (record.outcome) return;
        const decision: Decision = {
          ...scope,
          id: record.draft.commitId,
          sessionId: id,
          issueId,
          outcome: "resolved_by_other",
          text: "",
          communication: "",
          followUp: null,
          otherDecisionId: by.id,
          withdrawnAt: null,
          createdAt: now(),
        };
        await tx.add("decisions", decision);
        await link(tx, "resolved_by", issueId, by.issueId);
        await tx.put("sessionIssues", { ...record, outcome: "resolved_by_other", decisionId: decision.id });
        await tx.put("issues", { ...issue, status: "solved", followUp: null, closedAt: now(), resolvedByDecisionId: by.id });
      }),

    /** Corrects a confirmation made in this session. Its decision and actions are withdrawn, not erased. */
    reopenInSession: (id: Id, issueId: Id) =>
      write(async (tx) => {
        const s = await live(tx, id);
        const withdraw = async (record: SessionIssue) => {
          const decision = await own(tx, "decisions", record.decisionId!);
          await tx.put("decisions", { ...decision, withdrawnAt: now() });
          for (const a of await mine(tx, "actions"))
            if (a.decisionId === decision.id) await tx.put("actions", { ...a, status: "withdrawn" });
          const issue = await own(tx, "issues", record.issueId);
          // Put back a follow-up agreed in an earlier meeting, if there was one.
          const followUp =
            (await mine(tx, "decisions"))
              .filter((d) => d.issueId === issue.id && !d.withdrawnAt && d.followUp)
              .sort((a, b) => b.createdAt - a.createdAt)[0]?.followUp ?? null;
          await tx.put("issues", { ...issue, status: "open", followUp, closedAt: null, closedReason: "", resolvedByDecisionId: null });
          const next = { ...record, outcome: null, decisionId: null, draft: { ...record.draft, commitId: newId() } };
          await tx.put("sessionIssues", next);
          return next;
        };
        const record = await own(tx, "sessionIssues", `${id}:${issueId}`);
        if (!record.outcome) return;
        const withdrawnId = record.decisionId;
        const next = await withdraw(record);
        const dependants = (await mine(tx, "decisions")).filter((d) => d.otherDecisionId === withdrawnId && !d.withdrawnAt && d.sessionId === id);
        for (const d of dependants) await withdraw(await own(tx, "sessionIssues", `${id}:${d.issueId}`));
        await tx.put("sessions", {
          ...s,
          phase: "work",
          currentIssueId: issueId,
          lastDecisionId: null,
          clock: resumeClock(focusClock(s.clock, { issueId, stage: next.stage }, now()), now()),
        });
      }),

    /** Freezes the record of the meeting. Calling it again returns the first result. */
    finalize: (id: Id) =>
      write(async (tx, p) => {
        const s = await own(tx, "sessions", id);
        const done = await tx.get("snapshots", id);
        if (s.status === "finalized" && done) return done;
        const at = now();
        const session: Session = {
          ...s,
          status: "finalized",
          clock: focusClock(pauseClock(s.clock, at), null, at),
          finalizedAt: at,
        };
        for (const w of await mine(tx, "sessionIssues"))
          if (w.sessionId === id && !w.outcome && w.realIssue.trim())
            await tx.put("issues", { ...(await own(tx, "issues", w.issueId)), realIssue: w.realIssue });
        const snapshot = {
          ...scope,
          id,
          recap: buildSharedRecap(await source(tx, session, p), at),
          content: structuredClone(s.content),
          source: { ...s.source },
          finalizedAt: at,
        };
        await tx.add("snapshots", snapshot);
        if (Object.keys(s.recapEdits).length)
          await tx.add("recapRevisions", { ...scope, id: `${id}:1`, sessionId: id, number: 1, edits: s.recapEdits, createdAt: at });
        await tx.put("sessions", session);
        return snapshot;
      }),

    addRecapRevision: (sessionId: Id, edits: Record<string, string>) =>
      write(async (tx) => {
        await own(tx, "snapshots", sessionId);
        const existing = (await mine(tx, "recapRevisions")).filter((r) => r.sessionId === sessionId);
        const number = Math.max(0, ...existing.map((r) => r.number)) + 1;
        await tx.add("recapRevisions", { ...scope, id: `${sessionId}:${number}`, sessionId, number, edits, createdAt: now() });
      }),

    /** The recap a client may see: the frozen record with its latest wording. */
    sharedRecap: (sessionId: Id) =>
      read(async (tx) => {
        const snapshot = await own(tx, "snapshots", sessionId);
        const latest = (await mine(tx, "recapRevisions"))
          .filter((r) => r.sessionId === sessionId)
          .sort((a, b) => b.number - a.number)[0];
        return applyRecapEdits(snapshot.recap, latest?.edits ?? {});
      }),

    // Advisor-only observations

    advisorNotes: (sessionId: Id) =>
      read(async (tx) => {
        await own(tx, "sessions", sessionId);
        return (await mine(tx, "advisorNotes")).filter((n) => n.sessionId === sessionId);
      }),

    saveAdvisorNote: (sessionId: Id, issueId: Id | null, value: string) =>
      write(async (tx) => {
        await own(tx, "sessions", sessionId);
        if (issueId) await own(tx, "issues", issueId);
        await tx.put("advisorNotes", {
          ...scope,
          id: `${sessionId}:${issueId ?? "session"}`,
          sessionId,
          issueId,
          text: value,
          updatedAt: now(),
        });
      }),
  };
}

export function randomId(): Id {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // randomUUID is missing on plain http addresses other than localhost.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}
