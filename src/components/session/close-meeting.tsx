"use client";

import { DraftText } from "@/components/draft-text";
import { Card, Field, Select } from "@/components/ui/field";
import { averageRating, GOOD_RATING } from "@/domain/rules";
import type { Session } from "@/domain/types";
import { useWorkspace } from "@/lib/data";
import { saves } from "@/lib/saves";

/** Messages to share and a score from each person. Hidden while presenting. */
export function CloseMeeting({ session }: { session: Session }) {
  const { repo, nameOf } = useWorkspace();
  const rating = averageRating(session);
  return (
    <Card className="no-print grid gap-6 lg:grid-cols-2">
      <Field id="close-messages" label="Messages to share (optional)" hint="One per line. What should people outside this room hear? These go in the recap.">
        {(a) => (
          <DraftText {...a} className="min-h-28" saveKey={`messages:${session.id}`} value={session.messages} onSave={(messages) => repo.updateSession(session.id, { messages })} />
        )}
      </Field>
      <section aria-labelledby="close-rating">
        <h2 id="close-rating" className="text-sm font-medium">Rate the meeting, 1 to 10 (optional)</h2>
        <p className="text-sm text-muted">
          {rating ? `Average ${rating.average} from ${rating.count} of ${session.attendeeIds.length}. ` : ""}The recap shows the average, not who gave which score.
        </p>
        {session.attendeeIds.length === 0 && <p className="mt-2">No one is marked as in the room.</p>}
        <ul className="mt-2 space-y-2">
          {session.attendeeIds.map((id) => {
            const given = session.ratings[id];
            const name = nameOf(id);
            return (
              <li key={id} className="grid grid-cols-[1fr_5.5rem] items-center gap-x-3 gap-y-1.5">
                <label htmlFor={`rate-${id}`}>{name}</label>
                <Select
                  id={`rate-${id}`}
                  value={given?.score ?? ""}
                  onChange={(e) => void saves.perform(() => repo.rateMeeting(session.id, id, { score: e.target.value ? Number(e.target.value) : null }))}
                >
                  <option value=""></option>
                  {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => <option key={n}>{n}</option>)}
                </Select>
                {given && given.score < GOOD_RATING && (
                  <div className="col-span-2">
                    <DraftText
                      single
                      aria-label={`What would have made it better for ${name}?`}
                      placeholder="What would have made it better?"
                      saveKey={`rating:${session.id}:${id}`}
                      value={given.reason}
                      onSave={(reason) => repo.rateMeeting(session.id, id, { reason })}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </Card>
  );
}
