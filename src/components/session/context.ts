import type { AudienceView } from "@/domain/projection";
import type { Session, SessionIssue } from "@/domain/types";

/** Handed to each live screen. The main column shows the audience view in both modes. */
export interface LiveProps {
  session: Session;
  view: AudienceView;
  work: SessionIssue | null;
  present: boolean;
}
