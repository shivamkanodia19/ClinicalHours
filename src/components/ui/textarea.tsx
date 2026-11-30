import * as React from "react";

import { cn } from "@/lib/utils";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

/** Same recipe as Input (spec 6.8). */
const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        "flex min-h-[80px] w-full rounded-md border border-input bg-surface px-3 py-2 text-base text-foreground transition-[border-color] duration-150 placeholder:text-muted-foreground hover:border-foreground/60 aria-[invalid=true]:border-destructive disabled:cursor-not-allowed disabled:opacity-50 md:text-ui",
        className,
      )}
      ref={ref}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";

export { Textarea };
