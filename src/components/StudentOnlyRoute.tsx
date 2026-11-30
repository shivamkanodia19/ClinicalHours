import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useHospitalMember } from "@/hooks/useHospitalMember";
import { PageSkeleton } from "@/components/layout/Skeletons";

/** Paths that hospital members may access (admin for a specific opportunity). */
const HOSPITAL_ALLOWED_PATTERNS = [/^\/opportunities\/[^/]+\/admin$/];

function isHospitalAllowedPath(pathname: string): boolean {
  return HOSPITAL_ALLOWED_PATTERNS.some((re) => re.test(pathname));
}

interface StudentOnlyRouteProps {
  children: React.ReactNode;
  /**
   * Public student pages (e.g. /opportunities): anyone may browse, signed in or not.
   * Only hospital members are redirected. Children render immediately (no loading shell),
   * so there is no flash for anonymous visitors or crawlers. Actions such as save/apply
   * are gated inside the page.
   */
  allowPublic?: boolean;
  /** Skeleton layout shown while auth resolves on protected routes. */
  skeleton?: "grid" | "list" | "detail";
}

/**
 * Wraps student pages. Hospital members are redirected to /hospital-dashboard
 * (except hospital-allowed paths). Non-public routes also require a signed-in user or guest.
 */
export function StudentOnlyRoute({ children, allowPublic = false, skeleton = "grid" }: StudentOnlyRouteProps) {
  const { user, isGuest, loading: authLoading } = useAuth();
  const { member, loading: memberLoading } = useHospitalMember();
  const location = useLocation();

  // Hospital members: redirect away from student pages, allow hospital-admin paths.
  if (member && !isHospitalAllowedPath(location.pathname)) {
    return <Navigate to="/hospital-dashboard" replace state={{ from: location }} />;
  }

  if (allowPublic) {
    // Anonymous visitors and crawlers render immediately; signed-in users wait for the
    // hospital-member check so hospital staff never see a flash of the student page.
    if (user && memberLoading) return <PageSkeleton variant={skeleton} />;
    return <>{children}</>;
  }

  if (authLoading || memberLoading) {
    return <PageSkeleton variant={skeleton} />;
  }

  // Unauthenticated and not a guest: redirect to sign-in
  if (!user && !isGuest) {
    return (
      <Navigate to={`/auth?redirect=${encodeURIComponent(location.pathname + location.search)}`} replace />
    );
  }

  return <>{children}</>;
}
