import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * Light/dark switch. First visit follows prefers-color-scheme (ThemeProvider defaultTheme
 * "system"); clicking stores an explicit choice.
 *
 * variant="icon": ghost icon button with a tooltip (nav bar).
 * variant="menu": full-width text row for menus and the mobile sheet.
 */
export function ThemeToggle({ variant = "icon", className }: { variant?: "icon" | "menu"; className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const isDark = mounted && resolvedTheme === "dark";
  const label = isDark ? "Switch to light theme" : "Switch to dark theme";
  const toggle = () => setTheme(isDark ? "light" : "dark");

  if (variant === "menu") {
    return (
      <button
        type="button"
        onClick={toggle}
        className={cn(
          "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-ui text-foreground transition-[background-color] duration-150 hover:bg-accent",
          className,
        )}
      >
        {isDark ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
        {isDark ? "Light theme" : "Dark theme"}
      </button>
    );
  }

  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" onClick={toggle} aria-label={label} className={cn("h-9 w-9", className)}>
            {isDark ? <Sun strokeWidth={1.75} /> : <Moon strokeWidth={1.75} />}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export default ThemeToggle;
