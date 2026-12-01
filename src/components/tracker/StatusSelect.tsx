import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { statusColors, tagBase, type OpportunityStatus } from "@/components/dashboard/types";
import { TRACKER_STATUSES, type TrackerStatus } from "@/lib/tracker/rows";
import { cn } from "@/lib/utils";

export function StatusTag({ status }: { status: TrackerStatus }) {
  return <span className={cn(tagBase, statusColors[status as OpportunityStatus])}>{status}</span>;
}

export function StatusSelect({
  value,
  onChange,
  label,
  className,
}: {
  value: TrackerStatus;
  onChange: (v: TrackerStatus) => void;
  label: string;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as TrackerStatus)}>
      <SelectTrigger
        aria-label={label}
        className={cn(
          "h-7 w-auto min-w-[6.5rem] gap-1 rounded-sm border-0 px-1.5 py-0 text-meta font-medium shadow-none",
          statusColors[value as OpportunityStatus],
          className,
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {TRACKER_STATUSES.map((s) => (
          <SelectItem key={s} value={s}>
            <StatusTag status={s} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
