# ClinicalHours visual system: "Paper Ledger"

Scope: visual layer only. Keep routes, IA, flows and component behavior (Radix/shadcn). Rewrite tokens in `src/index.css`, the Tailwind theme, and the shadcn primitives in `src/components/ui/*`, then apply the page recipes below. No new component library.

Point of view, used to settle every decision: **a careful, warm reference book a mentor made for you.** It should be calm, specific and legible. It is not a startup landing page.

---

## 0. Ground rules (from the research)
- Every color has a job. Raw hex in components is not allowed (Radix Colors step semantics; Oxide surface/content/stroke split).
- Hierarchy comes from size, weight, 1px borders and surface steps, never from glows or floating cards (Primer, GOV.UK, Geist).
- One accent with three jobs: primary action, links, selection/progress (GOV.UK/USWDS color-as-meaning).
- Two type families, two body weights (400/500), with 600 reserved for emphasis and small headings (Oxide, Radix Themes).
- Small radii and one motion curve (Oxide, Open Props).
- Score the site before and after with the Pixelslop rubric. The target is CLEAN (0-1 patterns). Impeccable's tell list is the PR review checklist.

---

## 1. Theme tokens (HSL, drop-in for `src/index.css`)

Light is the default: put it under `:root`. Dark goes under `.dark` (class strategy) and is offered through a toggle that follows `prefers-color-scheme` on first visit. Remove the forced-dark class from `<html>`.

### 1.1 Light (`:root`)
```css
/* surfaces */
--background: 36 33% 97%;        /* #faf8f5 paper */
--surface: 0 0% 100%;            /* #ffffff panels, rows container */
--surface-raised: 0 0% 100%;     /* popovers (elevation via shadow, not color) */
--surface-sunken: 36 24% 94%;    /* #f3f0ec filter rail, table header, empty states, code */
--surface-overlay: 0 0% 100%;
--card: 0 0% 100%;  --card-foreground: 222 24% 14%;
--popover: 0 0% 100%; --popover-foreground: 222 24% 14%;
/* content */
--foreground: 222 24% 14%;       /* #1b202c ink (slate-navy hue 222) */
--muted-foreground: 222 10% 40%; /* #5c6270 meta; lightest allowed text */
/* accent */
--primary: 5 45% 38%;            /* #8d3d35 deep logo coral: action, link, selection */
--primary-hover: 5 48% 32%;      /* #79312a */
--primary-foreground: 0 0% 100%;
--primary-soft: 8 50% 94%;       /* #f7eae8 selected row, saved state bg */
/* brand pastels: decoration and data only, never text */
--brand-coral: 4 45% 61%;        /* #ca7670 logo, hours ring fill, illustration */
--peach: 18 52% 74%;             /* #d7ab98 tint source */
--sky: 199 34% 78%;              /* #baced7 tint source */
--sand: 22 26% 79%;              /* #d8c5ba tint source */
--peach-soft: 18 55% 94%;  --sky-soft: 199 30% 93%;  --sand-soft: 30 30% 93%;
--indigo: 270 13% 40%;           /* #665973 violet ink: category/type text (name kept) */
--indigo-soft: 270 18% 94%;
--sky-ink: 200 40% 28%;          /* #2b5164 info callout text */
/* neutrals for shadcn */
--secondary: 36 24% 94%; --secondary-foreground: 222 24% 14%;
--muted: 36 24% 94%;
--accent: 36 20% 92%; --accent-foreground: 222 24% 14%;   /* hover bg for ghost/menu items */
/* status: meaning only, always with a word or icon */
--success: 150 45% 26%;  --success-soft: 150 35% 93%;   /* #246042 */
--warning: 32 70% 28%;   --warning-soft: 38 70% 92%;    /* #794b15 */
--destructive: 0 60% 40%; --destructive-soft: 0 60% 95%; --destructive-foreground: 0 0% 100%; /* #a32929 */
--info: 200 40% 28%;     --info-soft: 199 30% 93%;
--premium: 32 70% 28%;   /* reuse warning ink; no gold glow */
/* stroke */
--border: 30 16% 87%;            /* #e3ded9 hairline dividers (decorative) */
--border-strong: 28 12% 54%;     /* input/checkbox borders, 3.4:1 on white (WCAG 1.4.11) */
--input: 28 12% 54%;
--ring: 5 45% 38%;               /* focus = primary */
--radius: 0.375rem;              /* 6px base */
```

