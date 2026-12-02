/** Rotating reflection prompts for the journal composer. */
import { careerGoalPhrase, type Path } from "@/lib/path";

export interface ReflectionPrompt {
  id: string;
  text: string;
}

/** The prompts, worded for the student's path ("become a PA", not always "physician"). Null path stays neutral. */
export function reflectionPrompts(path?: Path | null): ReflectionPrompt[] {
  return [
    { id: "moment", text: "Describe one moment today that stayed with you. What happened?" },
    { id: "patient", text: "Who did you interact with today, and what did you notice about how they felt?" },
    { id: "surprise", text: "What surprised you today?" },
    { id: "challenge", text: "What was hard today, and how did you respond?" },
    { id: "team", text: "How did the care team work together today? What was your part?" },
    { id: "learned", text: "What did you learn today about health care or about yourself?" },
    { id: "assumption", text: "Did anything today change an assumption you had?" },
    { id: "empathy", text: "When did you feel most connected to someone today?" },
    { id: "different", text: "What would you do differently next shift?" },
    { id: "why", text: `How did today change or confirm why you want to ${careerGoalPhrase(path)}?` },
  ];
}

/** Prompts for a student with no path chosen yet (neutral wording). */
export const REFLECTION_PROMPTS: ReflectionPrompt[] = reflectionPrompts(null);

/** Prompt index for a given day, so the default prompt changes daily. */
export function promptIndexForDay(now: Date = new Date(), count: number = REFLECTION_PROMPTS.length): number {
  const day = Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 86400000);
  return ((day % count) + count) % count;
}
