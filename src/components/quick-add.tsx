"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { sourceLabel } from "@/domain/rules";
import { ISSUE_SOURCES, type Id } from "@/domain/types";
import { useWorkspace } from "@/lib/data";
import { announce, saves } from "@/lib/saves";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Field, Input, Select } from "./ui/field";

type Kind = "issue" | "tangent" | "split";
interface Request {
  kind: Kind;
  /** The issue a tangent or split comes from. */
  from?: Id;
  sessionId?: Id | null;
}
const Context = createContext<(request: Request) => void>(() => undefined);
export const useQuickAdd = () => useContext(Context);

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

/** The same field may have moved to another panel while the dialog was open. */
function currentField(el: HTMLElement | null): HTMLElement | null {
  const key = el?.dataset.saveKey;
  if (!el || el.isConnected || !key) return el;
  return document.querySelector<HTMLElement>(`[data-save-key="${CSS.escape(key)}"]`);
}

/** Adds an issue from anywhere and puts the cursor back where it was. */
export function QuickAddProvider({ children }: { children: ReactNode }) {
  const { w, repo } = useWorkspace();
  const [request, setRequest] = useState<Request | null>(null);
  const [busy, setBusy] = useState(false);
  const lastField = useRef<HTMLElement | null>(null);
  const id = useId();

  const session = w.sessions.find((s) => s.status === "active");
  const working = session?.phase === "work" ? session.currentIssueId : null;

  const show = useCallback((r: Request) => setRequest(r), []);

  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('[role="dialog"]')) return;
      // Pressing a button right after typing should still return to the text.
      if (isTyping(el)) lastField.current = el;
      else if (!el.closest("[data-quick-add]")) lastField.current = null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || isTyping(e.target) || document.querySelector('[role="dialog"]')) return;
      const key = e.key.toLowerCase();
      if (key === "n") show({ kind: "issue", sessionId: session?.id });
      else if (key === "t" && working) show({ kind: "tangent", from: working, sessionId: session?.id });
      else return;
      e.preventDefault();
    };
    document.addEventListener("focusin", onFocus);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("keydown", onKey);
    };
  }, [show, session?.id, working]);

  const terms = (session?.content ?? w.team.settings.content).terms;
  const tangent = terms.tangent;
  const copy = useMemo(
    () =>
      ({
        issue: { title: "Add an issue", hint: "A few words are enough.", button: "Add issue", done: "Added to the Issues List." },
        tangent: { title: `Capture a ${tangent.toLowerCase()}`, hint: "It goes on the Issues List, linked to this issue. The clock and discussion carry on.", button: "Capture and return", done: "Captured for later. Back to the issue." },
        split: { title: "Split off a second issue", hint: "It keeps a link back to this one.", button: "Split off", done: "Split off and linked." },
      })[request?.kind ?? "issue"],
    [request?.kind, tangent],
  );

  return (
    <Context.Provider value={show}>
      {children}
      <Dialog open={!!request} onOpenChange={() => setRequest(null)} title={copy.title} description={copy.hint} returnFocus={() => currentField(lastField.current)}>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || !request) return;
            const form = new FormData(e.currentTarget);
            setBusy(true);
            const added = await saves.perform(() =>
              repo.addIssue(
                { title: String(form.get("title")), submitterId: String(form.get("by")) || null, source: String(form.get("source") ?? ""), horizon: form.get("long") ? "long" : "near" },
                { sessionId: request.sessionId, linkTo: request.from, kind: request.kind === "issue" ? undefined : request.kind },
              ),
            );
            setBusy(false);
            if (!added) return;
            announce(copy.done);
            setRequest(null);
          }}
        >
          <Field id={`${id}-title`} label="Issue">
            {(a) => <Input {...a} name="title" required autoFocus autoComplete="off" />}
          </Field>
          <div className="grid grid-cols-2 items-end gap-4">
            <Field id={`${id}-by`} label="Raised by (optional)">
              {(a) => (
                <Select {...a} name="by" defaultValue="">
                  <option value="">Not recorded</option>
                  {w.people.filter((p) => p.active).map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
              )}
            </Field>
            {request?.kind === "issue" && (
              <Field id={`${id}-source`} label="Came from (optional)">
                {(a) => (
                  <Select {...a} name="source" defaultValue="">
                    <option value="">Not recorded</option>
                    {ISSUE_SOURCES.map((s) => <option key={s} value={s}>{sourceLabel(s, terms)}</option>)}
                  </Select>
                )}
              </Field>
            )}
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" name="long" className="size-4" /> Long-term
            </label>
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={busy}>{copy.button}</Button>
          </div>
        </form>
      </Dialog>
    </Context.Provider>
  );
}
