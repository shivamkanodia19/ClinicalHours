import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

/** Short note for high school students. Links to the existing guide on volunteering under 18. */
export function UnderEighteenTip({ className }: { className?: string }) {
  return (
    <p className={cn("text-meta text-muted-foreground", className)}>
      <span className="font-medium text-foreground">Volunteering under 18:</span> many hospitals require volunteers to be 16 or 18, and some
      ask for a parent's signature.{" "}
      <Link to="/guides/hospital-volunteering-for-high-school-students" className="link">
        How high schoolers get started
      </Link>
    </p>
  );
}
