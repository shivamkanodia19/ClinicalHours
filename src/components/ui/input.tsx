import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Paper Ledger input (spec 6.8): h-10, white, 1px strong border (3.4:1), 6px radius.
 * Hover darkens the border; focus uses the global 2px outline. For errors pass
 * aria-invalid and the border turns destructive (pair it with a text message).
 */
const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-10 w-full rounded-md border border-input bg-surface px-3 py-2 text-base text-foreground transition-[border-color] duration-150 file:border-0 file:bg-transparent file:text-ui file:font-medium file:text-foreground placeholder:text-muted-foreground hover:border-foreground/60 aria-[invalid=true]:border-destructive disabled:cursor-not-allowed disabled:opacity-50 md:text-ui",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
