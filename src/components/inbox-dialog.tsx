"use client";

import { useId, useState } from "react";
import { sourceLabel } from "@/domain/rules";
import { ISSUE_SOURCES, type InboxItem } from "@/domain/types";
import { useWorkspace } from "@/lib/data";
import { announce, saves } from "@/lib/saves";
import { Received } from "./received";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Field, Select, Textarea } from "./ui/field";

/** Tidies one submission. The words as received stay below, unchanged. */
export function InboxDialog({ item, parts, onClose }: { item: InboxItem; parts: InboxItem[]; onClose: () => void }) {
  const { w, repo } = useWorkspace();
  const id = useId();
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={onClose} title="Prepare this item" wide>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const add = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "add";
          const form = new FormData(e.currentTarget);
          const get = (k: string) => String(form.get(k) ?? "");
          setBusy(true);
          const ok = await saves.perform(async () => {
            await repo.updateInbox(item.id, {
              title: get("title"),
              submitterId: get("by") || null,
              source: get("source"),
              horizon: get("horizon") === "long" ? "long" : "near",
            });
            if (add) await repo.acceptInbox([item.id]);
            return true;
          });
          setBusy(false);
          if (!ok) return;
          announce(add ? "Added to the Issues List." : "Saved in the inbox.");
          onClose();
        }}
      >
        <Field id={`${id}-t`} label="Wording for the Issues List" hint="The room will see this wording, not the original.">
          {(a) => <Textarea {...a} name="title" required defaultValue={item.title} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id={`${id}-by`} label="Raised by" hint={!item.submitterId && item.senderName ? `Sent by ${item.senderName}` : undefined}>
            {(a) => (
              <Select {...a} name="by" defaultValue={item.submitterId ?? ""}>
                <option value="">Not recorded</option>
                {w.people.filter((p) => p.active || p.id === item.submitterId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            )}
          </Field>
          <Field id={`${id}-s`} label="Came from">
            {(a) => (
              <Select {...a} name="source" defaultValue={item.source}>
                <option value="">Not recorded</option>
                {ISSUE_SOURCES.map((s) => <option key={s} value={s}>{sourceLabel(s, w.team.settings.content.terms)}</option>)}
              </Select>
            )}
          </Field>
          <Field id={`${id}-h`} label="List">
            {(a) => (
              <Select {...a} name="horizon" defaultValue={item.horizon}>
                <option value="near">Near-term</option>
                <option value="long">Long-term</option>
              </Select>
            )}
          </Field>
        </div>
        <section aria-label="As received" className="space-y-2">
          <h3 className="text-sm font-medium">As received</h3>
          <Received items={[item, ...parts]} />
        </section>
        <div className="flex flex-wrap justify-end gap-3">
          <Button type="submit" disabled={busy}>Save in inbox</Button>
          <Button type="submit" value="add" variant="primary" disabled={busy}>Save and add to list</Button>
        </div>
      </form>
    </Dialog>
  );
}
