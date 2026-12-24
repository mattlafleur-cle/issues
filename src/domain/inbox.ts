import type { Id, InboxItem, Person } from "./types";

export const INBOX_SORTS = { manual: "My order", newest: "Newest first", oldest: "Oldest first", person: "Person", source: "Source" };
export type InboxSort = keyof typeof INBOX_SORTS;

/** Still needs a choice from the facilitator. */
export const isPending = (i: Pick<InboxItem, "status">) => i.status === "waiting" || i.status === "later";

export const byInboxOrder = (a: InboxItem, b: InboxItem) => a.order - b.order;

/** The roster member a typed name clearly belongs to. Never guesses between two people. */
export function matchPerson(name: string, people: readonly Person[]): Id | null {
  const plain = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  const found = people.filter((p) => p.active && plain(p.name) === plain(name));
  return found.length === 1 ? found[0]!.id : null;
}

/** Sorting only changes the view. Items without a person or source go last. */
export function sortInbox(items: readonly InboxItem[], sort: InboxSort, label: (i: InboxItem, by: "person" | "source") => string): InboxItem[] {
  const list = [...items].sort(byInboxOrder);
  if (sort === "newest") return list.sort((a, b) => b.receivedAt - a.receivedAt);
  if (sort === "oldest") return list.sort((a, b) => a.receivedAt - b.receivedAt);
  if (sort === "manual") return list;
  return list.sort((a, b) => {
    const [x, y] = [label(a, sort), label(b, sort)];
    return Number(!x) - Number(!y) || x.localeCompare(y);
  });
}
