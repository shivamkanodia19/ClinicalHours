import type { DriveStep } from "driver.js";

export interface TourStepOptions {
  isMobile: boolean;
  /** Touch device (coarse pointer): no keyboard shortcut hints even on a wide screen such as a tablet. */
  isTouch?: boolean;
  /** Application service named in the log step (applicationSystem(path).name). Defaults to AMCAS. */
  applicationName?: string;
}

interface StepDef {
  /** Fallback list: the first visible match wins. No match means a centered popover with the same copy. */
  selectors: string[];
  title: string;
  description: string;
  side?: "top" | "bottom";
}

/** True when the element takes up space on screen (hidden nav items are never targeted). */
export function isElementVisible(el: Element): boolean {
  const h = el as HTMLElement;
  return h.offsetParent !== null || el.getClientRects().length > 0;
}

function definitions({ isMobile, isTouch = false, applicationName = "AMCAS" }: TourStepOptions): StepDef[] {
  return [
    {
      selectors: [],
      title: "Welcome to ClinicalHours",
      description: "This takes 30 seconds: five quick stops on what you will use most. You can skip any time.",
    },
    {
      selectors: isMobile ? ['[data-tour="tab-explore"]', '[aria-label="Open menu"]'] : ['[data-tour="nav-explore"]'],
      title: "Find places to volunteer",
      description: "Search hospitals, clinics and hospices by city or ZIP. Each listing shows if they are taking volunteers.",
      side: isMobile ? "top" : "bottom",
    },
    {
      selectors: ['[data-tour="nav-search"]'],
      title: "Search from anywhere",
      description: isMobile || isTouch
        ? "Tap here to jump to any hospital, city or page."
        : "Press Ctrl K or Cmd K, or click here, to jump to any hospital, city or page.",
      side: "bottom",
    },
    {
      selectors: isMobile ? ['[data-tour="tab-tracker"]'] : ['[data-tour="nav-hours"]'],
      title: "Log each shift when you do it",
      description: `Hours, journal and tracker keep your experiences in one place, so ${applicationName} is easy later.`,
      side: isMobile ? "top" : "bottom",
    },
    {
      selectors: ['[data-tour="nav-help"]'],
      title: "Replay this tour any time",
      description: "Click the ? button to see this again or get help.",
      side: "bottom",
    },
  ];
}

/**
 * Pure builder for the five tour stops. Targets are resolved now, so call it right before starting.
 * `isVisible` and `root` are injectable for tests (jsdom has no layout).
 */
export function buildTourSteps(
  opts: TourStepOptions,
  isVisible: (el: Element) => boolean = isElementVisible,
  root: ParentNode = document,
): DriveStep[] {
  return definitions(opts).map((def) => {
    let element: Element | undefined;
    for (const sel of def.selectors) {
      element = Array.from(root.querySelectorAll(sel)).find(isVisible);
      if (element) break;
    }
    return {
      ...(element ? { element } : {}),
      popover: {
        title: def.title,
        description: def.description,
        ...(element && def.side ? { side: def.side, align: "center" as const } : {}),
      },
    };
  });
}
