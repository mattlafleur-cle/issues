import type { Firm, Playbook, PlaybookContent, Terminology } from "@/domain/types";

/* Firm identity, terminology and facilitation copy are separate constants on purpose. */

export const FIRM: Firm = {
  id: "firm-maple-creek",
  name: "Maple Creek Advisors",
  productLabel: "Maple Creek Advisors | IDS",
  defaultFacilitator: "",
  defaultPlaybookId: "pb-weekly-55",
};

export const TERMINOLOGY: Terminology = {
  block: "IDS",
  realIssue: "The real issue",
  tangent: "Tangent",
  quarterlyPriority: "Quarterly Rock",
};

const content = (durationMin: number): PlaybookContent => ({
  terms: { ...TERMINOLOGY },
  prioritize: {
    question: "If we could solve only one issue today, which would make the greatest difference?",
    optionalPrompt: "What needs to change this week for us to survive or thrive?",
  },
  stages: [
    {
      key: "identify",
      label: "Identify",
      question: "What is really going on here?",
      guidance: "Hear the issue from the person who raised it. Then agree on one sentence that names the cause.",
      prompts: [
        "What keeps happening?",
        "What is causing it?",
        "What are we avoiding saying?",
        "If we fixed what is written here, would the problem stop?",
        "Is this one issue or two?",
      ],
    },
    {
      key: "discuss",
      label: "Discuss",
      question: "What does the group need to hear before deciding?",
      guidance: "Make each point once. Hear from people who have not spoken yet.",
      prompts: [
        "Who sees this differently?",
        "Who have we not heard from?",
        "Do we have enough information to decide?",
        "What have we already tried?",
        "Are we still talking about the real issue?",
      ],
    },
    {
      key: "solve",
      label: "Solve",
      question: "What have we decided?",
      guidance: "Say the decision out loud. Then agree who will do what, by when.",
      prompts: [
        "Who will do what, by when?",
        "Who outside this room needs to know?",
        "What is the smallest first step?",
        "What could stop this from happening?",
      ],
    },
  ],
  solveCheck: "Does this actually solve the issue?",
  timing: { durationMin, warningMin: 5, actionDueDays: 7 },
});

export const shippedPlaybooks = (now: number): Playbook[] =>
  [
    {
      id: "pb-weekly-55",
      name: "Weekly session, 55 minutes",
      description: "The usual weekly block, leaving five minutes for recognition before the close.",
      content: content(55),
    },
    {
      id: "pb-weekly-60",
      name: "Weekly session, 60 minutes",
      description: "The standard hour of problem solving inside a weekly leadership meeting.",
      content: content(60),
    },
    {
      id: "pb-standalone",
      name: "Standalone session",
      description: "Problem solving on its own, at a planning day or a retreat. Set the length when you start.",
      content: content(45),
    },
  ].map((p) => ({ ...p, firmId: FIRM.id, shipped: true, version: 1, updatedAt: now }));