### 1.2 Dark (`.dark`): derived, not inverted
```css
--background: 222 18% 9%;   /* #13151b, flat, no gradients */
--surface: 222 16% 12%;     /* #1a1d23 */
--surface-raised: 222 15% 15%;
--surface-sunken: 222 18% 7%;
--card: 222 16% 12%; --popover: 222 15% 15%;
--foreground: 36 24% 93%;   /* #f1eee9 warm ink */
--muted-foreground: 222 10% 66%; /* #a0a5b1 */
--primary: 6 58% 72%;       /* #e1968e lighter coral on dark (Mantine rule) */
--primary-hover: 6 62% 78%;
--primary-foreground: 222 24% 10%;
--primary-soft: 6 25% 18%;  /* #392522 */
--indigo: 270 20% 76%;      /* #c2b6ce */
--success: 150 40% 62%; --warning: 36 70% 64%; --destructive: 0 65% 70%;
--border: 222 12% 20%;      /* #2d3139 */
--border-strong: 222 10% 44%; /* 3.2:1 on surface */
--ring: 6 58% 72%;
```

### 1.3 Contrast checks (WCAG 2.x, computed)
| Pair | Light | Dark |
|---|---|---|
| foreground / background | 15.30 | 15.76 |
| foreground / surface | 16.24 | 14.64 |
| muted-foreground / background | 5.77 | 7.37 |
| muted-foreground / surface-sunken (light) or surface (dark) | 5.41 | 6.85 |
| primary text / background | 6.98 | 7.80 |
| primary-foreground on primary button | 7.41 (hover 9.20) | 7.67 |
| primary text on primary-soft | 6.32 | 6.15 |
| indigo (category) / background | 6.12 | 9.40 |
| success / warning / destructive on surface | 7.41 / 7.42 / 7.22 | 8.27 / 8.61 / 6.25 |
| border-strong (inputs) on surface | 3.40 | 3.20 |
| brand-coral (non-text graphic) on background | 3.18 | n/a |
| border hairline | 1.34 (decorative only; never the sole input boundary) | |

