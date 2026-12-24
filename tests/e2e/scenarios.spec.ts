import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import * as h from "./helpers";

const ONBOARD = "New hires get conflicting onboarding instructions";
const MENTOR = "Mentor check-ins are being skipped";
const CAPACITY = "We cannot onboard more than two people a month";
const APPROVE = "Unclear who can approve schedule exceptions";

const problems: string[] = [];
test.beforeEach(({ page }) => {
  problems.length = 0;
  page.on("pageerror", (e) => problems.push(e.message));
});
test.afterEach(() => expect(problems).toEqual([]));

test("1. a new client starts clean and its wording stays its own", async ({ page }) => {
  await h.loadDemos(page);
  await h.createClient(page, "Fresh Start Co", "Founders");
  await expect(page.getByText("Nothing on the list. Type the first issue above.")).toBeVisible();
  await page.getByRole("link", { name: "Actions" }).click();
  await expect(page.getByText("No open actions")).toBeVisible();
  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByText("No finished sessions yet")).toBeVisible();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "People" })).toBeVisible();
  await expect(page.getByText("Renee")).toHaveCount(0);

  await page.getByText("Adjust wording and defaults for this team").click();
  await page.getByLabel("Question for choosing priorities").fill("Fresh Start question?");
  await page.getByRole("button", { name: "Save for this team" }).click();
  await expect(page.getByText("Saved for this team's future sessions.")).toBeVisible();

  await h.goHome(page);
  await page.getByRole("link", { name: "Playbooks" }).click();
  await page.getByRole("button", { name: "Duplicate Weekly session, 55 minutes" }).click();
  await expect(page.getByLabel("Question for choosing priorities")).toHaveValue(/If we could solve only one issue/);
  await page.getByLabel("Playbook name").fill("Retreat day");
  await page.getByLabel("Session length (minutes)").fill("120");
  await page.getByRole("button", { name: "Save playbook" }).click();
  await expect(page.getByRole("heading", { name: "Retreat day" })).toBeVisible();

  await page.getByRole("link", { name: "Clients" }).click();
  await h.startDemo(page);
  await expect(page.getByRole("heading", { name: /If we could solve only one issue/ })).toBeVisible();
  await h.goHome(page);
  await h.startDemo(page, "Founders");
  await expect(page.getByRole("heading", { name: "Fresh Start question?" })).toBeVisible();
});

test("2. drafts, order, tangent and time survive a refresh", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-01-28T15:00:00Z") });
  await h.loadDemos(page);
  await h.startDemo(page);
  expect(await h.left(page)).toBeGreaterThan(54 * 60);
  // N opens quick add, but never while typing.
  await page.keyboard.press("n");
  await page.getByLabel("Issue", { exact: true }).fill("Brand new concern");
  await page.keyboard.press("Enter");
  await h.rank(page, ONBOARD, 1);
  await h.rank(page, MENTOR, 2);
  await h.rank(page, "Brand new concern", 3);
  await h.work(page, 1);
  await page.getByLabel("The real issue").pressSequentially("Nobody owns the first two weeks");
  await h.stage(page, "Discuss");
  const notes = page.getByLabel("Shared notes");
  await notes.pressSequentially("Two lists in circulation, not one");
  await notes.press("Home");
  await page.clock.runFor(60_000);
  const before = await h.left(page);

  await page.getByRole("button", { name: "Tangent" }).click();
  await page.getByLabel("Issue", { exact: true }).fill("Parking for new hires");
  await page.getByRole("button", { name: "Capture and return" }).click();
  await expect(notes).toBeFocused();
  expect(await notes.evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(0);
  await expect(notes).toHaveValue("Two lists in circulation, not one");
  expect(before - (await h.left(page))).toBeLessThan(10);

  await h.stage(page, "Identify");
  await h.saved(page);
  await page.clock.runFor(30_000);
  const reloadAt = await h.left(page);
  await page.reload();
  await expect(page.getByLabel("The real issue")).toHaveValue("Nobody owns the first two weeks");
  await expect(page.getByLabel("Shared notes")).toHaveValue("Two lists in circulation, not one");
  await expect(page.getByRole("button", { name: "Identify" })).toHaveAttribute("aria-current", "step");
  await expect(page.getByRole("list").filter({ hasText: MENTOR }).first()).toContainText("Brand new concern");
  await expect(page.getByText("Tangent from this:")).toBeVisible();
  const after = await h.left(page);
  expect(after).toBeLessThanOrEqual(reloadAt);
  expect(reloadAt - after).toBeLessThan(10);
});

