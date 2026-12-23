import { expect, type Page } from "@playwright/test";

export const goHome = async (page: Page) => {
  await page.getByRole("link", { name: "Switch client" }).click();
  await expect(page.getByRole("heading", { name: "Clients", level: 1 })).toBeVisible();
};

export async function loadDemos(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Load demo workspaces" }).click();
  await expect(page.getByRole("heading", { name: "Harbor Concierge Care" })).toBeVisible();
}

export async function openSession(page: Page, team: string) {
  await page.getByRole("button", { name: new RegExp(`(Start|Resume) IDS for ${team}`) }).click();
}

export async function startDemo(page: Page, team = "Leadership Team") {
  await openSession(page, team);
  const facilitator = page.getByLabel("Facilitator");
  await expect(facilitator).toBeVisible();
  if (!(await facilitator.inputValue())) await facilitator.fill("Test advisor");
  await page.getByRole("button", { name: "Start IDS", exact: true }).click();
  await expect(page.getByTestId("countdown")).toBeVisible();
}

export async function createClient(page: Page, client: string, team: string, roster = "") {
  await page.getByRole("button", { name: "New client" }).first().click();
  await page.getByLabel("Client name").fill(client);
  await page.getByLabel("First team name").fill(team);
  if (roster) await page.getByLabel("People (optional)").fill(roster);
  await page.getByRole("button", { name: "Create client" }).click();
  await expect(page.getByTestId("workspace-name")).toHaveText(`${client} / ${team}`);
}

export const rank = (page: Page, issue: string, n: number) =>
  page.getByRole("group", { name: `Rank ${issue}` }).getByRole("button", { name: `Priority ${n}` }).click();

export const work = async (page: Page, n: number) => {
  await page.getByRole("button", { name: `Work on number ${n}` }).click();
  await expect(page.getByLabel("The real issue")).toBeVisible();
};
export const stage = async (page: Page, name: string) => {
  const button = page.getByRole("group", { name: "Stage" }).getByRole("button", { name });
  await button.click();
  await expect(button).toHaveAttribute("aria-current", "step");
};
export const saved = (page: Page) => expect(page.getByTestId("save-state").first()).toHaveText("Saved");
export const outcome = (page: Page, name: string) => page.getByRole("radio", { name }).check();

export async function fillAction(page: Page, n: number, what: string, who: string) {
  const row = page.getByRole("group", { name: `Action ${n}` });
  await row.getByLabel("What").fill(what);
  await row.getByLabel("Who").selectOption({ label: who });
}

export async function readBackAndConfirm(page: Page) {
  await page.getByRole("button", { name: "Read it back" }).click();
  await page.getByRole("button", { name: "Yes, confirm" }).click();
}

export const seconds = (text: string) => {
  const sign = text.startsWith("+") ? -1 : 1;
  return sign * text.replace("+", "").split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
};
export const left = async (page: Page) => seconds(await page.getByTestId("countdown").innerText());
