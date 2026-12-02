import type { ReactNode } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { useAnalyticsRange } from "@/lib/analytics/range";
import { RangePicker } from "./RangePicker";

interface AnalyticsHeaderProps {
  title: string;
  description?: ReactNode;
  /** Show the date-range picker (default true). */
  range?: boolean;
  actions?: ReactNode;
}

export function AnalyticsHeader({ title, description, range = true, actions }: AnalyticsHeaderProps) {
  const { range: r } = useAnalyticsRange();
  return (
    <PageHeader
      className="mb-0 gap-4 md:mb-0"
      eyebrow={range ? `${r.label} · Central time` : "Student analytics"}
      title={title}
      description={description}
      actions={
        <>
          {actions}
          <RangePicker showPresets={range} />
        </>
      }
    />
  );
}

export default AnalyticsHeader;
