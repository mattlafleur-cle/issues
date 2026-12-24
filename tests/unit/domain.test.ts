import { describe, expect, it } from "vitest";
import * as clock from "@/domain/clock";
import { addDays, isIsoDate, localDate } from "@/domain/dates";
import { matchPerson, sortInbox } from "@/domain/inbox";
import { assignRank, completion, newDraft, prioritiesProblem, validateDraft } from "@/domain/rules";
import type { Action, InboxItem, Person, Priorities } from "@/domain/types";

const MIN = 60_000;

describe("session clock", () => {
  it("excludes pauses and ignores repeated pause and resume", () => {
    let c = clock.newClock(55, 0);
    c = clock.pauseClock(c, 10 * MIN);
    c = clock.pauseClock(c, 20 * MIN);
    expect(clock.elapsed(c, 99 * MIN)).toBe(10 * MIN);
    c = clock.resumeClock(c, 100 * MIN);
    c = clock.resumeClock(c, 105 * MIN);
    expect(clock.elapsed(c, 110 * MIN)).toBe(20 * MIN);
    expect(clock.remaining(c, 110 * MIN)).toBe(35 * MIN);
  });

  it("does not double count a stage that is revisited", () => {
    let c = clock.newClock(55, 0);
    c = clock.focusClock(c, { issueId: "a", stage: "identify" }, 5 * MIN);
    c = clock.focusClock(c, { issueId: "a", stage: "discuss" }, 8 * MIN);
    c = clock.focusClock(c, { issueId: "a", stage: "identify" }, 12 * MIN);
    c = clock.focusClock(c, { issueId: "a", stage: "identify" }, 13 * MIN);
    c = clock.pauseClock(c, 14 * MIN);
    c = clock.resumeClock(c, 50 * MIN);
    expect(clock.stageElapsed(c, "a", "identify", 51 * MIN)).toBe(6 * MIN);
    expect(clock.stageElapsed(c, "a", "discuss", 51 * MIN)).toBe(4 * MIN);
    expect(clock.issueElapsed(c, "a", 51 * MIN)).toBe(10 * MIN);
    // Five minutes of prioritizing belong to the session but to no issue.
    expect(clock.elapsed(c, 51 * MIN)).toBe(15 * MIN);
  });

  it("warns, runs into overtime and accepts more time", () => {
    let c = clock.newClock(55, 0);
    expect(clock.clockState(c, 49 * MIN, 5)).toBe("normal");
    expect(clock.clockState(c, 50 * MIN, 5)).toBe("warning");
    expect(clock.clockState(c, 55 * MIN, 5)).toBe("overtime");
    expect(clock.formatRemaining(clock.remaining(c, 57 * MIN))).toBe("+2:00");
    c = clock.addTime(c, 5);
    expect(clock.remaining(c, 57 * MIN)).toBe(3 * MIN);
    c = clock.setRemaining(c, 12, 57 * MIN);
    expect(clock.remaining(c, 57 * MIN)).toBe(12 * MIN);
  });

  it("never runs backwards if the computer clock is set back", () => {
    expect(clock.elapsed(clock.newClock(55, 10 * MIN), 0)).toBe(0);
  });
});

describe("dates", () => {
  it("adds seven days across month, year, leap day and daylight saving boundaries", () => {
    expect(addDays("2026-01-28", 7)).toBe("2026-02-04");
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDays("2028-02-26", 7)).toBe("2028-03-04");
    expect(addDays("2026-03-05", 7)).toBe("2026-03-12");
  });
  it("uses the team's calendar, not UTC", () => {
    const lateEvening = Date.parse("2026-02-01T02:30:00Z");
    expect(localDate(lateEvening, "America/New_York")).toBe("2026-01-31");
    expect(localDate(lateEvening, "UTC")).toBe("2026-02-01");
  });
  it("rejects impossible dates", () => {
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("")).toBe(false);
  });
});

