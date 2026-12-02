import { Link } from "react-router-dom";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trackFeature } from "@/lib/tracking";

interface Props {
  savedCount: number;
  onImport: () => void;
}

/** The top card for a student with no hours yet: one clear choice, import first. */
export function HoursStartCard({ savedCount, onImport }: Props) {
  return (
    <section aria-labelledby="hours-start-title" className="rounded-lg border border-primary/30 bg-surface p-5 sm:p-6">
      <h2 id="hours-start-title" className="text-lg font-semibold text-foreground">
        Add the hours you've done
      </h2>
      <p className="mt-1 max-w-prose text-ui text-muted-foreground">
        {savedCount > 0 && <>You've saved {savedCount} {savedCount === 1 ? "place" : "places"}. Add the hours you've done. </>}
        Already tracking hours somewhere? Bring them in. Takes about a minute.
      </p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button
          size="lg"
          className="h-12 w-full px-8 text-base sm:w-auto"
          onClick={() => {
            trackFeature("hours", "import_card_clicked");
            onImport();
          }}
        >
          <Upload className="mr-2 h-5 w-5" aria-hidden />
          Import my hours
        </Button>
        <Button asChild variant="outline" size="lg" className="h-12 w-full sm:w-auto">
          <Link to="/hours?log=1">Log a shift</Link>
        </Button>
        <Button asChild variant="outline" size="lg" className="h-12 w-full sm:w-auto">
          <Link to="/hours?schedule=1&src=dashboard">Set up a weekly shift</Link>
        </Button>
      </div>
    </section>
  );
}
