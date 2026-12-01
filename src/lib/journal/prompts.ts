/** Rotating reflection prompts for the journal composer. */
export interface ReflectionPrompt {
  id: string;
  text: string;
}

export const REFLECTION_PROMPTS: ReflectionPrompt[] = [
  { id: "moment", text: "Describe one moment today that stayed with you. What happened?" },
  { id: "patient", text: "Who did you interact with today, and what did you notice about how they felt?" },
  { id: "surprise", text: "What surprised you today?" },
  { id: "challenge", text: "What was hard today, and how did you respond?" },
  { id: "team", text: "How did the care team work together today? What was your part?" },
  { id: "learned", text: "What did you learn today about medicine or about yourself?" },
  { id: "assumption", text: "Did anything today change an assumption you had?" },
  { id: "empathy", text: "When did you feel most connected to someone today?" },
  { id: "different", text: "What would you do differently next shift?" },
  { id: "why", text: "How did today change or confirm why you want to be a physician?" },
];

/** Prompt index for a given day, so the default prompt changes daily. */
export function promptIndexForDay(now: Date = new Date()): number {
  const day = Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 86400000);
  return ((day % REFLECTION_PROMPTS.length) + REFLECTION_PROMPTS.length) % REFLECTION_PROMPTS.length;
}