describe("priorities", () => {
  it("moves, replaces and clears without duplicates", () => {
    let p: Priorities = [null, null, null];
    p = assignRank(p, "a", 1);
    p = assignRank(p, "b", 2);
    p = assignRank(p, "a", 2);
    expect(p).toEqual([null, "a", null]);
    expect(assignRank(p, "a", 2)).toEqual([null, null, null]);
    expect(prioritiesProblem(["a", "a", null])).toMatch(/only one rank/);
  });
});

describe("outcomes", () => {
  const people = new Set(["p1"]);
  const base = newDraft("d");
  const action = { key: "a", description: "Publish the checklist", ownerId: "p1", dueDate: "2026-02-04" };

  it("lets a decision stand alone but needs its text", () => {
    expect(validateDraft({ ...base, outcome: "solved_decision" }, people)).toHaveProperty("decision");
    expect(validateDraft({ ...base, outcome: "solved_decision", decision: "Yes" }, people)).toEqual({});
  });
  it("rejects a missing owner, an outside owner and a missing date", () => {
    const d = { ...base, outcome: "solved_actions" as const, decision: "Yes" };
    expect(validateDraft(d, people)).toHaveProperty("actions");
    expect(validateDraft({ ...d, actions: [{ ...action, ownerId: null }] }, people)).toHaveProperty(["a.owner"]);
    expect(validateDraft({ ...d, actions: [{ ...action, ownerId: "p9" }] }, people)).toHaveProperty(["a.owner"]);
    expect(validateDraft({ ...d, actions: [{ ...action, dueDate: "" }] }, people)).toHaveProperty(["a.due"]);
    expect(validateDraft({ ...d, actions: [action] }, people)).toEqual({});
  });
  it("needs a reason, a return path and a person for follow-ups", () => {
    const d = { ...base, outcome: "follow_up" as const };
    expect(Object.keys(validateDraft(d, people)).sort()).toEqual(["bringBack", "detail", "reviewDate"]);
    expect(validateDraft({ ...d, detail: "Board", nextStep: "Ask", bringBackById: "p1" }, people)).toEqual({});
  });
});

describe("follow-through", () => {
  it("counts actions due in the seven days ending today, and ignores withdrawn ones", () => {
    const a = (dueDate: string, status: "open" | "done" | "withdrawn") => ({ dueDate, status }) as Action;
    const actions = [a("2026-03-04", "done"), a("2026-02-26", "open"), a("2026-02-25", "done"), a("2026-03-05", "open"), a("2026-03-01", "withdrawn")];
    expect(completion(actions, "2026-03-04")).toEqual({ done: 1, total: 2 });
    expect(completion(actions, "2026-03-04", 28)).toEqual({ done: 2, total: 3 });
    expect(completion([], "2026-03-04")).toEqual({ done: 0, total: 0 });
  });
});

describe("inbox sorting", () => {
  it("orders by each choice, with blanks last", () => {
    const i = (id: string, order: number, receivedAt: number, senderName: string) => ({ id, order, receivedAt, senderName, createdAt: 0 }) as unknown as InboxItem;
    const items = [i("a", 2, 10, ""), i("b", 1, 30, "Zoe"), i("c", 3, 20, "Ana")];
    const ids = (sort: Parameters<typeof sortInbox>[1]) => sortInbox(items, sort, (x) => x.senderName).map((x) => x.id).join("");
    expect([ids("manual"), ids("newest"), ids("oldest"), ids("person")]).toEqual(["bac", "bca", "acb", "cba"]);
  });
  it("matches a name only when one active person has it", () => {
    const p = (id: string, name: string, active = true) => ({ id, name, active }) as Person;
    const people = [p("1", "Ana Ruiz"), p("2", "Ben"), p("3", "ben"), p("4", "Cal", false)];
    expect(["ana  ruiz ", "Ben", "Cal", "", "Ana"].map((n) => matchPerson(n, people))).toEqual(["1", null, null, null, null]);
  });
});
