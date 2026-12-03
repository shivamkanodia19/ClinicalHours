import { useState, type ComponentProps } from "react";
import { EmailReachHint } from "@/components/profile/EmailReachHint";
import { EditableCell } from "./EditableCell";

/**
 * A Follow-up or Deadline date cell. Once a date is saved it adds the "will this email reach me" line
 * underneath (which renders nothing when it would be delivered).
 */
export function ReminderDateCell({ onCommit, ...props }: ComponentProps<typeof EditableCell>) {
  const [saved, setSaved] = useState(false);
  return (
    <>
      <EditableCell
        {...props}
        onCommit={async (v) => {
          const result = await onCommit(v);
          setSaved(!!v && result !== false);
          return result;
        }}
      />
      {saved && <EmailReachHint className="px-2 pb-1" />}
    </>
  );
}
