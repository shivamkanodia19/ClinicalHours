# ClinicalHours design system: Paper Ledger

Read this before you touch a page. The full reasoning is in `docs/revamp/ui-direction-paper-ledger.md` (the spec). This file is the short version: which tokens, which components, and what not to do.

The idea in one line: a careful reference book a pre-med friend made for you. Warm paper, ink text, one coral accent, 1px borders. Not a startup landing page.

Source files:
- `src/index.css`: tokens (light in `:root`, dark in `.dark`), base type, a few component classes
- `tailwind.config.ts`: maps tokens to classes, the type scale, radii, shadows
- `src/components/ui/*`: shadcn primitives, restyled. Same APIs as before.
- `src/components/layout/*`: page primitives (below)
- `src/lib/motion.ts`: motion constants
- `src/components/ThemeToggle.tsx`: light/dark switch

## Theme
- Light is the default. First visit follows the OS (`next-themes`, `defaultTheme="system"`, class strategy, storage key `ch-theme`). The toggle is in the nav bar, the account menu and the mobile menu.
- Never hard-code colors. No hex, no `bg-black`, `text-white`, `gray-500`, `purple-600`. Use tokens. Both themes then work for free.
- Avoid `dark:` variants. If a token looks wrong in dark mode, fix the token in `index.css`, not the page.

## Color tokens
HSL triplets, used through Tailwind. Opacity modifiers work (`bg-primary/10`) but you should rarely need them.

| Job | Class | Notes |
|---|---|---|
| Page background (paper) | `bg-background` | `#faf8f5` light, `#13151b` dark |
| Panels, row containers, cards | `bg-surface` / `bg-card` | white in light |
| Sunken areas | `bg-surface-sunken` | filter rail, table header, empty states, footer, proof bands |
| Body text | `text-foreground` | ink |
| Secondary text | `text-muted-foreground` | the lightest text allowed. Never go lighter (no `/60` on text). |
| The accent | `bg-primary`, `text-primary` | deep logo coral. Three jobs only: primary button, links, selection/progress |
| Accent hover | `bg-primary-hover`, `text-primary-hover` | |
| Selected / saved background | `bg-primary-soft` | with `text-primary` or `text-foreground` |
| Hover background | `bg-accent` | ghost buttons, menu items, rows |
| Category text | `text-indigo` | violet ink for "Hospice", "Free clinic" in a meta line. Not a badge. |
| Status | `text-success` + `bg-success-soft`, same for `warning`, `destructive`, `info`, `premium` | always with a word or icon, never color alone |
| Decoration and data only | `bg-brand-coral`, `bg-peach`, `bg-sky`, `bg-sand`, `*-soft` tints, `chart-1..5` | never text, never button fills |
| Hairlines | `border-border` (default) | decorative dividers |
| Input and control borders | `border-input` / `border-border-strong` | 3.4:1 on white |
| Modal backdrop | `bg-scrim/45` | |

Old names still work so nothing breaks: `text-brand-soft` now means primary text, `shadow-elev-sm` is no shadow, `shadow-glow` is nothing.

## Type
Three families, no others. Inter, Plus Jakarta, Geist, Poppins etc. are gone.
- `font-display`: Fraunces (weight 500). Page titles (h1) and section titles (h2) only, plus the big hours number. Never on buttons, labels, nav or card titles.
- `font-sans`: Hanken Grotesk (400 body, 500 UI, 600 emphasis and small headings). Everything else. It is the body default.
- `font-mono`: JetBrains Mono. Only for data labels (via `DataLabel`) and numbers in tables if you want.

Base styles are already set on `h1`-`h4`, `p`, `a` in prose, `ul`/`ol` inside `.prose-ledger` or `<article>`, `table`, `blockquote`. You don't need classes for plain content. `h1`/`h2` render in Fraunces, `h3`/`h4` in Hanken 600.

Scale (Tailwind `text-*`):