Rule: no text lighter than `--muted-foreground`. The raw logo colors fail as text (coral 3.31:1, violet 3.67, peach 2.07, sand 1.66, sky 1.63; only navy #4c5466 passes at 7.59), so they stay decorative.

### 1.4 Delete
`--shadow-glow`, `--highlight`, every radial-gradient/aurora layer, `backdrop-filter` on the nav, `--transition-base: all …` and `--transition-smooth`, and any `bg-gradient-*` or `bg-clip-text` usage.

---

## 2. Typography
Packages (all OFL-1.1, fontsource):
```
npm i @fontsource-variable/fraunces @fontsource-variable/hanken-grotesk @fontsource-variable/jetbrains-mono
npm rm @fontsource-variable/inter @fontsource-variable/plus-jakarta-sans
```
Import only the latin subset (`@fontsource-variable/fraunces/opsz.css` if available, otherwise the default `wght` file; `full.css` only if you want the SOFT axis). Preload the Fraunces woff2. Use `font-display: swap`. Add metric-matched fallbacks (`Georgia` with `size-adjust` for serif, `Arial` for sans) to avoid layout shift.

```css
--font-display: "Fraunces Variable", Georgia, serif;   /* H1, H2, big numbers on Home only */
--font-sans: "Hanken Grotesk Variable", ui-sans-serif, system-ui, sans-serif; /* everything else */
--font-mono: "JetBrains Mono Variable", ui-monospace, monospace; /* hours, counts, dates in tables */
```
Fraunces settings: `font-optical-sizing: auto; font-variation-settings: "SOFT" 50, "WONK" 0;` at weight 500 (600 max). It is never used for buttons, labels, card titles or nav (Fraunces/Hanken pairing; Refactoring UI).

Type scale (Radix Themes ladder with negative tracking that tightens as size grows; Carbon's productive vs expressive split):
| Token | Size / line-height | Tracking | Family / weight | Use |
|---|---|---|---|---|
| display | clamp(2.5rem, 5vw, 3.75rem) / 1.05 | -0.025em | Fraunces 500 | Home H1 only |
| h1 | 2.25rem (36) / 1.1 | -0.022em | Fraunces 500 | page titles |
| h2 | 1.75rem (28) / 1.15 | -0.02em | Fraunces 500 | section titles |
| h3 | 1.25rem (20) / 1.3 | -0.012em | Hanken 600 | sub-sections, row-group titles |
| h4 | 1.0625rem (17) / 1.4 | -0.005em | Hanken 600 | panel titles |
| body-lg | 1.125rem (18) / 1.6 | 0 | Hanken 400 | lead paragraphs, guide prose |
| body | 1rem (16) / 1.6 | 0 | Hanken 400 | default |
| ui | 0.875rem (14) / 1.45 | 0 | Hanken 500 | buttons, list rows, inputs (list pages) |
| meta | 0.8125rem (13) / 1.45 | 0.002em | Hanken 400 | row metadata, captions |
| data-label | 0.6875rem (11) / 1.3 | 0.06em, UPPERCASE | JetBrains Mono 500 | data labels ONLY (e.g. "HOURS", "MIN AGE"), Oxide rule |
| num | inherit | 0 | JetBrains Mono or Hanken with `font-variant-numeric: tabular-nums` | every hour count, total, the 9,516 count |

Put these in `tailwind.config` `theme.fontSize` as `[size, {lineHeight, letterSpacing}]`. Style `h1`-`h4`, `p`, `ul`, `ol`, `table`, `blockquote` and `a` in `@layer base` so guide and detail pages need no one-off classes (Pico/Oat approach). Cap prose at `max-w-[68ch]` (Stripe Docs, GOV.UK).

---

## 3. Spacing, grid, widths
- Spacing: Tailwind's 4px base, using only steps 1, 2, 3, 4, 6, 8, 12, 16, 24 (4/8/12/16/24/32/48/64/96px). No arbitrary `p-[13px]` values (GOV.UK fixed ladder idea, Carbon 8px increments).
- Section rhythm: 64px mobile, 96px desktop between Home sections. 48px between blocks on app pages.
- Containers: `max-w-[72rem]` (1152px) for app and list pages, `max-w-[68ch]` for prose, `max-w-[26rem]` for auth. Side gutter 16px mobile, 24px tablet, 32px desktop.
- Layouts: list pages use a 12-col grid, filter rail 3 cols (sticky, `surface-sunken`) and results 9 cols. Guides use left TOC, content and right "On this page" rail (Stripe Docs, USWDS in-page nav).
- Alignment: left-aligned by default. Only the auth card and empty states are centered.

## 4. Borders vs shadows
- Resting surfaces are a white panel plus a 1px `--border` and no shadow (Primer, NHS cards).
- Named shadows (Oxide border-shadow idea, Open Props ladder):
```css
--shadow-border: 0 0 0 1px hsl(var(--border));
--shadow-sm: 0 1px 2px hsl(222 24% 14% / 0.06);
--shadow-md: 0 4px 12px -2px hsl(222 24% 14% / 0.10), 0 1px 3px hsl(222 24% 14% / 0.06); /* popover, dropdown, combobox */
--shadow-lg: 0 16px 40px -12px hsl(222 24% 14% / 0.18);  /* dialog, toast, sheet */
```
- In dark mode, shadows become `0 0 0 1px hsl(var(--border))` plus a black shadow at 40% opacity.
- Never lift on hover: hover changes background or border color only (Primer).

## 5. Radius
`--radius: 6px`. Derived: `rounded-sm` = 4px (badges, checkboxes, list-row focus), `rounded-md` = 6px (buttons, inputs, menu items), `rounded-lg` = 8px (panels, dialogs, popovers). Full radius only for avatars, the hours ring and the toggle switch. Nothing reaches 12px or above, and `rounded-2xl`/`rounded-3xl` are removed site-wide (Oxide, Are.na, Radix data-radius discipline).

---

## 6. Component recipes

### 6.1 Section header (replaces eyebrow + title + subtitle)
```
<header class="mb-8 max-w-[60ch]">
  <h2 class="font-display text-h2 text-foreground">Hospitals near you that take first-time volunteers</h2>
  <p class="mt-2 text-body-lg text-muted-foreground">Sorted by distance. Each listing shows the minimum age and when we last checked it.</p>
</header>
```
No uppercase eyebrow, no icon, no gradient text. The heading states a specific fact (hey.com "spot the slop"; GOV.UK/BigFuture: the heading carries the section). If a section needs a right-side action, place a text link at baseline right ("See all 412 in Texas").

### 6.2 Results list (replaces the identical card grid) - "ListingRow"
Container: `bg-surface border border-border rounded-lg divide-y divide-border` (Primer bordered box, USWDS Collection).
Row (`<li>`, whole row is a link, with Save as a separate button):
```
[Name - h4 Hanken 600, underline on row hover]              [Save ☆ ghost icon-btn]
Hospice · Austin, TX · 3.2 mi              ← meta, muted; type in --indigo text
Volunteer · Shadowing   Min age 18   Checked Oct 2026   ← meta; data in tabular nums
```
- Padding `px-4 py-3` (14px ui scale); a comfortable/compact density toggle is optional (Carbon).
- Hover: `bg-accent`. Selected/saved: `bg-primary-soft` plus a 2px inset left bar in `--primary`. This is the one place a one-sided accent is allowed, because it encodes state.
- Max one tag per row, and only when it carries information that differs from the default ("Accepting volunteers", "Waitlist") (NHS tag pattern, Laith0003 badge budget).
- No icon tile, no "Open →", no description paragraph in the list.
- Above the list: a result count in tabular nums ("1,284 places") plus sort, then a single chip filter bar ("Type: Hospice ×", "State: TX ×", "+ Add filter") (Cloudscape property filter, Zocdoc chip row).

### 6.3 Cards (kept only where something really is a card)
Allowed for: the Dashboard hours summary, featured guides on Home (max 3, at different sizes), and the saved-list empty state. Recipe: `bg-surface border border-border rounded-lg p-6`, no shadow, no icon tile. Never nest a card inside a card (Impeccable).

### 6.4 Summary list (Opportunity detail, settings, profile) - GOV.UK
```
<dl class="divide-y divide-border border-y border-border">
  <div class="grid grid-cols-1 sm:grid-cols-[30%_1fr_auto] gap-x-6 py-3">
    <dt class="text-ui font-semibold">Minimum age</dt>
    <dd class="text-ui">18</dd>
    <dd class="text-ui"><a>Suggest a correction</a></dd>
  </div>
</dl>
```

### 6.5 Buttons
| Variant | Recipe | Use |
|---|---|---|
| primary | `bg-primary text-primary-foreground hover:bg-primary-hover rounded-md h-10 px-4 text-ui font-medium` | one per view |
| secondary | `bg-surface border border-border-strong text-foreground hover:bg-accent` | everything else |
| ghost | `text-foreground hover:bg-accent` | toolbars, icon buttons |
| link | inline link style (6.6) | tertiary |
| destructive | `bg-destructive text-destructive-foreground` | delete only, inside confirm dialogs |
Sizes: sm h-8 px-3, md h-10 px-4, lg h-12 px-5 (Home hero search only). Active state: `translate-y-px` (NHS pressed state). Remove all gradient and glow button variants and shadow-glow. Focus: see 6.13. Use one primary per view (Pixelslop "every button primary").

### 6.6 Links (NHS pattern)
`color: hsl(var(--primary)); text-decoration: underline; text-decoration-thickness: max(1px, .0625rem); text-underline-offset: .16em;` On hover: `text-decoration-thickness: max(3px, .1875rem, .12em); color: hsl(var(--primary-hover))`. Visited links inside guides: `hsl(270 25% 35%)`. Inline links are always underlined (GOV.UK/USWDS). Nav links and row titles are exempt and underline on hover.

### 6.7 Badges / tags
NHS "pale bg + dark same-hue text", square-ish, no pill:
`inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-meta font-medium`
- status: `bg-success-soft text-success` "Accepting volunteers", `bg-warning-soft text-warning` "Waitlist", `bg-destructive-soft text-destructive` "Closed"
- category: no badge, use plain `--indigo` text in the meta line
- premium: `bg-warning-soft text-warning` "Premium", no gold gradient
Each card or row gets at most one badge.

### 6.8 Inputs
`h-10 rounded-md bg-surface border border-border-strong px-3 text-ui placeholder:text-muted-foreground`. Hover sets `border-foreground/60`. Focus: see 6.13. Error state: `border-destructive` plus a message below in `text-destructive` with an icon (never color alone). Labels sit above in `text-ui font-medium`, with hint text in meta muted. Search on Home: lg size (h-12), a 16px search icon inside, and a visible "Search" primary button attached. For the 9,516-institution combobox and the hours date picker, consider React Aria Components (Apache-2.0) for better pressed and focus-visible states, styled with these tokens.

### 6.9 Nav (replaces glass nav and ⌘K pill)
- `sticky top-0 h-16 bg-background border-b border-border`, solid with no blur.
- Left: the logo mark (24px) plus the wordmark "ClinicalHours" in Hanken 600 17px.
- Center/left: 4-5 text links in `text-ui font-medium text-muted-foreground`. Active: `text-foreground` plus a 2px `--primary` underline bar aligned to the header bottom.
- Right: a visible search field (w-64, placeholder "Search hospitals, cities…") that opens the existing command palette. Show the shortcut hint `⌘K` only as a muted 11px kbd inside the field on desktop, never as a standalone pill. Then a "Sign in" link plus a primary "Create free account" button, or an avatar menu.
- Mobile: logo, search icon and menu button. The menu opens as a full-height sheet with large text links.

### 6.10 Footer
`border-t border-border bg-surface-sunken py-12`. 3-4 columns of plain text links (meta size), a single line "Free for students. Listings checked by hand; last full review Oct 2026.", and a small logo. No newsletter glow card and no social icon tiles (USWDS identifier: a quiet band).

### 6.11 Empty, loading, error states
- Empty: centered in a `surface-sunken` area with a dashed 1px `--border-strong` outline, `rounded-lg`, and `py-12`. A small 48px line illustration of the clock swirl in `--brand-coral` at 60% opacity, an h4 with a plain sentence ("No hours logged yet"), one meta line, and one primary action ("Log your first shift").
- Zero results: "No places match all 4 filters." followed by suggested chips to remove ("Remove 'Virtual: yes' → 212 results").
- Loading: skeleton rows that match ListingRow geometry, in `bg-muted` with a 1.2s opacity pulse. No shimmer gradient.
- Error: inline warning text (GOV.UK warning text: a bold "!" in a circle plus bold text) followed by a retry link.

### 6.12 Stat displays
- Big number: Fraunces 500 at 48-60px with tabular-nums for the hero total on the Dashboard and Tracker only. The label sits below in data-label mono uppercase ("TOTAL HOURS").
- Secondary stats: inline row of `number (Hanken 600, tabular-nums) + meta label`, separated by vertical 1px dividers. No stat cards with icons.
- Progress: an hours ring (the clock motif, see 8) or a 6px flat bar in `--brand-coral` on `--sand-soft`, with the label "62 of 150 hrs goal" in text. The goal comes from the user. Don't show unverified averages.

### 6.13 Focus ring (one, everywhere)
`outline: 2px solid hsl(var(--ring)); outline-offset: 2px;` via `:focus-visible` only. On primary buttons use `outline-offset: 3px`. Keep the outline transparent-safe so forced-colors mode works (GOV.UK technique). Remove `ring-offset-background` glow rings.

### 6.14 Tables (hours log, admin)
`text-ui`, header row `bg-surface-sunken text-meta font-medium text-muted-foreground`, 1px row dividers, numbers right-aligned with tabular-nums, no zebra striping, and a sticky header on long tables (Cloudscape, Primer).

### 6.15 Callouts
Inset text: `border-l-4 border-border-strong pl-4 py-1`, with no background or icon (GOV.UK inset text). Tip/info: `bg-info-soft text-foreground border-l-4 border-info rounded-r-md p-4` (Stripe Docs callouts). Use these instead of tinted rounded boxes with an icon tile.

---

## 7. Iconography
- Lucide stays, but it carries meaning only: Save (bookmark), search, external link, close, chevrons, status (check/alert), map pin in meta.
- Size 16px inline with text and 20px in icon buttons, `stroke-width: 1.75`, color `currentColor` (muted in meta).
- Remove every icon-in-rounded-square tile, every decorative icon above headings, and every icon on nav links (Impeccable, Pixelslop "icon-above-heading", Refactoring UI).
- Every icon-only button has an `aria-label` and a tooltip.

## 8. Imagery and the swirl/clock motif
- The logo swirl is the only illustrative color moment. Use it in 3 places at most:
  1. The Home hero: one large, soft, partially cropped swirl (pastel, ~8% opacity, `aria-hidden`) at the right edge behind the search. It is static, not a glow.
  2. The hours ring: the Tracker and Dashboard progress ring uses the swirl's segment colors (coral, peach, sand, violet, sky) as arcs that fill per category of hours (clinical, shadowing, volunteering…). The brand motif becomes data.
  3. Empty states: a small line version (see 6.11).
- Use real content as imagery: a real map tile on the State hub and detail page, real facility names, and honest product screenshots in Home's "how it works". No stock photos of smiling doctors and no 3D blobs (Pixelslop "generic hero"; Stripe Press).

## 9. Motion
- One duration and one curve: `--duration: 150ms; --ease: cubic-bezier(0.2, 0, 0, 1);`, plus 200ms for overlays entering.
- Transition only named properties: `transition-property: color, background-color, border-color, opacity, transform`. `transition-all` is not allowed.
- Motion signals state change only: the Save star fills (scale 0.9 to 1, 150ms), the hours ring animates once to its new value on log (400ms ease-out), toasts slide 8px and fade, dialogs fade and scale from 0.98.
- No scroll-reveal fade-ups, no bounce, no parallax, no animated gradients. Respect `prefers-reduced-motion: reduce` by disabling the transforms.

## 10. Copy and voice
- Write for a nervous 20-year-old. Be specific and calm, in second person, with no hype verbs (Discover, Unlock, Seamless, Supercharge).
- Headline formula: concrete outcome plus a scope fact. Examples: "Find clinical hours near you, and keep track of them."; "9,516 hospitals, clinics, hospices and EMT programs, checked by hand." (verify the count before using).
- Replace "Open →" with the action: "View details", "See requirements", "Save". Better still, make the row the link and drop the label.
- Section titles use sentence case and state something. Button labels are verbs ("Log hours", "Save place").
- Empty and error states are human and suggest a next step. Data labels use mono uppercase only for true data ("MIN AGE", "HOURS/WEEK").
- Trust lines: "Last checked Oct 2026" on every listing, and "Suggest a correction" on detail pages (GOV.UK "last updated").
- No unverified statistics ("most applicants log 100 hours") unless sourced.

---

## 11. Page-by-page changes

### Home
- Remove the aurora background, eyebrow labels, centered-hero-plus-three-feature-cards formula and the stat card row with icons.
- Hero (left-aligned, 7/12 cols): display H1 in Fraunces, a one-sentence lead in body-lg muted, and the large search field ("City, ZIP or hospital") with a primary "Search" button. Under it, a meta line of quick links: "Hospitals · Hospices · Free clinics · EMT programs". The cropped soft swirl sits at the right.
- "Near popular cities": a real ListingRow sample (5 rows) with a "See all" text link. Show the product, don't describe it.
- "How it works": a USWDS Process List with 3 numbered circles on a connector line ("Find a place", "Call or apply", "Log your hours"), each a sentence plus a small real screenshot. No icon tiles.
- "Guides": one large featured guide card plus 2 smaller text-only links. Unequal sizes on purpose.
- Proof band: `surface-sunken`, a single quiet sentence of trust facts in tabular nums. Then the footer.
- Use a different layout for each consecutive section (no repeated template).

### Tools hub
- Replace the icon card grid with a task-named list (BigFuture): a bordered divided list where each row has a verb title ("Log your hours", "Map your competencies", "Estimate application costs", "Draft AMCAS experiences"), a one-line meta description, and a chevron. Group with h3 headings ("Track", "Plan", "Write").
- Premium tools carry a single "Premium" tag. No lock-icon tiles.

### Opportunities list
- Layout: sticky filter rail on `surface-sunken` (desktop), a chip filter bar plus result count plus sort above the results, and the ListingRow list (6.2). A List/Map segmented control sits top right.
- Optional split panel: clicking a row on desktop ≥1280px opens the detail in a right side panel and keeps the list scroll (Cloudscape split panel). Mobile navigates as now.
- Pagination as plain "Previous / 1 2 3 … / Next" text links with tabular nums.
- Zero-results recipe (6.11).

### Opportunity detail
- Breadcrumb (meta) above the H1 (Fraunces, facility name), with type and city in muted meta below. Actions: primary "Save" (or "Saved ✓") and secondary "Visit website ↗".
- USWDS Summary Box (`surface-sunken`, `rounded-lg`, p-6): "What students do here / Typical commitment / How to apply" in 3 lines.
- GOV.UK Summary List for facts: address, phone, min age, roles (volunteer/shadowing/scribe), hours required, application type, last checked. Each row has "Suggest a correction".
- Inset-text tip: "Call the volunteer office before visiting; most require orientation."
- Map: a flat static tile with a 1px border, no glow pin.
- "Nearby" section: 5 ListingRows.

### Hour tracker
- Header: Fraunces H1 "Your hours", then the big total (6.12) plus the swirl hours ring split by category, then a secondary inline stat row (this month, verified, pending).
- A "Log hours" primary button opens a dialog (use a React Aria/Base UI NumberField for hours and a date picker).
- The log is a table (6.14) or a Linear-style left-gutter date feed on mobile: date in mono on the left, place and role in the middle, hours right-aligned in tabular nums, and a verification status tag only when it is not default.
- Export as a secondary button. Empty state (6.11).
- An application checklist, if present, uses the NHS Task List pattern (rows with right-aligned status tags "Done / Not started").

### Guides (index and article)
- Index: an H1 and lead, then guides as a divided list grouped by topic (title in h4, a one-line summary, read time in meta). One featured guide at the top in a single wide card with no icon.
- Article: a 68ch measure, Fraunces H1, a body-lg lead, then a left "In this guide" contents list (NHS Contents List: thin left rule, bold current item) and a right sticky "On this page" with scrollspy (USWDS) on ≥1280px. Process List for steps, NHS Do/Don't lists, inset text and info callouts. End with a "Next step" action link (NHS action link: circled arrow plus bold text). The last-updated date goes under the H1.

### State hub (and City hub)
- H1 "Clinical opportunities in Texas", then a lead with real counts in tabular nums.
- A flat map (state outline or tiles) with a 1px border, plus a divided list of cities with counts (right-aligned tabular nums), then a breakdown by type as a simple 2-column summary list. Then the top 10 ListingRows and the guide links relevant to the state.
- Remove the stat cards and decorative icons.

### Dashboard
- A greeting in h1 Hanken 600, not Fraunces ("Good evening, Priya"). It is an app page, so use the productive scale.
- Row 1: the hours summary card (the one real card: total, ring, "Log hours" primary).
- Row 2: "Saved places" as ListingRows (max 5, "See all"), and "Next steps" as an NHS task list.
- Recent activity as a plain dated list.
- No grid of identical widgets with icon tiles. Use asymmetric 8/4 columns on desktop.

### Auth (sign in, sign up, reset, verify, check email)
- Center a `max-w-[26rem]` panel on `--background`: `bg-surface border border-border rounded-lg p-8`, no shadow, and the logo (32px) above.
- An H1 in Fraunces at 28px ("Sign in to ClinicalHours"), then the inputs (6.8) with labels above, a primary full-width button, and Google as a secondary button with the official G mark. Links underlined.
- Show errors inline and in a summary at the top (GOV.UK error summary: a red 4px left border, a bold title and anchor links to the fields).
- Check-email and verify pages use the empty-state recipe with a short plain message.
- No split-screen gradient art panel.

---

## 12. Rollout order
1. Tokens and fonts (`index.css`, `tailwind.config`, remove forced dark). This alone removes most of the tells.
2. Restyle `src/components/ui/*`: button, badge, input, card, dialog, dropdown, command, toast, tabs, table.
3. Build the new shared pieces: SectionHeader, ListingRow + list container, SummaryList, StatBlock, HoursRing, EmptyState, Callout.
4. Pages in order of traffic: Opportunities list, Opportunity detail, Home, Hour tracker, Dashboard, Guides, State/City hubs, Tools, Auth.
5. Run the audit: Pixelslop score (target 0-1), an axe contrast pass, a keyboard focus pass, and a grep for banned classes (see the do-not list).

## Do not
- Do not force dark mode, and do not ship any radial-gradient aurora, glow, bg-gradient-* or gradient text (bg-clip-text). Pixelslop severity 3.
- Do not use backdrop-filter or glass on the nav or anywhere else. Use a solid background with a 1px border.
- Do not put an uppercase tracked eyebrow label above section headings. Uppercase mono is only for true data labels such as HOURS or MIN AGE (Oxide).
- Do not use the icon-in-a-rounded-square tile on cards, list rows, nav links or above headings (Impeccable, Pixelslop).
- Do not lay out the directory, saved list, tools or guides as grids of identical cards. Use divided rows (Primer, USWDS Collection).
- Do not nest a card inside a card, and do not wrap every section in a bordered box.
- Do not put more than one badge on a row or card, and do not use filled saturated pills. Badges carry status only, in pale tint with same-hue dark text (NHS).
- Do not repeat an 'Open ->' link on items. Make the row the link, or use a verb label.
- Do not use more than two type families plus mono. Remove Inter and Plus Jakarta Sans. Never set buttons, nav or labels in Fraunces.
- Do not use font-weight 700 or higher, except inside the GOV.UK-style warning-text glyph.
- Do not use radii above 8px (no rounded-xl, rounded-2xl or rounded-3xl), except full radius on avatars, switches and the hours ring.
- Do not lift elements on hover (no translate-y or shadow growth), and do not use resting drop shadows on panels. Shadows are for popovers, menus, dialogs and toasts only.
- Do not use transition-all, bounce or spring easing, scroll-reveal fade-ups, parallax or animated gradients. Use one 150ms curve, named properties only, and respect prefers-reduced-motion.
- Do not use raw hex or Tailwind palette colors (gray-500, purple-600) in components. Use tokens only.
- Do not use logo pastels (coral #ca7670, peach, sand, sky, violet) as text or button fills. They fail contrast and are decorative or data only.
- Do not use text lighter than --muted-foreground (5.4:1 or better), do not put gray text on colored backgrounds, and do not convey meaning by color alone.
- Do not have more than one primary button per view.
- Do not show a standalone ⌘K pill. Use a visible search field with a muted kbd hint inside.
- Do not use stock photos, 3D blobs or generic hero art. Use the swirl motif no more than 3 times: hero, hours ring, empty states.
- Do not write hype copy (Discover, Unlock, Seamless, Supercharge) or use unverified statistics. Make headings state a specific fact in sentence case.
- Do not use the same section template for consecutive Home sections, and do not use the centered hero plus three feature cards formula.
- Do not adopt a new component library (Radix Themes, Mantine, Park UI, Carbon, Cloudscape). Borrow their token structure and patterns only, and keep Radix/shadcn for behavior.
- Do not reuse NHS or GOV.UK logos, crests or fonts (GDS Transport, Frutiger), or copy Claude.ai, Stripe or One Medical assets. Borrow patterns only.
