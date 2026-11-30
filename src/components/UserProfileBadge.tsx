import { User } from "lucide-react";
import { cn } from "@/lib/utils";

interface UserProfileBadgeProps {
  fullName: string | null;
  university?: string | null;
  major?: string | null;
  graduationYear?: number | null;
  clinicalHours?: number | null;
  className?: string;
  variant?: "compact" | "full";
}

export function UserProfileBadge({
  fullName,
  university,
  major,
  graduationYear,
  clinicalHours,
  className,
  variant = "compact",
}: UserProfileBadgeProps) {
  const hasDetails = university || major || graduationYear;

  if (variant === "compact") {
    return (
      <div className={cn("flex items-center gap-2", className)}>
        <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border border-border bg-surface-sunken">
          <User className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="line-clamp-2 break-words text-ui font-medium text-foreground">{fullName || "Anonymous"}</p>
          {hasDetails && (
            <p className="line-clamp-2 break-words text-meta text-muted-foreground">
              {[
                university,
                major,
                graduationYear ? `'${String(graduationYear).slice(-2)}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
      </div>
    );
  }

  // Full variant - for profile preview on Profile page
  return (
    <div className={cn("space-y-2 rounded-lg border border-border bg-surface p-4", className)}>
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full border border-border bg-surface-sunken">
          <User className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
        </div>
        <div>
          <p className="font-semibold text-foreground">{fullName || "Your name"}</p>
          {hasDetails && (
            <p className="text-meta text-muted-foreground">
              {[
                university,
                major,
                graduationYear ? `Class of ${graduationYear}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
      </div>
      
      {(clinicalHours !== null && clinicalHours !== undefined && clinicalHours > 0) && (
        <p className="pt-2 text-meta text-muted-foreground">
          <span className="font-semibold text-foreground tabular-nums">{clinicalHours}</span> clinical hours
        </p>
      )}
    </div>
  );
}