| Class | Size | Use |
|---|---|---|
| `text-display` | clamp(40-60px) | Home H1 only |
| `text-h1` | 36px | page title |
| `text-h2` | 28px | section title |
| `text-h3` | 20px | sub-section, row-group title |
| `text-h4` | 17px | panel title, row title |
| `text-body-lg` | 18px | lead paragraphs, guide prose |
| `text-body` | 16px | default |
| `text-ui` | 14px | buttons, rows, inputs |
| `text-meta` | 13px | row metadata, captions |
| `text-data-label` | 11px | used by `DataLabel` |

Numbers: add `tabular-nums` to every hour count, total and table number. Right-align numbers in tables.

Weights: 400, 500, 600. No 700+ (the only exception is the "!" in a warning callout).

Prose width: wrap long text in `max-w-prose` (68ch) or use `.prose-ledger`.

## Links
Inline links are underlined and the underline gets thicker on hover. Plain `<a>` inside `p`, `li`, `dd`, `td` or `.prose-ledger` gets this automatically. For a `<Link>` with classes, add `className="link"`. Nav links and row titles are the exception: no underline until hover.

Write the action, not "Open →". "View details", "See requirements", "Save place". Better still, make the row the link.

## Layout
- `container` = 72rem of content plus a 16 / 24 / 32px gutter.
- App and list pages: `max-w-page` (72rem). Prose: `max-w-prose`. Auth: `max-w-auth` (26rem).
- Left-aligned by default. Only auth panels and full-page empty states are centered.
- Spacing steps only: 1, 2, 3, 4, 6, 8, 12, 16, 24. No `p-[13px]`.
- Rhythm: 48px between blocks on app pages, 64/96px between Home sections (`Section spacing="md"`).

## Radius, borders, shadows
- `rounded-sm` 4px (tags, checkboxes), `rounded-md` 6px (buttons, inputs), `rounded-lg` 8px (panels, dialogs). `rounded-xl/2xl/3xl` are clamped to 8px. `rounded-full` only for avatars, switches and the hours ring.
- Resting things are a white panel with a 1px border and no shadow.
- Shadows are only for floating things: `shadow-md` (popover, dropdown, select), `shadow-lg` (dialog, sheet, toast).
- Hover never lifts. It changes background or border color only.

## Motion
- One curve (`ease-ledger`, `cubic-bezier(0.2,0,0,1)`) and one duration (150ms). Overlays entering take 200ms.
- Transition named properties only. Never `transition-all`.
- Motion is for state changes: the save icon (`saveToggle` in `motion.ts`), the hours ring filling once after logging (`DURATION.ring`), dialogs and toasts.
- No scroll reveals. `<Reveal>`, `<RevealGroup>`, `<RevealItem>` still exist so old pages compile, but they render static, fully opaque elements. The old `animate-fade-in-up` / `animate-stagger-*` classes are no-ops. Don't add new ones.
- `prefers-reduced-motion` is respected globally.

## shadcn primitives (`src/components/ui`)
Same imports and props as before. What changed:

