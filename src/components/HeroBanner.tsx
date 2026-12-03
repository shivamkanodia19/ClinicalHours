import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/PageHeader";
import { formatHours } from "@/components/dashboard/goals";
import { getHumanClip } from "@/components/media/humanClips";

interface HeroBannerProps {
  firstName?: string;
  isGuest?: boolean;
  totalHours?: number;
  savedCount?: number;
  /** Data still loading: never show the empty-state line, it would hide hours that are about to appear. */
  loading?: boolean;
}

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Good evening";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/**
 * Dashboard header. Signed-in: greeting in the app (Hanken) scale with one secondary action;
 * "Log hours" lives in the hours card as the page's one primary button.
 * Guests: a plain explanation plus a still of a real student volunteer.
 */
const HeroBanner = ({ firstName, isGuest, totalHours = 0, savedCount = 0, loading = false }: HeroBannerProps) => {
  if (isGuest) {
    const clip = getHumanClip("human-2");
    return (
      <section className="mb-12 grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <h1 className="font-sans text-[1.75rem] font-semibold leading-[1.15] tracking-[-0.02em] text-foreground sm:text-h2">
            Save places to volunteer and log your hours as you go
          </h1>
          <p className="mt-3 max-w-[52ch] text-body-lg text-muted-foreground">
            Save the hospitals and clinics you want to call, then log each shift the day you do it. When it's
            time to fill in your application, the dates and hours are already here.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button asChild>
              <Link to="/auth?mode=signup">Create a free account</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/opportunities">Browse places near you</Link>
            </Button>
          </div>
        </div>
        {clip && (
          <figure className="hidden sm:block">
            <img
              src={clip.poster}
              alt={clip.alt}
              width={clip.width}
              height={clip.height}
              decoding="async"
              className="aspect-[3/2] w-full rounded-lg border border-border object-cover"
            />
          </figure>
        )}
      </section>
    );
  }

  const subtitle = loading
    ? "Loading your hours…"
    : totalHours > 0
      ? `You've logged ${formatHours(totalHours)} ${totalHours === 1 ? "hour" : "hours"} so far.`
      : savedCount > 0
        ? `You've saved ${savedCount} ${savedCount === 1 ? "place" : "places"}. Log your first shift once you start.`
        : "Save a few places near you, then log each shift here.";

  return (
    <PageHeader
      size="app"
      title={
        <>
          {greeting()}
          {firstName ? `, ${firstName}` : ""}
        </>
      }
      description={subtitle}
      actions={
        <Button asChild variant="outline">
          <Link to="/opportunities">Find places</Link>
        </Button>
      }
    />
  );
};

export default HeroBanner;