test("3. pause, reload, resume and overtime keep exact time", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-01-28T15:00:00Z") });
  await h.loadDemos(page);
  await h.startDemo(page);
  await page.clock.pauseAt(new Date("2026-01-28T15:10:00Z"));
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  const paused = await h.left(page);
  await page.clock.setFixedTime(new Date("2026-01-28T17:00:00Z"));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Pick up where you left off" })).toBeVisible();
  await page.getByRole("button", { name: "Resume IDS" }).click();
  await expect(page.getByTestId("countdown")).toBeVisible();
  expect(Math.abs((await h.left(page)) - paused)).toBeLessThanOrEqual(1);

  const jump = async (iso: string) => {
    await page.clock.setFixedTime(new Date(iso));
    await page.reload();
    await expect(page.getByTestId("countdown")).toBeVisible();
  };
  await jump("2026-01-28T17:42:00Z");
  await expect(page.getByText("5 minutes or less left")).toBeVisible();
  await jump("2026-01-28T17:50:00Z");
  await expect(page.getByText("Time is up. Keep going or wrap up.")).toBeVisible();
  expect(Math.abs((await h.left(page)) - (paused - 50 * 60))).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "+5 min" }).click();
  await expect(async () => expect(Math.abs((await h.left(page)) - (paused - 45 * 60))).toBeLessThanOrEqual(1)).toPass();
  await h.rank(page, ONBOARD, 1);
  await h.work(page, 1);
  await expect(page.getByLabel("The real issue")).toBeVisible();
});

