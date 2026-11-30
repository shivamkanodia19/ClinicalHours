import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * SummaryList: GOV.UK-style key/value list (spec 6.4). Use on opportunity detail, settings and
 * profile pages instead of icon + label + value cards.
 *
 *   <SummaryList>
 *     <SummaryRow label="Minimum age" value="18" action={<a className="link" href="#">Suggest a correction</a>} />
 *     <SummaryRow label="Phone" value={<a className="link" href="tel:5125550100">(512) 555-0100</a>} />
 *   </SummaryList>
 *
 * Or pass `items` for the simple case.
 */
export interface SummaryItem {
  label: ReactNode;
  value: ReactNode;
  action?: ReactNode;
}

export function SummaryList({
  children,
  items,
  className,
}: {
  children?: ReactNode;
  items?: SummaryItem[];
  className?: string;
}) {
  return (
    <dl className={cn("divide-y divide-border border-y border-border", className)}>
      {items?.map((it, i) => <SummaryRow key={i} {...it} />)}
      {children}
    </dl>
  );
}

export function SummaryRow({ label, value, action, className }: SummaryItem & { className?: string }) {
  return (
    <div className={cn("grid grid-cols-1 gap-x-6 gap-y-1 py-3 sm:grid-cols-[30%_1fr_auto]", className)}>
      <dt className="text-ui font-semibold text-foreground">{label}</dt>
      <dd className="text-ui text-foreground">{value}</dd>
      {action ? <dd className="text-ui sm:text-right">{action}</dd> : <dd className="hidden sm:block" />}
    </div>
  );
}

export default SummaryList;