- **Button**: `default` is the one primary action per view (deep coral, white text). `secondary` and `outline` are the same thing: white with a 1px strong border; use them for every other button. `ghost` for toolbars and icon buttons. `link` is an inline underlined link. `destructive` only inside a confirm dialog. Sizes: `sm` h-8, `default` h-10, `lg` h-12 (Home hero search only), `icon` 40px. Pressed state moves 1px down.
- **Card**: white, 1px border, 8px radius, no shadow. `CardTitle` is Hanken 600 at 17px. Only use a card when something really is a card (dashboard hours summary, a featured guide, an empty saved list). Never nest cards. Lists are `RowList`, not card grids.
- **Badge** (tag): small rectangle, pale background with dark same-hue text. Variants `success` ("Accepting volunteers"), `warning` ("Waitlist"), `destructive` ("Closed"), `premium` ("Premium"), `info`, plus neutral `secondary`/`outline`. One per row or card, and only when it says something that isn't the default. Category is not a badge.
- **Input / Textarea / Select**: h-10, white, strong 1px border, darker border on hover, the global focus outline. Set `aria-invalid` for errors and put a text message with an icon below. Labels go above in `text-ui font-medium`.
- **Tabs**: underline style. Active tab has a 2px primary bar.
- **Dialog / AlertDialog / Sheet**: white panel, `shadow-lg`, fade and scale from 0.98, `bg-scrim/45` backdrop. Titles are Hanken 600.
- **Popover / DropdownMenu / Select content / HoverCard**: white, 1px border, `shadow-md`.
- **Tooltip**: small ink box with paper text. Every icon-only button needs an `aria-label` and a tooltip.
- **Table**: sunken header row in `text-meta`, 1px row dividers, no zebra, hover is a faint accent.
- **Skeleton**: flat sunken block with a slow pulse. No shimmer.
- **Toast / Sonner**: white with a border and `shadow-lg`. Errors use the pale destructive tint with dark red text.
- **Alert**: a callout with a 4px left rule (`info` default, `success`, `warning`, `destructive`).
- **Progress**: 6px flat bar, coral on sand. Put the real numbers next to it in text ("62 of 150 hrs").

Focus: one ring everywhere, `outline: 2px solid var(--ring)` with a 2px offset, from `:focus-visible` in `index.css`. Don't add `ring-*` focus styles.

## Page primitives (`src/components/layout`)
Import from `@/components/layout`.

### `PageShell`
Nav + `<main id="main">` + Footer on the flat paper background. Handles the fixed-nav offset and mobile tab-bar padding.
```tsx
<PageShell>…</PageShell>
<PageShell contained={false}>…full-bleed sections…</PageShell>
```
`background` accepts `"plain"` (default) and `"sunken"`. The old `"aurora"` values render plain.

### `PageHeader`
The single h1 block. Serif title, plain lead, optional actions on the right.
```tsx
<PageHeader
  breadcrumbs={<Breadcrumbs … />}
  title="Your hours"
  description="Log a shift the day you do it. You'll forget the details by Friday."
  actions={<Button>Log hours</Button>}
/>
```
`size="hero"` uses the display size (Home only). `size="app"` uses a Hanken title for app pages like the Dashboard greeting. `eyebrow` is deprecated: it renders as small muted sentence-case text, never uppercase. Prefer `breadcrumbs` or nothing.

### `Section` and `SectionHeading`
```tsx
<Section spacing="md" divider>
  <SectionHeading
    title="Hospitals near you that take first-time volunteers"
    description="Sorted by distance. Each listing shows the minimum age."
    action={<Link className="link" to="/opportunities?state=TX">See all 412 in Texas</Link>}
  />
  …
</Section>
```
`tone="sunken"` puts the section on the sunken surface. The heading is a Fraunces h2 in sentence case (`as="h3"` gives a Hanken h3). `eyebrow` is ignored.

### `RowList` and `Row`
A bordered box with divided rows. Use it for listings, saved places, tools, guides, recent activity.
```tsx
<RowList aria-label="Hospitals in Austin">
  <Row
    to={`/opportunities/${o.slug}`}
    title={o.name}
    description={<><span className="text-indigo">Hospice</span> · Austin, TX · <span className="tabular-nums">3.2 mi</span></>}
    meta={<><span>Volunteer · Shadowing</span><span className="tabular-nums">Min age 18</span></>}
    trailing={<Button variant="ghost" size="icon" aria-label="Save">…</Button>}
    selected={isSaved}
  />
</RowList>
```
The whole row is a link (`to`, `href` or `onClick`); `trailing` stays separately clickable. `selected` gives the primary-soft background with a 2px left bar (the one place a one-sided accent is allowed). No icon tiles, no description paragraph, no "Open →".

### `SummaryList` and `SummaryRow`
GOV.UK-style key/value list for detail, settings and profile pages.
```tsx
<SummaryList
  items={[
    { label: "Minimum age", value: "18", action: <a className="link" href="#correction">Suggest a correction</a> },
    { label: "Phone", value: <a href="tel:+15125550100">(512) 555-0100</a> },
  ]}
/>
```

