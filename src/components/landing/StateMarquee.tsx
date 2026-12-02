import { Link } from "react-router-dom";
import { TOP_STATES, stateHref } from "@/components/marketing/topStates";

const COPIES = [0, 1, 2, 3];

const chip =
  "inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-border bg-surface px-4 py-2 text-ui font-medium text-foreground transition-[color,background-color,border-color] duration-150 ease-ledger hover:border-primary/50 hover:bg-primary-soft hover:text-primary";

/**
 * A slow row of state links. Pauses on hover and keyboard focus. The first copy is the real,
 * focusable list; the repeats are inert. With reduced motion it is a plain wrapped list.
 */
export function StateMarquee() {
  const items = TOP_STATES.map((s) => (
    <li key={s.slug}>
      <Link to={stateHref(s)} className={chip}>
        {s.name}
        <span className="font-mono text-meta text-muted-foreground">{s.abbr}</span>
      </Link>
    </li>
  ));
  return (
    <>
      <ul className="hidden flex-wrap gap-2 motion-reduce:flex">{items}</ul>
      <div className="group/marquee relative -mx-4 overflow-hidden py-1 [mask-image:linear-gradient(90deg,transparent,#000_6%,#000_94%,transparent)] motion-reduce:hidden sm:-mx-6 lg:-mx-8">
        <div className="flex w-max animate-ch-marquee group-focus-within/marquee:[animation-play-state:paused] group-hover/marquee:[animation-play-state:paused]">
          {COPIES.map((c) => (
            <ul
              key={c}
              className="flex shrink-0 gap-2 pr-2"
              {...(c > 0 ? ({ "aria-hidden": true, inert: "" } as Record<string, unknown>) : {})}
            >
              {items}
            </ul>
          ))}
        </div>
      </div>
    </>
  );
}