test("4. actions are validated, dated and linked, and related issues need a yes", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-01-28T15:00:00Z") });
  await h.loadDemos(page);
  await h.startDemo(page);
  await h.rank(page, ONBOARD, 1);
  await h.rank(page, APPROVE, 2);
  await h.work(page, 1);
  await page.getByLabel("The real issue").fill("Nobody owns the first two weeks of onboarding");
  await h.stage(page, "Solve");
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await h.outcome(page, "Solved with actions");
  await page.getByLabel("The decision").fill("Tom owns the first two weeks");
  const first = page.getByRole("group", { name: "Action 1" });
  await expect(first.getByLabel("By when")).toHaveValue("2026-02-04");
  await page.getByRole("button", { name: "Read it back" }).click();
  await expect(page.getByText("Choose one accountable person.")).toBeVisible();
  await h.fillAction(page, 1, "Publish one onboarding checklist", "Priya Nair");
  await first.getByLabel("By when").fill("");
  await page.getByRole("button", { name: "Read it back" }).click();
  await expect(page.getByText("Choose a due date.")).toBeVisible();
  await first.getByLabel("By when").fill("2026-02-04");
  await page.getByRole("button", { name: "Add action" }).click();
  await h.fillAction(page, 2, "Tell both teams which list to use", "Tom Okafor");
  await page.getByRole("button", { name: "Read it back" }).click();
  await expect(page.getByTestId("read-back")).toContainText("Does this actually solve the issue?");
  await page.getByRole("button", { name: "Yes, confirm" }).dblclick();

  await expect(page.getByRole("heading", { name: "Does this decision also resolve another issue?" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Linked issues" })).toContainText(MENTOR);
  await page.getByRole("button", { name: `Also resolved? ${MENTOR}` }).click();
  await page.getByRole("button", { name: "Yes, this is resolved too" }).click();
  await expect(page.getByText(`${MENTOR}: also resolved`)).toBeVisible();
  await page.getByText(/Check the rest of the list/).click();
  await page.getByRole("button", { name: `Also resolved? ${CAPACITY}` }).click();
  await page.getByRole("button", { name: "Leave it open" }).click();
  await expect(page.getByText("Staying open")).toBeVisible();

  await page.getByRole("button", { name: `Next: ${APPROVE}` }).click();
  await h.stage(page, "Solve");
  await h.outcome(page, "Solved by decision");
  await page.getByLabel("The decision").fill("Marcus approves all exceptions");
  await h.readBackAndConfirm(page);
  await expect(page.getByText("Solved by decision").first()).toBeVisible();

  await page.getByRole("link", { name: "Issues" }).click();
  await expect(page.getByRole("button", { name: CAPACITY, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: MENTOR, exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Actions" }).click();
  await expect(page.getByText("Publish one onboarding checklist")).toHaveCount(1);
});

test("5 and 6. research carries over once, records hold, and private text never leaks", async ({ page }) => {
  const PRIVATE = "PRIVATE-owl-note";
  const PHRASE = "Bluefin-harbor-phrase";
  await h.loadDemos(page);
  await h.startDemo(page);
  await h.rank(page, ONBOARD, 1);
  await h.rank(page, APPROVE, 2);
  await h.work(page, 1);
  await page.getByLabel(/Advisor only/).fill(PRIVATE);
  await page.getByLabel("The real issue").fill(`Nobody owns onboarding ${PHRASE}`);

  await page.getByRole("button", { name: "Present" }).click();
  await expect(page.getByRole("button", { name: "Exit presentation" })).toBeVisible();
  await expect(page.getByLabel("The real issue")).toHaveValue(`Nobody owns onboarding ${PHRASE}`);
  await expect(page.getByRole("link", { name: "Switch client" })).toHaveCount(0);
  await expect(page.getByLabel(/Advisor only/)).toHaveCount(0);
  const html = await page.evaluate(() => document.body.innerHTML + [...document.querySelectorAll("textarea,input")].map((e) => (e as HTMLInputElement).value).join());
  expect(html).not.toContain(PRIVATE);
  expect(html).not.toContain("Summit Fabrication");
  await page.getByRole("button", { name: "Exit presentation" }).click();
  await expect(page.getByLabel(/Advisor only/)).toHaveValue(PRIVATE);

  await h.stage(page, "Solve");
  await h.outcome(page, "More information needed");
  await page.getByLabel("The question to answer").fill("How many lists exist?");
  await h.fillAction(page, 1, "Collect every onboarding list", "Priya Nair");
  await h.readBackAndConfirm(page);
  await page.getByRole("button", { name: `Next: ${APPROVE}` }).click();
  await h.stage(page, "Solve");
  await h.outcome(page, "Solved by decision");
  await page.getByLabel("The decision").fill("Marcus approves exceptions");
  await h.readBackAndConfirm(page);
  await page.getByRole("button", { name: "Finish the session" }).click();

  await expect(page.getByTestId("recap")).toContainText("Collect every onboarding list");
  await page.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByText("Recap copied.")).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain(PHRASE);
  expect(copied).toContain("Maple Creek Advisors");
  expect(copied).not.toContain(PRIVATE);
  await page.emulateMedia({ media: "print" });
  const printed = await page.locator("body").innerText();
  expect(printed).toContain("Collect every onboarding list");
  expect(printed).not.toContain(PRIVATE);
  expect(printed).not.toContain("Switch client");
  await page.emulateMedia({ media: "screen" });

  // Saving twice makes one record.
  await page.getByRole("button", { name: "Finish and save record" }).dblclick();
  await expect(page.getByRole("heading", { name: "Where the actions stand today" })).toBeVisible();
  await expect(page.getByTestId("recap")).not.toContainText(PRIVATE);

  // Later edits do not rewrite the record.
  await page.getByRole("link", { name: "Actions" }).click();
  await page.getByRole("button", { name: "Edit: Collect every onboarding list" }).click();
  await page.getByLabel("What will be done").fill("Collect lists from both offices");
  await page.getByRole("button", { name: "Save action" }).click();
  await expect(page.getByText("Collect lists from both offices")).toHaveCount(1);
  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByRole("main").getByRole("link")).toHaveCount(2);
  await page.getByLabel("Search this team's sessions").fill(PRIVATE);
  await expect(page.getByText("No session matches that search")).toBeVisible();
  await page.getByLabel("Search this team's sessions").fill(PHRASE);
  await page.getByRole("main").getByRole("link").first().click();
  await expect(page.getByTestId("recap")).toContainText("Collect every onboarding list");
  await page.getByRole("button", { name: "Edit wording" }).click();
  await page.getByLabel("Opening note (optional)").fill("Thank you for a direct conversation.");
  await page.getByRole("button", { name: "Save revision" }).click();
  await expect(page.getByRole("button", { name: "Edit wording" })).toBeVisible();
  await expect(page.getByTestId("recap")).toContainText("Thank you for a direct conversation.");
  await page.getByLabel("Recap version").selectOption({ label: "Original record" });
  await expect(page.getByTestId("recap")).not.toContainText("Thank you");

  // The next meeting: open work returns once and solved work stays closed.
  await page.getByRole("link", { name: "Session" }).click();
  await expect(page.getByRole("region", { name: "Preparation" }).getByText("Collect lists from both offices")).toHaveCount(1);
  await page.getByRole("button", { name: "Start IDS", exact: true }).click();
  await expect(page.getByRole("group", { name: `Rank ${ONBOARD}` })).toHaveCount(1);
  await expect(page.getByRole("group", { name: `Rank ${APPROVE}` })).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(PRIVATE);
  await h.goHome(page);

  // Neither phrase reaches another team or client.
  for (const team of ["Field Operations Team", "Plant Leadership"]) {
    await page.getByRole("link", { name: team }).click();
    await expect(page.getByTestId("workspace-name")).toContainText(team);
    for (const tab of ["Issues", "Actions", "History", "Settings", "Session"]) {
      await page.getByRole("navigation", { name: "Team" }).getByRole("link", { name: tab }).click();
      await expect(page.getByRole("main")).toBeVisible();
      const seen = await page.evaluate(() => document.body.innerHTML);
      expect(seen).not.toContain(PRIVATE);
      expect(seen).not.toContain(PHRASE);
    }
    await h.goHome(page);
  }
});

test("7. two clients on consecutive days, then back to the first", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-01-26T15:00:00Z") });
  await h.loadDemos(page);
  await h.createClient(page, "Own Client", "Own Team", "Ana\nBen");
  await page.getByLabel("Add a near-term issue").fill("Keep this issue");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Keep this issue", exact: true })).toBeVisible();
  await h.goHome(page);

  await h.startDemo(page);
  await h.rank(page, ONBOARD, 1);
  await h.rank(page, MENTOR, 2);
  await h.work(page, 1);
  await page.getByLabel("The real issue").fill("Unfinished thought");
  const monday = await h.left(page);
  // Leaving straight after typing still saves, pauses and switches.
  await h.goHome(page);
  await expect(page.getByText(/Paused, .* left/)).toBeVisible();

  await page.clock.setSystemTime(new Date("2026-01-27T15:00:00Z"));
  await h.startDemo(page, "Plant Leadership");
  expect(await h.left(page)).toBeGreaterThan(59 * 60);
  await expect(page.getByText(ONBOARD)).toHaveCount(0);
  await h.rank(page, "Quotes go out without a material check", 1);
  await h.work(page, 1);
  await expect(page.getByLabel("The real issue")).toHaveValue("");
  await h.stage(page, "Solve");
  await h.outcome(page, "Solved by decision");
  await page.getByLabel("The decision").fill("Estimating checks stock first");
  await h.readBackAndConfirm(page);
  await page.getByRole("button", { name: "Finish the session" }).click();
  await page.getByRole("button", { name: "Finish and save record" }).click();
  await expect(page.getByRole("heading", { name: "Where the actions stand today" })).toBeVisible();
  await h.goHome(page);

  await page.clock.setSystemTime(new Date("2026-02-02T15:00:00Z"));
  await h.openSession(page, "Leadership Team");
  await expect(page.getByRole("heading", { name: "Pick up where you left off" })).toBeVisible();
  await page.getByRole("button", { name: "Resume IDS" }).click();
  await expect(page.getByLabel("The real issue")).toHaveValue("Unfinished thought");
  await expect(page.getByRole("complementary", { name: "Session issues" })).toContainText(MENTOR);
  expect(Math.abs((await h.left(page)) - monday)).toBeLessThan(10);
  await h.goHome(page);

  await page.getByRole("button", { name: "Reset demos" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reset demos" }).click();
  await expect(page.getByText("Demo workspaces are back to their starting point.")).toBeVisible();
  await expect(page.getByText(/Paused, /)).toHaveCount(0);
  await page.getByRole("link", { name: "Own Team" }).click();
  await expect(page.getByRole("button", { name: "Keep this issue", exact: true })).toBeVisible();
});

const breakStorage = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { put?: typeof IDBObjectStore.prototype.put };
    w.put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
const fixStorage = (page: Page) =>
  page.evaluate(() => {
    IDBObjectStore.prototype.put = (window as unknown as { put: typeof IDBObjectStore.prototype.put }).put;
  });

test("8a. a failed save is visible, blocks leaving and can be retried", async ({ page }) => {
  await h.loadDemos(page);
  await h.startDemo(page);
  await h.rank(page, ONBOARD, 1);
  await h.work(page, 1);
  await expect(page.getByLabel("The real issue")).toBeVisible();
  await h.saved(page);
  await breakStorage(page);
  await page.getByLabel("The real issue").fill("Text that must not vanish");
  await expect(page.getByRole("alert").filter({ hasText: "Not saved" })).toBeVisible();
  await page.getByRole("link", { name: "Switch client" }).click();
  await expect(page.getByText("Some text is not saved yet.", { exact: false })).toBeVisible();
  await expect(page.getByLabel("The real issue")).toHaveValue("Text that must not vanish");
  await fixStorage(page);
  await page.getByRole("button", { name: "Retry" }).click();
  await h.saved(page);
  await page.reload();
  await expect(page.getByLabel("The real issue")).toHaveValue("Text that must not vanish");
});

test("8b. a second tab follows along and cannot confirm twice", async ({ page, context }) => {
  await h.loadDemos(page);
  await h.startDemo(page);
  await h.rank(page, ONBOARD, 1);
  await h.work(page, 1);
  await h.stage(page, "Solve");
  await h.outcome(page, "Solved with actions");
  await page.getByLabel("The decision").fill("Tom owns it");
  await h.fillAction(page, 1, "Publish the checklist", "Tom Okafor");
  await h.saved(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: "Read it back" }).click();
  await page.getByRole("button", { name: "Read it back" }).click();
  await Promise.all([
    page.getByRole("button", { name: "Yes, confirm" }).click(),
    other.getByRole("button", { name: "Yes, confirm" }).click(),
  ]);
  for (const p of [page, other]) await expect(p.getByRole("heading", { name: "Does this decision also resolve another issue?" })).toBeVisible();
  await page.getByRole("link", { name: "Actions" }).click();
  await expect(page.getByText("Publish the checklist")).toHaveCount(1);
});

test("8c. the main flow works from the keyboard", async ({ page }) => {
  await h.loadDemos(page);
  await h.startDemo(page);
  const rankOne = page.getByRole("group", { name: `Rank ${ONBOARD}` }).getByRole("button", { name: "Priority 1" });
  await rankOne.focus();
  await page.keyboard.press("2");
  await expect(page.getByRole("group", { name: `Rank ${ONBOARD}` }).getByRole("button", { name: "Priority 2" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Work on number 2" }).focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("The real issue").focus();
  await page.keyboard.type("not a shortcut tn");
  await expect(page.getByLabel("The real issue")).toHaveValue("not a shortcut tn");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Discuss", exact: false }).first().focus();
  await page.keyboard.press("t");
  await expect(page.getByRole("dialog")).toContainText("Capture a tangent");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

for (const [name, width, height] of [["laptop", 1366, 768], ["projector", 1920, 1080], ["phone", 390, 844]] as const)
  test(`8d. ${name} layout fits and passes accessibility checks`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const check = async (label: string) => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(violations.map((v) => `${label}: ${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
      await page.screenshot({ path: `test-results/shots/${name}-${label}.png`, fullPage: name === "phone" });
    };
    await page.goto("/");
    await expect(page.getByText("No clients yet")).toBeVisible();
    await check("empty");
    await h.loadDemos(page);
    await check("home");
    await page.getByRole("link", { name: "Leadership Team", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Issues", level: 1 })).toBeVisible();
    await check("issues");
    await page.getByRole("navigation", { name: "Team" }).getByRole("link", { name: "Inbox" }).click();
    await page.getByRole("checkbox", { name: "Select: Tablets keep dying" }).check();
    await check("inbox");
    await page.getByRole("button", { name: /^Tablets keep dying/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await check("inbox-item");
    await page.keyboard.press("Escape");
    await page.getByRole("navigation", { name: "Team" }).getByRole("link", { name: "Actions" }).click();
    await expect(page.getByRole("region", { name: "Actions done" })).toContainText("1 of 2 actions");
    await check("actions");
    await page.getByRole("navigation", { name: "Team" }).getByRole("link", { name: "Settings" }).click();
    await expect(page.getByRole("heading", { name: "People" })).toBeVisible();
    await check("settings");
    await page.getByRole("navigation", { name: "Team" }).getByRole("link", { name: "Session" }).click();
    await expect(page.getByRole("button", { name: "Start IDS", exact: true })).toBeVisible();
    await check("start");
    await page.getByRole("button", { name: "Start IDS", exact: true }).click();
    await h.rank(page, ONBOARD, 1);
    await h.rank(page, MENTOR, 2);
    await h.rank(page, CAPACITY, 3);
    await expect(page.getByRole("button", { name: "Clear priority 3" })).toBeVisible();
    await check("prioritize");
    await h.work(page, 1);
    await page.getByLabel("The real issue").fill("Nobody owns the first two weeks of onboarding.");
    await page.getByRole("button", { name: "Offer a prompt" }).click();
    await h.saved(page);
    await check("identify");
    await h.stage(page, "Discuss");
    await expect(page.getByLabel("Shared notes")).toBeVisible();
    await check("discuss");
    await page.getByRole("button", { name: "Present" }).click();
    await expect(page.getByRole("button", { name: "Exit presentation" })).toBeVisible();
    await check("present");
    await page.getByRole("button", { name: "Exit presentation" }).click();
    await h.stage(page, "Solve");
    await h.outcome(page, "Solved with actions");
    await page.getByLabel("The decision").fill("Tom owns the first two weeks. Both teams use one checklist.");
    await h.fillAction(page, 1, "Publish the onboarding checklist", "Priya Nair");
    await check("solve");
    await page.getByRole("button", { name: "Read it back" }).click();
    await check("readback");
    await page.getByRole("button", { name: "Yes, confirm" }).click();
    await expect(page.getByRole("heading", { name: "Does this decision also resolve another issue?" })).toBeVisible();
    await check("after");
    await page.getByRole("button", { name: "Finish the session" }).click();
    await expect(page.getByTestId("recap")).toBeVisible();
    await page.getByLabel("Renee Alvarado").selectOption("7");
    await page.getByLabel("What would have made it better for Renee Alvarado?").fill("Start on time.");
    await page.getByLabel("Messages to share").fill("Tom owns onboarding.");
    await h.saved(page);
    await check("wrapup");
    if (name === "laptop") await page.pdf({ path: "test-results/shots/recap.pdf", format: "Letter" });
  });

test("8e. issues can be ranked and reordered by dragging", async ({ page }) => {
  await h.loadDemos(page);
  await page.getByRole("link", { name: "Leadership Team", exact: true }).click();
  const rows = page.getByRole("region", { name: "Near-term issues" }).getByRole("listitem");
  await expect(rows.first()).toContainText(ONBOARD);
  await rows.filter({ hasText: CAPACITY }).dragTo(rows.first());
  await expect(rows.first()).toContainText(CAPACITY);
  await page.getByRole("button", { name: `Move down: ${CAPACITY}` }).click();
  await expect(rows.first()).toContainText(ONBOARD);
  await page.getByRole("button", { name: "Start IDS" }).click();
  await page.getByRole("button", { name: "Start IDS", exact: true }).click();
  await page.getByRole("list", { name: "Open issues" }).getByRole("listitem").filter({ hasText: MENTOR }).dragTo(page.getByText("Not chosen").nth(1));
  await expect(page.getByRole("button", { name: "Work on number 2" })).toBeVisible();
});

test("9. completion rate, issue sources, ratings and messages", async ({ page }) => {
  await h.loadDemos(page);
  await page.getByRole("link", { name: "Leadership Team", exact: true }).click();

  // An off-track number goes on the list with its source and can be found by it.
  await page.getByRole("heading", { name: "Issues", level: 1 }).click();
  await page.keyboard.press("n");
  await page.getByLabel("Issue", { exact: true }).fill("On-time visits fell to 81 percent");
  await page.getByLabel("Came from (optional)").selectOption({ label: "Scorecard" });
  await page.getByRole("button", { name: "Add issue" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByLabel("Came from", { exact: true }).selectOption({ label: "Scorecard" });
  const near = page.getByRole("region", { name: "Near-term issues" }).getByRole("listitem");
  await expect(near).toHaveCount(3);
  await expect(near.last()).toContainText("On-time visits fell to 81 percent");

  const rate = page.getByRole("region", { name: "Actions done" });
  await page.getByRole("navigation", { name: "Team" }).getByRole("link", { name: "Actions" }).click();
  await expect(rate).toContainText("50% done: 1 of 2 actions");
  await page.getByRole("checkbox", { name: "Done: Review missed-call counts" }).click();
  await expect(rate).toContainText("100% done: 2 of 2 actions");

  await page.getByRole("navigation", { name: "Team" }).getByRole("link", { name: "Session" }).click();
  await expect(page.getByRole("region", { name: "Preparation" })).toContainText("We started ten minutes late.");
  await page.getByRole("button", { name: "Start IDS", exact: true }).click();
  await page.getByRole("button", { name: "Wrap up" }).click();
  await page.getByLabel("Renee Alvarado").selectOption("10");
  await page.getByLabel("Marcus Bell").selectOption("7");
  await page.getByLabel("What would have made it better for Marcus Bell?").fill("PRIVATE-reason");
  await page.getByLabel("Messages to share").fill("Visits start on time\nCall dispatch when late");
  const recap = page.getByTestId("recap");
  await expect(recap).toContainText("8.5 out of 10, from 2 people");
  await expect(recap).toContainText("Call dispatch when late");
  await expect(recap).not.toContainText("PRIVATE-reason");

  await page.getByRole("button", { name: "Present" }).click();
  await expect(page.getByRole("button", { name: "Exit presentation" })).toBeVisible();
  await expect(page.getByLabel("Marcus Bell")).toHaveCount(0);
  expect(await page.evaluate(() => document.body.innerHTML)).not.toContain("PRIVATE-reason");
  await page.getByRole("button", { name: "Exit presentation" }).click();
  await expect(page.getByLabel("What would have made it better for Marcus Bell?")).toHaveValue("PRIVATE-reason");

  await page.getByRole("button", { name: "Finish and save record" }).click();
  await expect(page.getByRole("heading", { name: "Where the actions stand today" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("PRIVATE-reason");
  await page.getByRole("button", { name: "Edit wording" }).click();
  await page.getByLabel("One message per line").fill("Visits start on time");
  await page.getByRole("button", { name: "Save revision" }).click();
  await expect(page.getByRole("button", { name: "Edit wording" })).toBeVisible();
  await expect(recap).not.toContainText("Call dispatch when late");
});

test("10. the inbox is sorted before anything reaches the list", async ({ page }) => {
  await h.loadDemos(page);
  await page.getByRole("link", { name: "Leadership Team", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Team" });
  await nav.getByRole("link", { name: "Inbox 5 waiting" }).click();
  const rows = page.getByRole("list", { name: "Inbox items" }).getByRole("listitem");
  const row = (text: string) => rows.filter({ hasText: text });
  await expect(rows).toHaveCount(5);
  await expect(row("dead tablets")).toContainText("Not on the roster");

  // Sort, search and arrange. The arrangement survives a reload.
  await page.getByLabel("Sort by").selectOption("newest");
  await expect(rows.first()).toContainText("mileage form");
  await page.getByLabel("Sort by").selectOption("manual");
  await row("mileage form").dragTo(rows.first());
  await expect(rows.first()).toContainText("mileage form");
  await page.getByRole("button", { name: "Move down: The field team" }).click();
  await expect(rows.nth(1)).toContainText("mileage form");
  await h.saved(page);
  await page.reload();
  await expect(rows.nth(1)).toContainText("mileage form");
  await page.getByLabel("Search the inbox").fill("tablets");
  await expect(rows).toHaveCount(2);

  // Two messages about one problem become one item. Both stay readable.
  await page.getByRole("checkbox", { name: "Select all" }).check();
  await page.getByRole("button", { name: "Combine" }).click();
  await page.getByLabel("Combine into").selectOption({ label: "Tablets keep dying in the middle of a visit" });
  await page.getByRole("dialog").getByRole("button", { name: "Combine" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Includes 1 more");
  await page.getByRole("button", { name: "Tablets keep dying in the middle of a visit", exact: true }).click();
  await expect(page.getByRole("region", { name: "As received" })).toContainText("Second time this week");
  await page.getByLabel("Wording for the Issues List").fill("Tablets do not last a full shift");
  await page.getByRole("button", { name: "Save and add to list" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByLabel("Search the inbox").fill("");
  await expect(rows).toHaveCount(3);

  // Set aside, dismiss, send, and take one back.
  await page.getByRole("button", { name: "Set aside: Can we talk" }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: "Dismiss: Three visits" }).click();
  await page.getByLabel("Reason (optional)").fill("Already on the Scorecard");
  await page.getByRole("dialog").getByRole("button", { name: "Dismiss" }).click();
  await expect(rows).toHaveCount(1);
  await page.getByRole("checkbox", { name: "Select: The field team" }).check();
  await page.getByRole("button", { name: "Send to team" }).click();
  await page.getByLabel("Team at Harbor Concierge Care").selectOption({ label: "Field Operations Team" });
  await page.getByRole("dialog").getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Nothing waiting")).toBeVisible();
  await page.getByLabel("Show", { exact: true }).selectOption("handled");
  await expect(row("Three visits")).toContainText("Dismissed: Already on the Scorecard");
  await expect(row("mileage form")).toContainText("Sent to Field Operations Team");
  await page.getByRole("button", { name: "Return to inbox: Three visits" }).click();
  await expect(row("Three visits")).toHaveCount(0);

  // New submissions, one per line.
  await page.getByLabel("Show", { exact: true }).selectOption("waiting");
  await page.getByLabel("Add submissions").fill("First new one\n\nSecond new one");
  await page.getByLabel("Sent by (optional)").fill("priya nair");
  await page.getByRole("button", { name: "Add to inbox" }).click();
  await expect(rows).toHaveCount(3);
  await expect(row("Second new one")).toContainText("Priya Nair");

  // Only the added item is on the list, and only its clean wording is shown to the room.
  await nav.getByRole("link", { name: "Issues", exact: true }).click();
  const near = page.getByRole("region", { name: "Near-term issues" });
  await expect(near).toContainText("Tablets do not last a full shift");
  await expect(near).not.toContainText("First new one");
  await near.getByRole("button", { name: "Tablets do not last a full shift", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Second time this week");
  await page.keyboard.press("Escape");
  await nav.getByRole("link", { name: "Session" }).click();
  await expect(page.getByRole("region", { name: "Preparation" })).toContainText("3 submissions are waiting");
  await page.getByRole("button", { name: "Start IDS", exact: true }).click();
  await h.rank(page, "Tablets do not last a full shift", 1);
  await h.work(page, 1);
  await page.getByRole("button", { name: "Present" }).click();
  await expect(page.getByRole("button", { name: "Exit presentation" })).toBeVisible();
  expect(await page.evaluate(() => document.body.innerHTML)).not.toMatch(/Second time this week|Jo Pruitt|First new one/);

  await page.getByRole("button", { name: "Exit presentation" }).click();
  await h.goHome(page);
  await page.getByRole("link", { name: "Field Operations Team", exact: true }).click();
  await nav.getByRole("link", { name: "Inbox 1 waiting" }).click();
  await expect(rows).toContainText("mileage form");
});

test("11. a backup brings a team back after the browser is cleared", async ({ page, browser }) => {
  await h.loadDemos(page);
  await page.getByRole("link", { name: "Leadership Team", exact: true }).click();
  await page.getByLabel("Add a near-term issue").fill("Only in the backup");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Only in the backup", exact: true })).toBeVisible();
  await page.getByRole("navigation", { name: "Team" }).getByRole("link", { name: "Settings" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download backup" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^Harbor-Concierge-Care_Leadership-Team_\d{4}-\d\d-\d\d\.json$/);
  const path = await download.path();

  const clean = await browser.newContext();
  const fresh = await clean.newPage();
  await fresh.goto("/");
  await expect(fresh.getByText("No clients yet")).toBeVisible();
  const restore = async () => {
    await fresh.getByRole("button", { name: "Restore a backup" }).click();
    await fresh.getByLabel("Backup file").setInputFiles(path);
    await expect(fresh.getByRole("dialog")).toContainText("Harbor Concierge Care / Leadership Team");
  };
  await fresh.getByRole("button", { name: "Restore a backup" }).click();
  await fresh.getByLabel("Backup file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("nope") });
  await expect(fresh.getByText("This is not a backup file from this app.")).toBeVisible();
  await expect(fresh.getByRole("button", { name: "Restore team" })).toBeDisabled();
  await fresh.keyboard.press("Escape");
  await restore();
  await fresh.getByRole("button", { name: "Restore team" }).click();
  await expect(fresh.getByRole("button", { name: "Only in the backup", exact: true })).toBeVisible();

  await h.goHome(fresh);
  await restore();
  await expect(fresh.getByText("This team is already here.")).toBeVisible();
  const { violations } = await new AxeBuilder({ page: fresh }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes[0]?.html} ${v.nodes[0]?.failureSummary}`)).toEqual([]);
  await fresh.screenshot({ path: "test-results/shots/restore.png" });
  await fresh.getByRole("button", { name: "Replace this team" }).click();
  await expect(fresh.getByRole("button", { name: "Only in the backup", exact: true })).toHaveCount(1);
  await clean.close();
});
