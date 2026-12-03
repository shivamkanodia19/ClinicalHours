import type { DriveStep } from "driver.js";

export interface TourStepOptions {
  isMobile: boolean;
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

function definitions({ isMobile }: TourStepOptions): StepDef[] {
  return [
    {
      selectors: isMobile ? ['[data-tour="tab-explore"]', '[aria-label="Open menu"]'] : ['[data-tour="nav-explore"]'],
      title: "Find places to volunteer",
      description: "Open Explore and search by city or ZIP. You will see hospitals, clinics and hospices near you.",
      side: isMobile ? "top" : "bottom",
    },
    {
      selectors: [],
      title: "Show who is taking applications",
      description: "In Explore, turn on Open or opening soon. It shows only places we have seen taking applications or about to open, so every result is worth a look.",
    },
    {
      selectors: [],
      title: "Check a listing, then apply",
      description: "Open a listing to see its status and the date we last checked. When there is an Apply link, it goes straight to their application.",
    },
    {
      selectors: [],
      title: "Save places you like",
      description: "Tap Save on a listing. Saved places show up on your dashboard, so you can come back to them.",
    },
    {
      selectors: isMobile ? ['[data-tour="tab-hours"]'] : ['[data-tour="nav-hours"]'],
      title: "Track your hours",
      description: "Log shifts and import past hours in Hours. Add reflections when you are ready.",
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
 * Pure builder for the six tour stops. Targets are resolved now, so call it right before starting.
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
