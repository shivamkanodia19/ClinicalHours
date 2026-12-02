import { isNewAccount } from "@/components/tour/tourLogic";

export const heardPromptKey = (userId: string) => `ch_heard_prompt:v1:${userId}`;

export interface HeardPromptInput {
  canEdit: boolean;
  heardAbout: string | null | undefined;
  /** null until the profile has loaded. */
  profileLoaded: boolean;
  userCreatedAt: string | null | undefined;
  dismissed: boolean;
  now?: Date;
}

/**
 * Existing students who never said how they found us see a one-time card on the dashboard.
 * New accounts are asked in the setup dialog instead, so they never see both.
 */
export function shouldAskExisting({ canEdit, heardAbout, profileLoaded, userCreatedAt, dismissed, now }: HeardPromptInput): boolean {
  if (!canEdit || !profileLoaded || dismissed) return false;
  if (heardAbout && heardAbout.trim()) return false;
  return !isNewAccount(userCreatedAt, now);
}
