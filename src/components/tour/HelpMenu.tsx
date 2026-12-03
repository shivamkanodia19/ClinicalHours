import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FeedbackDialog } from "@/components/feedback/FeedbackDialog";
import { stopTour, useProductTour } from "./useProductTour";
import { tourAllowedOnPath } from "./tourLogic";

interface HelpMenuProps {
  signedIn: boolean;
  /** Hide for contexts the student tour does not fit (hospital members). */
  hidden?: boolean;
}

/** Header help button: replays the tour, reopens setup, links to guides and feedback. */
export function HelpMenu({ signedIn, hidden }: HelpMenuProps) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { startTour } = useProductTour();
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  // The tour points at this page's header, so end it when the route changes or this page goes away.
  useEffect(() => () => stopTour(), [pathname]);
  // ...and when the header itself unmounts (sign-out, route group change).
  useEffect(() => stopTour, []);

  // /opportunities?tour=1 (the landing page link) starts the tour once, then cleans the URL.
  useEffect(() => {
    const params = new URLSearchParams(search);
    if (params.get("tour") !== "1") return;
    params.delete("tour");
    const rest = params.toString();
    navigate({ pathname, search: rest ? `?${rest}` : "" }, { replace: true });
    window.setTimeout(() => void startTour("landing"), 600);
  }, [search, pathname, navigate, startTour]);

  if (hidden || !tourAllowedOnPath(pathname)) return null;

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 xl:w-auto xl:gap-1.5 xl:px-2.5"
          aria-label="Help and tour"
          title="Help"
          data-tour="nav-help"
        >
          <HelpCircle strokeWidth={1.75} aria-hidden />
          <span className="hidden text-ui xl:inline">Help</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Help</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {/* Radix returns focus to the button as the menu closes; start after that so Escape returns here. */}
        <DropdownMenuItem onSelect={() => window.setTimeout(() => void startTour("help_menu"), 150)}>
          Take the tour
        </DropdownMenuItem>
        {signedIn && (
          <DropdownMenuItem onSelect={() => navigate("/dashboard?setup=1")}>Set up your profile</DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link to="/guides">Browse guides</Link>
        </DropdownMenuItem>
        {signedIn ? (
          <DropdownMenuItem onSelect={() => window.setTimeout(() => setFeedbackOpen(true), 150)}>Send feedback</DropdownMenuItem>
        ) : (
          <DropdownMenuItem asChild>
            <Link to="/contact?intent=student-feedback">Send feedback</Link>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
    {signedIn && <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />}
    </>
  );
}

export default HelpMenu;
