import { forwardRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type PasswordInputProps = Omit<React.ComponentProps<typeof Input>, "type"> & {
  /** Controlled visibility (optional). Falls back to local state. */
  visible?: boolean;
  onToggleVisible?: () => void;
};

/** Password field with an accessible show/hide toggle. */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ visible, onToggleVisible, className, disabled, ...props }, ref) => {
    const [localVisible, setLocalVisible] = useState(false);
    const shown = visible ?? localVisible;
    const toggle = onToggleVisible ?? (() => setLocalVisible((v) => !v));

    return (
      <div className="relative">
        <Input
          ref={ref}
          type={shown ? "text" : "password"}
          disabled={disabled}
          className={cn("h-11 pr-11", className)}
          {...props}
        />
        <button
          type="button"
          onClick={toggle}
          disabled={disabled}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          {shown ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
        </button>
      </div>
    );
  },
);
PasswordInput.displayName = "PasswordInput";

/** Inline field error, linked via aria-describedby. */
export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-[13px] text-destructive" role="alert">
      {message}
    </p>
  );
}

export default PasswordInput;