### `DataLabel`
JetBrains Mono, 11px, uppercase. Only for true data labels ("Total hours", "Min age", "Hours/week"). Never as an eyebrow above a heading.
```tsx
<DataLabel>Total hours</DataLabel>
```

### `Stat` and `StatRow`
```tsx
<Stat size="hero" value={totalHours} label="Total hours" />   {/* Dashboard / Tracker only */}
<StatRow>
  <Stat value={monthHours} label="This month" />
  <Stat value={verified} label="Verified" />
  <Stat value={pending} label="Pending" />
</StatRow>
```
No stat cards with icons. Don't show numbers you can't back up.

### `EmptyState`
Left-aligned by default, on a sunken area with a dashed border.
```tsx
<EmptyState
  title="No hours logged yet"
  description="Add your first shift and it'll show up here."
  action={<Button>Log your first shift</Button>}
/>
```
`align="center"` for full-page empty views. `variant="plain"` drops the box. If you pass `icon`, it renders small and plain (no tile).

### `Callout`
```tsx
<Callout>Call the volunteer office before you go. Most need an orientation first.</Callout>   {/* inset text */}
<Callout variant="info" title="Tip">…</Callout>
<Callout variant="warning">You'll lose unsaved hours if you leave this page.</Callout>
```

### Skeletons
`PageSkeleton`, `ListSkeleton` (matches `Row` geometry), `TableSkeleton`, `StatSkeleton`, `CardSkeleton`, `PageHeaderSkeleton`, `NavSkeleton`. Use these instead of spinners.

### Retired
- `AuroraBackground` renders nothing.
- `.glass` is now a solid paper bar with a bottom hairline. `.text-gradient-brand` is plain text. `.eyebrow` is plain small muted text. `.bg-grid`, `.mask-*`, `.hover-lift` do nothing. Remove them from your pages when you touch them.

## Navigation and footer
- Nav: solid paper bar, bottom hairline, logo + "ClinicalHours" wordmark, plain text links with a 2px primary bar under the active one, a bordered search field that opens the command palette (⌘K hint inside it), the theme toggle, "Sign in" and one "Create free account" button. Mobile: logo, search, menu sheet with large text links. The student bottom tab bar stays (flat, top border).
- Admin entry: one "Admin" item in the account menu, admins only. No admin or analytics links anywhere else.
- Footer: sunken band, plain link columns, small print.

## Imagery
Real people and real places only: the hero clips/posters in `public/media/human-*` (manifest at `src/components/media/humanClips.ts`), real map tiles, honest product screenshots. No AI renders, stock illustrations, abstract blobs or 3D icons. The logo swirl appears at most three times: Home hero (faint, cropped), the hours ring, empty states.

## Copy
Write like a pre-med friend who has been through it.
- Plain, specific, concrete. Contractions. Short sentences. Sentence case everywhere, including buttons and headings.
- Headlines state a real thing: "Find a hospital that will take volunteers near you", "Log your hours before you forget them".
- Banned: "seamless", "empower", "unlock", "elevate", "journey", "streamline", "game-changer", "all-in-one", "everything you need", "take your X to the next level", "Whether you're X or Y", "In today's…", rhetorical-question headlines, three-adjective lists, em-dash flourishes, exclamation marks, emoji, "Open →", fake urgency, made-up stats or testimonials.

## Review checklist (grep before you ship)
- No `bg-gradient-`, `bg-clip-text`, `backdrop-blur`, `radial-gradient` in your files.
- No `rounded-2xl`, `rounded-3xl`, `shadow-xl`, `hover:-translate-y`, `transition-all`.
- No uppercase tracked labels above headings (`uppercase tracking-` outside `DataLabel`).
- No raw hex or Tailwind palette colors.
- No icon-in-a-rounded-square tiles.
- At most one primary button per view, one badge per row.
- Text is never lighter than `text-muted-foreground`.
