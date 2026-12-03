import { SetupCardView } from "./SetupCard";
import { useSetupCard } from "./useSetupCard";

/**
 * The setup prompt on Hours, Applications, the list and similar signed-in pages: the same one-liner as everywhere else
 * ("A few quick questions so results fit you · Answer"), opening in place. Gone for good once answered or skipped.
 */
export function SetupStrip() {
  const state = useSetupCard("strip");
  return <SetupCardView state={state} />;
}

export default SetupStrip;
