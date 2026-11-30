import { Link } from "react-router-dom";
import { APPLICATION_STATUS_LABELS } from "@/types/positions";
import { cn } from "@/lib/utils";
import { BentoCard } from "./BentoCard";
import { type DashboardApplication, applicationStatusClass, tagBase } from "./types";

interface ApplicationsCardProps {
  applications: DashboardApplication[];
  className?: string;
}

export function ApplicationsCard({ applications, className }: ApplicationsCardProps) {
  return (
    <BentoCard
      title="Applications"
      className={className}
      action={
        applications.length > 0 ? (
          <Link to="/my-applications" className="link">
            See all {applications.length}
          </Link>
        ) : undefined
      }
    >
      {applications.length === 0 ? (
        <p className="text-ui text-muted-foreground">
          A few clinics take applications right here. If you send one, you'll see its status in this spot.
        </p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {applications.slice(0, 3).map((app) => (
            <li key={app.id} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-ui font-medium text-foreground">{app.position_title}</p>
                <p className="truncate text-meta text-muted-foreground">{app.hospital_name}</p>
              </div>
              <span className={cn(tagBase, applicationStatusClass[app.status] ?? applicationStatusClass.new)}>
                {APPLICATION_STATUS_LABELS[app.status] ?? app.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </BentoCard>
  );
}
