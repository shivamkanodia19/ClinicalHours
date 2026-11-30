import { Link } from "react-router-dom";
import { Clock, Compass, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProductVideo } from "@/components/media";

interface HeroBannerProps {
  firstName?: string;
  isGuest?: boolean;
  totalHours?: number;
  savedCount?: number;
}

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Good evening";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/**
 * Dashboard header. Signed-in: compact greeting + primary actions.
 * Guests: short pitch with a real product recording (one decoding <video>, poster first).
 */
const HeroBanner = ({ firstName, isGuest, totalHours = 0, savedCount = 0 }: HeroBannerProps) => {
  if (isGuest) {
    return (
      <section className="grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <p className="eyebrow mb-3">Guest dashboard</p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Find, track and document your clinical hours
          </h1>
          <p className="mt-3 max-w-lg text-muted-foreground">
            Search thousands of hospitals, clinics, hospices and EMT programs, save the ones you like and log every
            session. It's free.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button asChild>
              <Link to="/auth?mode=signup">
                <UserPlus className="mr-1.5 h-4 w-4" aria-hidden /> Create free account
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/opportunities">
                <Compass className="mr-1.5 h-4 w-4" aria-hidden /> Explore opportunities
              </Link>
            </Button>
          </div>
        </div>
        <ProductVideo showTabs={false} className="hidden sm:block" />
      </section>
    );
  }

  const subtitle =
    totalHours > 0
      ? `${totalHours} clinical ${totalHours === 1 ? "hour" : "hours"} logged so far. Keep the streak going.`
      : savedCount > 0
        ? `${savedCount} ${savedCount === 1 ? "opportunity" : "opportunities"} saved. Log your first session when you start.`
        : "Here's where your clinical experience comes together.";

  return (
    <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          {greeting()}
          {firstName ? `, ${firstName}` : ""}
        </h1>
        <p className="mt-1.5 text-muted-foreground">{subtitle}</p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/opportunities">
            <Compass className="mr-1.5 h-4 w-4" aria-hidden /> Explore
          </Link>
        </Button>
        <Button asChild size="sm">
          <Link to="/hours?log=1">
            <Clock className="mr-1.5 h-4 w-4" aria-hidden /> Log hours
          </Link>
        </Button>
      </div>
    </section>
  );
};

export default HeroBanner;
