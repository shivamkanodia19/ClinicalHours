import { Link } from "react-router-dom";
import { ArrowRight, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { APPLICATION_STATUS_LABELS } from "@/types/positions";
import { cn } from "@/lib/utils";
import { BentoCard } from "./BentoCard";
import { type DashboardApplication, applicationStatusClass } from "./types";


interface ApplicationsCardProps {
  applications: DashboardApplication[];
  className?: string;
}

export function ApplicationsCard({ applications, className }: ApplicationsCardProps) {
  return (
    <BentoCard
      title="Applications"
      icon={FileText}
      className={className}
      action={
        <Button asChild variant="ghost" size="sm" className="h-8 gap-1 text-muted-foreground">
          <Link to="/my-applications">
            All <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </Button>
      }
    >
      {applications.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Some clinics take applications right here on ClinicalHours. Anything you send shows up here with its status.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {applications.slice(0, 3).map((app) => (
            <li key={app.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">{app.position_title}</p>
                <p className="truncate text-xs text-muted-foreground">{app.hospital_name}</p>
              </div>
              <span
                className={cn(
                  "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                  applicationStatusClass[app.status] ?? applicationStatusClass.new,
                )}
              >
                {APPLICATION_STATUS_LABELS[app.status] ?? app.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </BentoCard>
  );
}
